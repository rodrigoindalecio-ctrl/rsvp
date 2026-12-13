import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyAuth } from '@/lib/auth-utils';
import { computeFinancialStats } from '@/lib/chargeback-helpers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

        const todayStart = new Date(now);
        todayStart.setHours(0, 0, 0, 0);
        const next7DaysEnd = new Date(todayStart);
        next7DaysEnd.setDate(next7DaysEnd.getDate() + 7);
        next7DaysEnd.setHours(23, 59, 59, 999);

        const [
            pendingWRes,
            newUsersRes,
            eventsRes,
            allTxsRes,
            allWithdrawalsRes,
            chargebacksRes
        ] = await Promise.all([
            supabaseAdmin
                .from('withdrawals')
                .select('id, amount')
                .ilike('status', 'pending'),
            supabaseAdmin
                .from('admin_users')
                .select('id', { count: 'exact', head: true })
                .gt('created_at', sevenDaysAgo.toISOString()),
            supabaseAdmin
                .from('events')
                .select('id, slug, event_settings, gift_list_enabled, bank_pix_key'),
            supabaseAdmin
                .from('gift_transactions')
                .select('id, event_id, status, amount_bruto, amount_gross, amount_net, amount_fee, release_date, withdrawal_id, created_at, paid_at')
                .in('status', ['APPROVED', 'CHARGEBACK'])
                .order('created_at', { ascending: true }),
            supabaseAdmin
                .from('withdrawals')
                .select('id, event_id, amount, status'),
            supabaseAdmin
                .from('chargebacks')
                .select('id, event_id, transaction_id, status, amount_net_retained')
        ]);

        if (allTxsRes.error) throw allTxsRes.error;

        const pendingWithdrawalsList = pendingWRes.data || [];
        const pendingWithdrawals = pendingWithdrawalsList.length;
        const pendingWithdrawalsAmount = Math.round(
            pendingWithdrawalsList.reduce((acc, w) => acc + Number(w.amount || 0), 0) * 100
        ) / 100;

        const events = eventsRes.data || [];
        const allTxs = allTxsRes.data || [];
        const allWithdrawals = allWithdrawalsRes.data || [];
        const chargebacks = chargebacksRes.error ? [] : (chargebacksRes.data || []);

        // Próximos 7 dias lendo event_settings.eventDate
        let upcomingEvents7d = 0;
        for (const ev of events) {
            const settings = typeof ev.event_settings === 'string'
                ? JSON.parse(ev.event_settings)
                : (ev.event_settings || {});
            const rawDate = settings?.eventDate;
            if (!rawDate) continue;
            const parsed = new Date(`${String(rawDate).slice(0, 10)}T12:00:00`);
            if (!Number.isNaN(parsed.getTime()) && parsed >= todayStart && parsed <= next7DaysEnd) {
                upcomingEvents7d++;
            }
        }

        // Histórico de 7 e 30 dias + receita da plataforma
        const buildDateBuckets = (days: number) => {
            const map: Record<string, { total: number; count: number }> = {};
            for (let i = days - 1; i >= 0; i--) {
                const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                map[d] = { total: 0, count: 0 };
            }
            return map;
        };

        const history7d = buildDateBuckets(7);
        const history30d = buildDateBuckets(30);

        let revenue7d = 0;
        let revenue30d = 0;
        let totalRevenueAllTime = 0;
        const eventRecentCounts: Record<string, { count: number; lastTx: Date }> = {};

        for (const tx of allTxs) {
            if (String(tx.status || '').toUpperCase() !== 'APPROVED') continue;

            const fee = Number(tx.amount_fee || 0);
            const gross = Number(tx.amount_bruto || tx.amount_gross || 0);
            const refDateStr = tx.paid_at || tx.created_at;
            const txTime = new Date(refDateStr);
            const dateKey = txTime.toISOString().split('T')[0];

            totalRevenueAllTime += fee;

            if (txTime >= thirtyDaysAgo) {
                revenue30d += fee;
                if (history30d[dateKey]) {
                    history30d[dateKey].total += gross;
                    history30d[dateKey].count += 1;
                }
            }

            if (txTime >= sevenDaysAgo) {
                revenue7d += fee;
                if (history7d[dateKey]) {
                    history7d[dateKey].total += gross;
                    history7d[dateKey].count += 1;
                }
            }

            if (txTime > oneHourAgo) {
                eventRecentCounts[tx.event_id] = {
                    count: (eventRecentCounts[tx.event_id]?.count || 0) + 1,
                    lastTx: txTime
                };
            }
        }

        const anomalies = Object.entries(eventRecentCounts)
            .filter(([, v]) => v.count >= 5)
            .map(([event_id, v]) => ({
                event_id,
                count: v.count,
                type: 'HIGH_VOLUME_SHORT_TIME'
            }));

        // Saúde financeira e risco por evento
        let totalToTransfer = 0;
        let totalRetainedChargebacks = 0;
        let negativeEventsCount = 0;
        let activeChargebacksCount = 0;
        const eventBadges: Record<string, {
            giftListEnabled: boolean;
            hasPix: boolean;
            availableNet: number;
            pendingNet: number;
            retainedNet: number;
            chargebackCount: number;
        }> = {};

        for (const ev of events) {
            const evTx = allTxs.filter((t) => t.event_id === ev.id);
            const evW = allWithdrawals.filter((w) => w.event_id === ev.id);
            const evCb = chargebacks.filter((c) => c.event_id === ev.id);

            const stats = computeFinancialStats({
                transactions: evTx as any[],
                withdrawals: evW as any[],
                chargebacks: evCb as any[],
                now
            });

            const activeCbs = evCb.filter((c) =>
                ['OPEN', 'DISPUTING', 'DEDUCTED'].includes(String(c.status || '').toUpperCase())
            );
            activeChargebacksCount += activeCbs.length;
            totalRetainedChargebacks += stats.retainedNet;

            if (stats.availableNet < 0) {
                negativeEventsCount++;
            } else {
                totalToTransfer += stats.availableNet;
            }
            totalToTransfer += stats.pendingNet;

            eventBadges[ev.id] = {
                giftListEnabled: Boolean(ev.gift_list_enabled),
                hasPix: Boolean(ev.bank_pix_key && String(ev.bank_pix_key).trim() !== ''),
                availableNet: stats.availableNet,
                pendingNet: stats.pendingNet,
                retainedNet: stats.retainedNet,
                chargebackCount: activeCbs.length
            };
        }

        return NextResponse.json({
            pendingWithdrawals,
            pendingWithdrawalsAmount,
            newUsers7d: newUsersRes.count || 0,
            upcomingEvents7d,
            totalRevenue: Math.round(revenue7d * 100) / 100,
            financialHealth: {
                revenue7d: Math.round(revenue7d * 100) / 100,
                revenue30d: Math.round(revenue30d * 100) / 100,
                totalRevenueAllTime: Math.round(totalRevenueAllTime * 100) / 100,
                totalToTransfer: Math.round(totalToTransfer * 100) / 100,
                totalRetainedChargebacks: Math.round(totalRetainedChargebacks * 100) / 100
            },
            riskSummary: {
                negativeEventsCount,
                activeChargebacksCount,
                anomalyCount: anomalies.length
            },
            transactionHistory: Object.entries(history7d).map(([date, val]) => ({ date, ...val })),
            transactionHistory30d: Object.entries(history30d).map(([date, val]) => ({ date, ...val })),
            anomalies,
            eventBadges
        });
    } catch (e: any) {
        console.error('[ADMIN METRICS]', e);
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
