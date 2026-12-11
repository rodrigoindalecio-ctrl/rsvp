import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyEventOwnership } from '@/lib/verify-ownership';
import { formatBRL, formatDateTimeBRT } from '@/lib/chargeback-helpers';

export async function POST(
    req: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const eventId = params.id;
        const ownership = await verifyEventOwnership(req, eventId);
        if (!ownership.authorized) return ownership.response;

        const body = await req.json();
        const chargebackId = String(body.chargebackId || '').trim();
        const message = String(body.message || '').trim();

        if (!chargebackId) {
            return NextResponse.json({ error: 'chargebackId é obrigatório.' }, { status: 400 });
        }
        if (!message) {
            return NextResponse.json({ error: 'Escreva uma mensagem antes de enviar.' }, { status: 400 });
        }
        if (message.length > 2000) {
            return NextResponse.json({ error: 'Mensagem muito longa (máximo 2000 caracteres).' }, { status: 400 });
        }

        const { data: cb, error: cbError } = await supabaseAdmin
            .from('chargebacks')
            .select('id, event_id, transaction_id, amount_gross')
            .eq('id', chargebackId)
            .eq('event_id', eventId)
            .single();

        if (cbError || !cb) {
            return NextResponse.json({ error: 'Contestação não encontrada para este evento.' }, { status: 404 });
        }

        const nowIso = new Date().toISOString();
        const { data: updated, error: updateError } = await supabaseAdmin
            .from('chargebacks')
            .update({
                couple_reply: message,
                couple_reply_at: nowIso,
                updated_at: nowIso
            })
            .eq('id', chargebackId)
            .select('*')
            .single();

        if (updateError) {
            console.error('[COUPLE CHARGEBACK REPLY ERROR]', updateError);
            return NextResponse.json({ error: 'Erro ao salvar mensagem.' }, { status: 500 });
        }

        // Notificar Admin por e-mail
        try {
            const adminEmail = process.env.ADMIN_EMAIL || 'rodrigoindalecio@hotmail.com';
            const [{ data: eventData }, { data: txData }] = await Promise.all([
                supabaseAdmin
                    .from('events')
                    .select('event_settings, created_by')
                    .eq('id', eventId)
                    .single(),
                supabaseAdmin
                    .from('gift_transactions')
                    .select('guest_name, mp_payment_id')
                    .eq('id', cb.transaction_id)
                    .single()
            ]);

            const settings = typeof eventData?.event_settings === 'string'
                ? JSON.parse(eventData.event_settings)
                : (eventData?.event_settings || {});
            const coupleNames = settings?.coupleNames || 'Casal';
            const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'https://rsvp.vanessabidinotti.com.br').replace(/['"]+/g, '').trim();

            const { sendEmail } = await import('@/lib/email');
            await sendEmail({
                to: adminEmail,
                subject: `💬 RETORNO DE CHARGEBACK: ${coupleNames} respondeu sobre R$ ${formatBRL(Number(cb.amount_gross || 0))}`,
                html: `
                    <div style="font-family: sans-serif; padding: 24px; border: 1px solid #E5E7EB; border-radius: 12px; background: #FFFFFF; max-width: 600px;">
                        <h2 style="color: #991B1B; margin-top: 0;">Resposta dos Noivos sobre Contestação 💬</h2>
                        <p style="font-size: 14px; color: #374151;">
                            O casal <strong>${coupleNames}</strong> (${eventData?.created_by || '-'}) enviou um retorno sobre o chargeback de <strong>R$ ${formatBRL(Number(cb.amount_gross || 0))}</strong> (${txData?.guest_name || 'Convidado'}).
                        </p>
                        <div style="background: #F9FAFB; border-left: 4px solid #991B1B; padding: 14px; border-radius: 6px; margin: 16px 0; font-size: 14px; color: #111827; white-space: pre-wrap;">${message}</div>
                        <p style="font-size: 12px; color: #6B7280;">Enviado em: ${formatDateTimeBRT(nowIso)} • NSU: ${txData?.mp_payment_id || cb.transaction_id}</p>
                        <div style="margin-top: 20px; text-align: center;">
                            <a href="${baseUrl}/admin/evento/${eventId}" style="background: #111827; color: #FFFFFF; padding: 12px 22px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 13px; display: inline-block;">
                                Abrir Evento no Painel Admin
                            </a>
                        </div>
                    </div>
                `
            });
        } catch (mailErr) {
            console.error('[COUPLE CHARGEBACK REPLY EMAIL ERROR]', mailErr);
        }

        return NextResponse.json({ ok: true, chargeback: updated });
    } catch (error: any) {
        console.error('[COUPLE CHARGEBACK REPLY EXCEPTION]', error);
        return NextResponse.json({ error: error.message || 'Erro interno.' }, { status: 500 });
    }
}
