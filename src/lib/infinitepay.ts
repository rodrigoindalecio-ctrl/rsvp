export interface InfinitePayCheckResult {
    paid: boolean;
    captureMethod: string;
    paidAmountCents?: number;
    raw?: any;
    error?: string;
}

/**
 * Consulta o endpoint oficial `payment_check` da InfinitePay para confirmar
 * se a transação foi efetivamente paga antes de aprová-la no banco.
 * Nunca retorna `paid: true` em caso de erro ou ausência de parâmetros.
 */
export async function verifyInfinitePayPayment(params: {
    orderNsu: string;
    transactionNsu?: string | null;
    slug?: string | null;
}): Promise<InfinitePayCheckResult> {
    const { orderNsu, transactionNsu, slug } = params;

    if (!orderNsu || !transactionNsu || !slug) {
        return {
            paid: false,
            captureMethod: 'unknown',
            error: 'Parâmetros obrigatórios (order_nsu, transaction_nsu, slug) ausentes.'
        };
    }

    try {
        const res = await fetch('https://api.checkout.infinitepay.io/payment_check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                handle: process.env.INFINITEPAY_HANDLE || 'vanessa-bidinotti-vicent',
                order_nsu: orderNsu,
                transaction_nsu: transactionNsu,
                slug
            })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return {
                paid: false,
                captureMethod: 'unknown',
                raw: data,
                error: `HTTP ${res.status} ao consultar InfinitePay`
            };
        }

        const isPaid = data?.paid === true;
        return {
            paid: isPaid,
            captureMethod: String(data?.capture_method || 'pix'),
            paidAmountCents: typeof data?.paid_amount === 'number' ? data.paid_amount : undefined,
            raw: data
        };
    } catch (err: any) {
        return {
            paid: false,
            captureMethod: 'unknown',
            error: err?.message || 'Erro de rede ao consultar InfinitePay'
        };
    }
}

/**
 * Calcula a data de liberação: D+1 para PIX, D+7 (configurável) para Cartão de Crédito.
 */
export function calculateInfinitePayReleaseDate(captureMethod: string): Date {
    const isPix = String(captureMethod || '').toLowerCase() === 'pix';
    const cardDays = Math.max(1, Number(process.env.INFINITEPAY_CARD_RELEASE_DAYS || 7));
    const daysToRelease = isPix ? 1 : cardDays;

    const releaseDate = new Date();
    releaseDate.setDate(releaseDate.getDate() + daysToRelease);
    return releaseDate;
}
