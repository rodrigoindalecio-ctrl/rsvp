import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyEventOwnership } from '@/lib/verify-ownership';
import { sendEmail } from '@/lib/email';
import bcrypt from 'bcryptjs';

export async function POST(
    req: NextRequest,
    { params }: { params: { id: string } }
) {
    try {
        const eventId = params.id;
        const ownership = await verifyEventOwnership(req, eventId);
        if (!ownership.authorized) return ownership.response;

        const { data: event, error } = await supabaseAdmin
            .from('events')
            .select('id, created_by, event_settings')
            .eq('id', eventId)
            .single();

        if (error || !event?.created_by) {
            return NextResponse.json({ error: 'Evento ou e-mail do titular não encontrado.' }, { status: 404 });
        }

        const ownerEmail = String(event.created_by).toLowerCase().trim();
        const settings = typeof event.event_settings === 'string'
            ? JSON.parse(event.event_settings)
            : (event.event_settings || {});
        const coupleNames = settings?.coupleNames || 'Casal';

        const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
        const { count } = await supabaseAdmin
            .from('email_verification_tokens')
            .select('id', { count: 'exact', head: true })
            .eq('email', ownerEmail)
            .gte('created_at', fifteenMinutesAgo);

        if ((count || 0) >= 6) {
            return NextResponse.json({
                error: 'Muitas solicitações de código. Aguarde alguns minutos.'
            }, { status: 429 });
        }

        const rawCode = Math.floor(100000 + Math.random() * 900000).toString();
        const tokenHash = await bcrypt.hash(rawCode, 10);
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

        const { error: insertErr } = await supabaseAdmin
            .from('email_verification_tokens')
            .insert({
                email: ownerEmail,
                token_hash: tokenHash,
                metadata: { type: 'pix_change', eventId },
                expires_at: expiresAt
            });

        if (insertErr) {
            console.error('[PIX OTP INSERT ERROR]', insertErr);
            return NextResponse.json({ error: 'Erro ao gerar código de confirmação.' }, { status: 500 });
        }

        await sendEmail({
            to: ownerEmail,
            subject: `🔐 Código de Segurança para Alterar Chave PIX: ${rawCode}`,
            html: `
                <div style="font-family: sans-serif; padding: 24px; border: 1px solid #E5E7EB; border-radius: 14px; max-width: 520px; background: #FFFFFF;">
                    <h2 style="color: #7C2D12; margin-top: 0;">Confirmação de Alteração de Chave PIX</h2>
                    <p style="font-size: 14px; color: #374151; line-height: 1.6;">
                        Olá, <strong>${coupleNames}</strong>. Recebemos uma solicitação para alterar os dados de recebimento (Chave PIX) do seu evento.
                    </p>
                    <div style="margin: 22px 0; padding: 18px; background: #F9FAFB; border: 1px dashed #D1D5DB; border-radius: 12px; text-align: center;">
                        <p style="margin: 0 0 6px; font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #6B7280;">Seu código de verificação</p>
                        <p style="margin: 0; font-size: 32px; font-weight: 900; letter-spacing: 6px; color: #111827;">${rawCode}</p>
                    </div>
                    <p style="font-size: 12px; color: #6B7280;">
                        Válido por 15 minutos. Se você não solicitou esta alteração, altere sua senha imediatamente.
                    </p>
                </div>
            `
        });

        const maskedEmail = ownerEmail.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.min(6, b.length))}${c}`);
        return NextResponse.json({ ok: true, maskedEmail });
    } catch (err: any) {
        console.error('[PIX OTP ERROR]', err);
        return NextResponse.json({ error: err.message || 'Erro interno.' }, { status: 500 });
    }
}
