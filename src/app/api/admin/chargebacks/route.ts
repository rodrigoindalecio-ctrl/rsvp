import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyAuth } from '@/lib/auth-utils';
import {
    ChargebackStatus,
    crossReferenceTransactionEvidence,
    resolveEvidenceUrls,
    sendChargebackNotificationEmail
} from '@/lib/chargeback-helpers';

export const dynamic = 'force-dynamic';

const VALID_STATUSES: ChargebackStatus[] = ['OPEN', 'DISPUTING', 'RECOVERED', 'DEDUCTED'];

export async function GET(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });

        const eventId = req.nextUrl.searchParams.get('eventId');
        let query = supabaseAdmin
            .from('chargebacks')
            .select('*, gift_transactions(*)')
            .order('created_at', { ascending: false });

        if (eventId) {
            query = query.eq('event_id', eventId);
        }

        const { data, error } = await query;
        if (error) throw error;

        const enriched = await Promise.all(
            (data || []).map(async (cb: any) => ({
                ...cb,
                resolved_evidence_urls: await resolveEvidenceUrls(cb.evidence_urls)
            }))
        );

        return NextResponse.json({ chargebacks: enriched });
    } catch (error: any) {
        console.error('[ADMIN CHARGEBACKS GET ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro ao buscar chargebacks' }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });

        const body = await req.json();
        const { transactionId, evidenceUrls = [], notes = '', notifyCouple = true } = body;

        if (!transactionId) {
            return NextResponse.json({ error: 'transactionId é obrigatório.' }, { status: 400 });
        }

        const context = await crossReferenceTransactionEvidence(transactionId);
        if (!context) {
            return NextResponse.json({ error: 'Transação não encontrada.' }, { status: 404 });
        }

        const tx = context.transaction;
        if (String(tx.status).toUpperCase() !== 'APPROVED') {
            return NextResponse.json({
                error: `Apenas transações com status APPROVED podem ser marcadas como chargeback (status atual: ${tx.status}).`
            }, { status: 400 });
        }

        const { data: existing } = await supabaseAdmin
            .from('chargebacks')
            .select('id')
            .eq('transaction_id', transactionId)
            .maybeSingle();

        if (existing) {
            return NextResponse.json({
                error: 'Já existe um registro de chargeback para esta transação.'
            }, { status: 409 });
        }

        const isWithdrawalCompleted = context.withdrawal?.status === 'COMPLETED';
        const amountGross = Number(tx.amount_bruto || 0);
        const amountNetRetained = isWithdrawalCompleted ? Number(tx.amount_net || 0) : 0;
        const initialStatus: ChargebackStatus = amountNetRetained > 0 ? 'DEDUCTED' : 'OPEN';

        const cleanEvidenceUrls = Array.isArray(evidenceUrls)
            ? evidenceUrls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0)
            : [];

        const { data: created, error: insertError } = await supabaseAdmin
            .from('chargebacks')
            .insert({
                event_id: tx.event_id,
                transaction_id: transactionId,
                status: initialStatus,
                amount_gross: amountGross,
                amount_net_retained: amountNetRetained,
                evidence_urls: cleanEvidenceUrls,
                notes: typeof notes === 'string' ? notes.trim() : ''
            })
            .select('*')
            .single();

        if (insertError || !created) {
            console.error('[CHARGEBACK INSERT ERROR]', insertError);
            return NextResponse.json({ error: insertError?.message || 'Erro ao registrar chargeback.' }, { status: 500 });
        }

        const { error: txUpdateError } = await supabaseAdmin
            .from('gift_transactions')
            .update({ status: 'CHARGEBACK' })
            .eq('id', transactionId);

        if (txUpdateError) {
            console.error('[CHARGEBACK TX UPDATE ERROR]', txUpdateError);
            await supabaseAdmin.from('chargebacks').delete().eq('id', created.id);
            return NextResponse.json({ error: 'Erro ao atualizar status da transação.' }, { status: 500 });
        }

        let emailSent = false;
        let emailError: string | null = null;
        if (notifyCouple) {
            try {
                await sendChargebackNotificationEmail(created.id);
                emailSent = true;
            } catch (err: any) {
                console.error('[CHARGEBACK EMAIL ERROR]', err);
                emailError = err.message || 'Erro ao enviar e-mail ao casal';
            }
        }

        return NextResponse.json({
            ok: true,
            chargeback: created,
            emailSent,
            emailError
        });
    } catch (error: any) {
        console.error('[ADMIN CHARGEBACKS POST ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro ao registrar chargeback.' }, { status: 500 });
    }
}

export async function PATCH(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });

        const body = await req.json();
        const { chargebackId, status, notes, evidenceUrls } = body;

        if (!chargebackId) {
            return NextResponse.json({ error: 'chargebackId é obrigatório.' }, { status: 400 });
        }

        const updatePayload: Record<string, any> = {
            updated_at: new Date().toISOString()
        };

        if (status) {
            const normalized = String(status).toUpperCase() as ChargebackStatus;
            if (!VALID_STATUSES.includes(normalized)) {
                return NextResponse.json({ error: 'Status de chargeback inválido.' }, { status: 400 });
            }
            updatePayload.status = normalized;
        }

        if (typeof notes === 'string') {
            updatePayload.notes = notes.trim();
        }

        if (Array.isArray(evidenceUrls)) {
            updatePayload.evidence_urls = evidenceUrls.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0);
        }

        const { data: updated, error } = await supabaseAdmin
            .from('chargebacks')
            .update(updatePayload)
            .eq('id', chargebackId)
            .select('*')
            .single();

        if (error || !updated) {
            return NextResponse.json({ error: error?.message || 'Chargeback não encontrado.' }, { status: 404 });
        }

        // Sincronizar status da transação original se a disputa foi ganha/recuperada
        if (updatePayload.status) {
            const nextTxStatus = updatePayload.status === 'RECOVERED' ? 'APPROVED' : 'CHARGEBACK';
            await supabaseAdmin
                .from('gift_transactions')
                .update({ status: nextTxStatus })
                .eq('id', updated.transaction_id);
        }

        return NextResponse.json({ ok: true, chargeback: updated });
    } catch (error: any) {
        console.error('[ADMIN CHARGEBACKS PATCH ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro ao atualizar chargeback.' }, { status: 500 });
    }
}
