import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { sendChargebackNotificationEmail } from '@/lib/chargeback-helpers';

export async function POST(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) {
            return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });
        }

        const body = await req.json();
        let chargebackId = body.chargebackId as string | undefined;

        if (!chargebackId && body.transactionId) {
            const { data: cb } = await supabaseAdmin
                .from('chargebacks')
                .select('id')
                .eq('transaction_id', body.transactionId)
                .maybeSingle();
            chargebackId = cb?.id;
        }

        if (!chargebackId) {
            return NextResponse.json({ error: 'chargebackId ou transactionId é obrigatório.' }, { status: 400 });
        }

        const result = await sendChargebackNotificationEmail(chargebackId);

        return NextResponse.json({
            ok: true,
            recipientEmail: result.recipientEmail,
            notifiedAt: result.notifiedAt
        });
    } catch (error: any) {
        console.error('[CHARGEBACK NOTIFY ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro ao enviar notificação.' }, { status: 500 });
    }
}
