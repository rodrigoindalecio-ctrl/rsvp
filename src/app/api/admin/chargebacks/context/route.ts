import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth } from '@/lib/auth-utils';
import { crossReferenceTransactionEvidence } from '@/lib/chargeback-helpers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });

        const transactionId = req.nextUrl.searchParams.get('transactionId');
        if (!transactionId) {
            return NextResponse.json({ error: 'transactionId é obrigatório.' }, { status: 400 });
        }

        const context = await crossReferenceTransactionEvidence(transactionId);
        if (!context) {
            return NextResponse.json({ error: 'Transação não encontrada.' }, { status: 404 });
        }

        return NextResponse.json(context);
    } catch (error: any) {
        console.error('[CHARGEBACK CONTEXT ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro ao cruzar evidências.' }, { status: 500 });
    }
}
