import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyEventOwnership } from '@/lib/verify-ownership';
import { getSession } from '@/lib/auth-utils';
import bcrypt from 'bcryptjs';

export async function PATCH(
    req: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const eventId = params.id;

        // 🔒 Verificar propriedade
        const ownership = await verifyEventOwnership(req, eventId)
        if (!ownership.authorized) return ownership.response

        const data = await req.json();
        const session = await getSession();
        const isAdmin = session?.role === 'admin';

        // Verificar se a chave PIX já existente está sendo alterada
        const { data: currentEvent } = await supabaseAdmin
            .from('events')
            .select('created_by, bank_pix_key, bank_type, bank_beneficiary')
            .eq('id', eventId)
            .single();

        const hadPix = Boolean(currentEvent?.bank_pix_key && String(currentEvent.bank_pix_key).trim() !== '');
        const isPixChanging =
            hadPix &&
            (
                String(data.bankPixKey || '').trim() !== String(currentEvent?.bank_pix_key || '').trim() ||
                String(data.bankType || '').trim() !== String(currentEvent?.bank_type || '').trim() ||
                String(data.bankBeneficiary || '').trim() !== String(currentEvent?.bank_beneficiary || '').trim()
            );

        if (isPixChanging && !isAdmin) {
            const otpCode = String(data.pixOtpCode || '').trim();
            if (!otpCode || otpCode.length !== 6) {
                return NextResponse.json({
                    error: 'OTP_REQUIRED',
                    message: 'Por segurança, informe o código de 6 dígitos enviado ao seu e-mail para alterar a chave PIX.'
                }, { status: 403 });
            }

            const ownerEmail = String(currentEvent?.created_by || '').toLowerCase().trim();
            const nowIso = new Date().toISOString();
            const { data: tokens } = await supabaseAdmin
                .from('email_verification_tokens')
                .select('*')
                .eq('email', ownerEmail)
                .is('used_at', null)
                .gt('expires_at', nowIso)
                .order('created_at', { ascending: false })
                .limit(5);

            const matchingToken = (tokens || []).find(
                (t: any) => t.metadata?.type === 'pix_change' && t.metadata?.eventId === eventId
            );

            if (!matchingToken) {
                return NextResponse.json({
                    error: 'Código expirado ou inválido. Solicite um novo código.'
                }, { status: 400 });
            }

            const isMatch = await bcrypt.compare(otpCode, matchingToken.token_hash);
            if (!isMatch) {
                await supabaseAdmin
                    .from('email_verification_tokens')
                    .update({ attempts: (matchingToken.attempts || 0) + 1 })
                    .eq('id', matchingToken.id);
                return NextResponse.json({ error: 'Código de confirmação incorreto.' }, { status: 400 });
            }

            await supabaseAdmin
                .from('email_verification_tokens')
                .update({ used_at: nowIso })
                .eq('id', matchingToken.id);
        }

        if (data.slug) {
            const { data: existing } = await supabaseAdmin
                .from('events')
                .select('id')
                .eq('slug', data.slug)
                .neq('id', eventId)
                .single();

            if (existing) {
                return NextResponse.json({ error: 'Este endereço já está em uso por outro evento.' }, { status: 400 });
            }
        }

        const { data: updated, error } = await supabaseAdmin
            .from('events')
            .update({
                slug: data.slug,
                gift_list_enabled: data.giftListEnabled,
                tax_payer: data.taxPayer,
                bank_pix_key: data.bankPixKey,
                bank_type: data.bankType,
                bank_beneficiary: data.bankBeneficiary
            })
            .eq('id', eventId)
            .select()
            .single();

        if (error) {
            throw error;
        }

        return NextResponse.json(updated);

    } catch (e) {
        console.error(e);
        return NextResponse.json({ error: 'Erro ao salvar configurações' }, { status: 500 });
    }
}
