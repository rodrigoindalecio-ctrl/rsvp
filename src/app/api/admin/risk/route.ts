import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyAuth } from '@/lib/auth-utils';
import { computeFinancialStats } from '@/lib/chargeback-helpers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) {
            return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });
        }

        const [eventsRes, txRes, withdrawalsRes, cbRes] = await Promise.all([
            supabaseAdmin
                .from('events')
                .select('id, slug, created_by, event_settings, gift_list_enabled'),
            supabaseAdmin
                .from('gift_transactions')
                .select('id, event_id, status, amount_bruto, amount_gross, amount_net, payment_method, release_date, withdrawal_id')
                .in('status', ['APPROVED', 'CHARGEBACK']),
            supabaseAdmin
                .from('withdrawals')
                .select('id, event_id, amount, status'),
            supabaseAdmin
                .from('chargebacks')
                .select('id, event_id, transaction_id, status, amount_gross, amount_net_retained')
        ]);

        const events = eventsRes.data || [];
        const transactions = txRes.data || [];
        const withdrawals = withdrawalsRes.data || [];
        const chargebacks = cbRes.error ? [] : (cbRes.data || []);

        const now = new Date();
        let totalGrossVolume = 0;
        let totalNetVolume = 0;
        let totalCardVolume = 0;
        let totalPixVolume = 0;
        let totalRetainedChargebacks = 0;
        let totalPendingWithdrawals = 0;
        let negativeEventsCount = 0;

        const eventRows = events.map((ev: any) => {
            const settings = typeof ev.event_settings === 'string'
                ? JSON.parse(ev.event_settings)
                : (ev.event_settings || {});
            const coupleNames = settings?.coupleNames || ev.slug || 'Evento';

            const evTx = transactions.filter((t: any) => t.event_id === ev.id);
            const evW = withdrawals.filter((w: any) => w.event_id === ev.id);
            const evCb = chargebacks.filter((c: any) => c.event_id === ev.id);

            const stats = computeFinancialStats({
                transactions: evTx as any[],
                withdrawals: evW as any[],
                chargebacks: evCb as any[],
                now
            });

            let brutoApproved = 0;
            let cardCount = 0;
            let pixCount = 0;
            let cardAmount = 0;
            let pixAmount = 0;

            for (const t of evTx) {
                if (String(t.status || '').toUpperCase() === 'APPROVED') {
                    const gross = Number(t.amount_bruto || t.amount_gross || 0);
                    brutoApproved += gross;
                    const pm = String(t.payment_method || '').toUpperCase();
                    if (pm.includes('CARD')) {
                        cardCount++;
                        cardAmount += gross;
                    } else {
                        pixCount++;
                        pixAmount += gross;
                    }
                }
            }

            const completedWithdrawn = evW
                .filter((w: any) => String(w.status || '').toUpperCase() === 'COMPLETED')
                .reduce((acc: number, w: any) => acc + Number(w.amount || 0), 0);

            const pendingWithdrawn = evW
                .filter((w: any) => String(w.status || '').toUpperCase() === 'PENDING')
                .reduce((acc: number, w: any) => acc + Number(w.amount || 0), 0);

            const totalCount = cardCount + pixCount;
            const cardSharePercent = totalCount > 0 ? Math.round((cardCount / totalCount) * 100) : 0;

            let riskLevel: 'CRITICAL' | 'WATCH' | 'LOW' = 'LOW';
            if (stats.availableNet < 0 || evCb.length > 0) {
                riskLevel = 'CRITICAL';
            } else if (cardSharePercent >= 60 && stats.totalNet >= 500) {
                riskLevel = 'WATCH';
            }

            totalGrossVolume += brutoApproved;
            totalNetVolume += stats.totalNet;
            totalCardVolume += cardAmount;
            totalPixVolume += pixAmount;
            totalRetainedChargebacks += stats.retainedNet;
            totalPendingWithdrawals += pendingWithdrawn;
            if (stats.availableNet < 0) negativeEventsCount++;

            return {
                eventId: ev.id,
                slug: ev.slug || '',
                coupleNames,
                ownerEmail: ev.created_by || '-',
                eventDate: settings?.eventDate || null,
                totalBruto: Math.round(brutoApproved * 100) / 100,
                totalNet: stats.totalNet,
                availableNet: stats.availableNet,
                retainedNet: stats.retainedNet,
                completedWithdrawn: Math.round(completedWithdrawn * 100) / 100,
                pendingWithdrawn: Math.round(pendingWithdrawn * 100) / 100,
                cardCount,
                pixCount,
                cardSharePercent,
                chargebackCount: evCb.length,
                riskLevel
            };
        });

        // Ordenar: eventos críticos/negativos primeiro, depois por volume
        eventRows.sort((a: any, b: any) => {
            const rank: Record<string, number> = { CRITICAL: 0, WATCH: 1, LOW: 2 };
            if (rank[a.riskLevel] !== rank[b.riskLevel]) {
                return rank[a.riskLevel] - rank[b.riskLevel];
            }
            return b.totalBruto - a.totalBruto;
        });

        return NextResponse.json({
            summary: {
                totalGrossVolume: Math.round(totalGrossVolume * 100) / 100,
                totalNetVolume: Math.round(totalNetVolume * 100) / 100,
                totalCardVolume: Math.round(totalCardVolume * 100) / 100,
                totalPixVolume: Math.round(totalPixVolume * 100) / 100,
                totalRetainedChargebacks: Math.round(totalRetainedChargebacks * 100) / 100,
                totalPendingWithdrawals: Math.round(totalPendingWithdrawals * 100) / 100,
                negativeEventsCount,
                totalChargebacks: chargebacks.length
            },
            events: eventRows.filter((r: any) => r.totalBruto > 0 || r.chargebackCount > 0 || r.completedWithdrawn > 0)
        });
    } catch (error: any) {
        console.error('[ADMIN RISK API ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro ao gerar relatório de risco.' }, { status: 500 });
    }
}
