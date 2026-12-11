'use client'

import { SharedLayout } from '@/app/components/shared-layout'
import { ProtectedRoute } from '@/lib/protected-route'
import { useAdmin } from '@/lib/admin-context'
import { useEffect, useState, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import Link from 'next/link'

function AdminReportsContent() {
    const { events, loading: adminLoading } = useAdmin()
    const [allGuests, setAllGuests] = useState<any[]>([])
    const [loading, setLoading] = useState(true)
    const [activeSection, setActiveSection] = useState<'risk' | 'rsvp'>('risk')
    const [riskData, setRiskData] = useState<{ summary: any; events: any[] } | null>(null)
    const [loadingRisk, setLoadingRisk] = useState(true)

    useEffect(() => {
        async function fetchAllData() {
            setLoading(true)
            try {
                const { data, error } = await supabase
                    .from('guests')
                    .select('*')

                if (error) throw error
                setAllGuests(data || [])
            } catch (err) {
                console.error('Erro ao carregar dados globais:', err)
            } finally {
                setLoading(false)
            }
        }
        fetchAllData()

        setLoadingRisk(true)
        fetch('/api/admin/risk?_t=' + Date.now(), { cache: 'no-store' })
            .then(r => r.json())
            .then(d => {
                if (!d.error) setRiskData(d)
            })
            .catch(err => console.error('Erro ao carregar painel de risco:', err))
            .finally(() => setLoadingRisk(false))
    }, [])

    const metrics = useMemo(() => {
        const stats = {
            totalEvents: events.length,
            totalGroups: allGuests.length,
            totalPeople: 0,
            confirmed: 0,
            pending: 0,
            declined: 0,
            adults: 0,
            childrenPaying: 0,
            childrenFree: 0,
            confirmedAdults: 0,
            confirmedChildrenPaying: 0,
            confirmedChildrenFree: 0
        }

        allGuests.forEach(g => {
            const comps = g.companions_list || []
            const groupSize = 1 + comps.length
            stats.totalPeople += groupSize

            // Categorias (Titular)
            if (g.category === 'adult_paying') stats.adults++
            else if (g.category === 'child_paying') stats.childrenPaying++
            else if (g.category === 'child_not_paying') stats.childrenFree++

            // Status (Titular)
            if (g.status === 'confirmed') {
                stats.confirmed++
                if (g.category === 'adult_paying') stats.confirmedAdults++
                else if (g.category === 'child_paying') stats.confirmedChildrenPaying++
                else if (g.category === 'child_not_paying') stats.confirmedChildrenFree++
            } else if (g.status === 'pending') {
                stats.pending++
            } else {
                stats.declined++
            }

            // Acompanhantes
            comps.forEach((c: any) => {
                const cCat = c.category || 'adult_paying'
                if (cCat === 'adult_paying') stats.adults++
                else if (cCat === 'child_paying') stats.childrenPaying++
                else if (cCat === 'child_not_paying') stats.childrenFree++

                if (c.isConfirmed) {
                    stats.confirmed++
                    if (cCat === 'adult_paying') stats.confirmedAdults++
                    else if (cCat === 'child_paying') stats.confirmedChildrenPaying++
                    else if (cCat === 'child_not_paying') stats.confirmedChildrenFree++
                } else {
                    // Acompanhantes de grupo confirmado que não vão são considerados recusados
                    if (g.status === 'confirmed') stats.declined++
                    else if (g.status === 'pending') stats.pending++
                    else stats.declined++
                }
            })
        })

        return stats
    }, [events, allGuests])

    if (loading || adminLoading) {
        return (
            <SharedLayout role="admin" title="Relatórios" subtitle="Carregando estatísticas...">
                <div className="flex items-center justify-center py-20">
                    <div className="w-12 h-12 border-4 border-brand/20 border-t-brand rounded-full animate-spin" />
                </div>
            </SharedLayout>
        )
    }

    const conversionRate = metrics.totalPeople > 0 ? Math.round((metrics.confirmed / metrics.totalPeople) * 100) : 0

    return (
        <SharedLayout
            role="admin"
            title="Dashboard Global"
            subtitle="Risco, conciliação financeira e estatísticas de RSVP"
        >
            <div className="space-y-6 md:space-y-10">

                {/* SELETOR DE VISÃO */}
                <div className="flex flex-wrap gap-3">
                    <button
                        type="button"
                        onClick={() => setActiveSection('risk')}
                        className={`px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all border ${activeSection === 'risk' ? 'bg-brand text-white border-brand shadow-lg' : 'bg-white text-text-muted border-border-soft hover:border-brand/30'}`}
                    >
                        Risco & Conciliação Financeira
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveSection('rsvp')}
                        className={`px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all border ${activeSection === 'rsvp' ? 'bg-brand text-white border-brand shadow-lg' : 'bg-white text-text-muted border-border-soft hover:border-brand/30'}`}
                    >
                        Estatísticas Globais de RSVP
                    </button>
                </div>

                {activeSection === 'risk' && (
                    <div className="space-y-6">
                        {loadingRisk || !riskData ? (
                            <div className="bg-white rounded-[2rem] p-12 border border-border-soft text-center text-xs font-bold uppercase tracking-widest text-text-muted">
                                Calculando conciliação financeira...
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="bg-white rounded-[2rem] p-6 border border-border-soft shadow-sm">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-2">Volume Bruto Aprovado</p>
                                        <p className="text-2xl font-black text-text-primary">
                                            R$ {Number(riskData.summary.totalGrossVolume || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </p>
                                        <p className="text-[10px] text-text-muted mt-1">
                                            Cartão: R$ {Number(riskData.summary.totalCardVolume || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} • PIX: R$ {Number(riskData.summary.totalPixVolume || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </p>
                                    </div>
                                    <div className="bg-white rounded-[2rem] p-6 border border-border-soft shadow-sm">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-2">Retido por Chargeback</p>
                                        <p className="text-2xl font-black text-danger">
                                            R$ {Number(riskData.summary.totalRetainedChargebacks || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </p>
                                        <p className="text-[10px] text-text-muted mt-1">
                                            {riskData.summary.totalChargebacks || 0} contestação(ões) registrada(s)
                                        </p>
                                    </div>
                                    <div className="bg-white rounded-[2rem] p-6 border border-border-soft shadow-sm">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-2">Eventos com Saldo Negativo</p>
                                        <p className={`text-2xl font-black ${riskData.summary.negativeEventsCount > 0 ? 'text-danger' : 'text-emerald-600'}`}>
                                            {riskData.summary.negativeEventsCount || 0}
                                        </p>
                                        <p className="text-[10px] text-text-muted mt-1">Aguardando compensação</p>
                                    </div>
                                    <div className="bg-white rounded-[2rem] p-6 border border-border-soft shadow-sm">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-2">Saques Pendentes</p>
                                        <p className="text-2xl font-black text-warning">
                                            R$ {Number(riskData.summary.totalPendingWithdrawals || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                        </p>
                                        <p className="text-[10px] text-text-muted mt-1">Em análise na fila</p>
                                    </div>
                                </div>

                                <div className="bg-white rounded-[2rem] border border-border-soft shadow-sm overflow-hidden">
                                    <div className="p-6 border-b border-border-soft flex items-center justify-between">
                                        <div>
                                            <h3 className="text-lg font-serif text-text-primary">Conciliação & Exposição por Evento</h3>
                                            <p className="text-xs text-text-muted">Eventos ordenados por nível de risco (saldo negativo, chargebacks e proporção de cartão).</p>
                                        </div>
                                    </div>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-bg-light text-[10px] font-black uppercase tracking-wider text-text-muted border-b border-border-soft">
                                                <tr>
                                                    <th className="px-5 py-4">Evento / Noivos</th>
                                                    <th className="px-5 py-4">Risco</th>
                                                    <th className="px-5 py-4">Líquido Gerado</th>
                                                    <th className="px-5 py-4">Já Sacado</th>
                                                    <th className="px-5 py-4">Retido CB</th>
                                                    <th className="px-5 py-4">Saldo Disponível</th>
                                                    <th className="px-5 py-4">% Cartão</th>
                                                    <th className="px-5 py-4 text-right">Ação</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-border-soft">
                                                {riskData.events.map((ev: any) => (
                                                    <tr key={ev.eventId} className="hover:bg-bg-light/50">
                                                        <td className="px-5 py-4">
                                                            <p className="font-bold text-text-primary">{ev.coupleNames}</p>
                                                            <p className="text-[10px] text-text-muted">{ev.ownerEmail}</p>
                                                        </td>
                                                        <td className="px-5 py-4">
                                                            <span className={`px-2.5 py-1 rounded-full text-[9px] font-black uppercase ${ev.riskLevel === 'CRITICAL' ? 'bg-danger-light text-danger' : ev.riskLevel === 'WATCH' ? 'bg-warning-light text-warning-dark' : 'bg-emerald-50 text-emerald-700'}`}>
                                                                {ev.riskLevel === 'CRITICAL' ? 'CRÍTICO' : ev.riskLevel === 'WATCH' ? 'ATENÇÃO' : 'NORMAL'}
                                                            </span>
                                                        </td>
                                                        <td className="px-5 py-4 font-bold">
                                                            R$ {Number(ev.totalNet).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                        </td>
                                                        <td className="px-5 py-4 text-text-secondary">
                                                            R$ {Number(ev.completedWithdrawn).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                        </td>
                                                        <td className="px-5 py-4 font-bold text-danger">
                                                            {ev.retainedNet > 0 ? `R$ ${Number(ev.retainedNet).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '-'}
                                                        </td>
                                                        <td className={`px-5 py-4 font-black ${ev.availableNet < 0 ? 'text-danger' : 'text-emerald-700'}`}>
                                                            R$ {Number(ev.availableNet).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                                        </td>
                                                        <td className="px-5 py-4">
                                                            {ev.cardSharePercent}% ({ev.cardCount}/{ev.cardCount + ev.pixCount})
                                                        </td>
                                                        <td className="px-5 py-4 text-right">
                                                            <Link
                                                                href={`/admin/evento/${ev.eventId}`}
                                                                className="px-3 py-1.5 rounded-lg bg-brand-pale text-brand font-black text-[10px] uppercase hover:bg-brand hover:text-white transition-all"
                                                            >
                                                                Abrir
                                                            </Link>
                                                        </td>
                                                    </tr>
                                                ))}
                                                {riskData.events.length === 0 && (
                                                    <tr>
                                                        <td colSpan={8} className="px-5 py-10 text-center text-text-muted italic">
                                                            Nenhum evento com movimentação financeira ainda.
                                                        </td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                )}

                {activeSection === 'rsvp' && (
                <>
                {/* ── BIG NUMBERS ────────────────────────────────────────── */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
                    <div className="bg-white rounded-[2rem] md:rounded-[2.5rem] p-6 md:p-10 border border-border-soft shadow-sm group hover:border-brand/20 transition-all">
                        <p className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] mb-4 text-center">Saúde da Plataforma</p>
                        <div className="flex flex-col items-center">
                            <div className="relative w-24 h-24 md:w-32 md:h-32 flex items-center justify-center mb-4">
                                <svg viewBox="0 0 100 100" className="w-full h-full transform -rotate-90 overflow-visible">
                                    <circle cx="50" cy="50" r="42" stroke="currentColor" strokeWidth="8" fill="transparent" className="text-bg-light" />
                                    <circle
                                        cx="50" cy="50" r="42"
                                        stroke="currentColor" strokeWidth="8"
                                        fill="transparent"
                                        strokeDasharray="263.89"
                                        strokeDashoffset={263.89 - (263.89 * conversionRate) / 100}
                                        strokeLinecap="round"
                                        className="text-brand transition-all duration-1000"
                                    />
                                </svg>
                                <span className="absolute text-2xl md:text-3xl font-black text-text-primary tracking-tighter">{conversionRate}%</span>
                            </div>
                            <p className="text-[8px] md:text-[9px] font-bold text-text-muted uppercase tracking-widest">Taxa média de adesão</p>
                        </div>
                    </div>

                    <div className="bg-brand rounded-[2rem] md:rounded-[2.5rem] p-8 md:p-10 text-white shadow-2xl shadow-brand/20 flex flex-col items-center justify-center text-center">
                        <p className="text-[9px] md:text-[10px] font-black text-brand-pale uppercase tracking-[0.2em] mb-3">Volume de Convidados</p>
                        <h3 className="text-4xl md:text-6xl font-black text-white tracking-tighter mb-2">{metrics.totalPeople}</h3>
                        <p className="text-[8px] md:text-[10px] font-bold text-white/80 uppercase tracking-widest">Pessoas mapeadas no sistema</p>
                    </div>

                    <div className="bg-white rounded-[2rem] md:rounded-[2.5rem] p-8 md:p-10 border border-border-soft shadow-sm flex flex-col items-center justify-center text-center">
                        <p className="text-[9px] md:text-[10px] font-black text-text-muted uppercase tracking-[0.2em] mb-3">Ecossistema Ativo</p>
                        <h3 className="text-4xl md:text-6xl font-black text-text-primary tracking-tighter mb-2">{metrics.totalEvents}</h3>
                        <p className="text-[8px] md:text-[10px] font-bold text-text-muted uppercase tracking-widest">Eventos criados e ativos</p>
                    </div>
                </div>

                {/* ── BREAKDOWN METRICS ──────────────────────────────────── */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-10">

                    {/* Status Breakdown */}
                    <div className="bg-surface rounded-[2rem] md:rounded-[3rem] border border-border-soft p-8 md:p-10 shadow-sm">
                        <h4 className="text-lg md:text-xl font-serif font-black text-text-primary mb-6 md:mb-8 tracking-tight italic">Status de Confirmações</h4>
                        <div className="space-y-5 md:space-y-6">
                            <StatBar label="Confirmados" count={metrics.confirmed} total={metrics.totalPeople} color="bg-success" textColor="text-success-dark" />
                            <StatBar label="Pendentes" count={metrics.pending} total={metrics.totalPeople} color="bg-warning" textColor="text-warning-dark" />
                            <StatBar label="Ausentes" count={metrics.declined} total={metrics.totalPeople} color="bg-danger" textColor="text-danger-dark" />
                        </div>
                    </div>

                    {/* Category Breakdown */}
                    <div className="bg-surface rounded-[2rem] md:rounded-[3rem] border border-border-soft p-8 md:p-10 shadow-sm">
                        <h4 className="text-lg md:text-xl font-serif font-black text-text-primary mb-6 md:mb-8 tracking-tight italic">Perfil do Público</h4>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <CategoryMiniCard label="Adultos" current={metrics.confirmedAdults} total={metrics.adults} />
                            <CategoryMiniCard label="Crianças Pag." current={metrics.confirmedChildrenPaying} total={metrics.childrenPaying} />
                            <CategoryMiniCard label="Crianças Free" current={metrics.confirmedChildrenFree} total={metrics.childrenFree} />
                        </div>
                        <div className="mt-8 md:mt-10 p-5 md:p-6 bg-brand-pale/30 rounded-2xl border border-brand/5">
                            <div className="flex justify-between items-center text-[9px] md:text-[10px] font-black uppercase tracking-widest text-brand">
                                <span>Eficiência de Buffet</span>
                                <span>{Math.round((metrics.confirmedAdults + metrics.confirmedChildrenPaying) / ((metrics.adults + metrics.childrenPaying) || 1) * 100)}%</span>
                            </div>
                        </div>
                    </div>

                </div>
                </>
                )}

                <div className="py-10 text-center">
                    <p className="text-[9px] font-black text-text-muted/40 uppercase tracking-[0.3em]">Vanessa Bidinotti • Inteligência em RSVP</p>
                </div>

            </div>
        </SharedLayout>
    )
}

function StatBar({ label, count, total, color, textColor }: { label: string, count: number, total: number, color: string, textColor: string }) {
    const percent = total > 0 ? (count / total) * 100 : 0
    return (
        <div className="space-y-2">
            <div className="flex justify-between items-center text-[10px] font-black uppercase tracking-widest">
                <span className="text-text-muted">{label}</span>
                <span className={textColor}>{count} <span className="opacity-40 font-bold">({Math.round(percent)}%)</span></span>
            </div>
            <div className="h-3 bg-bg-light rounded-full overflow-hidden border border-border-soft shadow-inner">
                <div className={`h-full ${color} rounded-full transition-all duration-1000`} style={{ width: `${percent}%` }} />
            </div>
        </div>
    )
}

function CategoryMiniCard({ label, current, total }: { label: string, current: number, total: number }) {
    return (
        <div className="text-center p-6 bg-bg-light rounded-2xl border border-border-soft">
            <p className="text-[8px] font-black text-text-muted uppercase tracking-widest mb-3">{label}</p>
            <p className="text-2xl font-black text-text-primary tracking-tighter mb-1">{current}</p>
            <p className="text-[8px] font-bold text-text-muted/60 uppercase">de {total}</p>
        </div>
    )
}

export default function AdminReportsPage() {
    return (
        <ProtectedRoute requireAdmin={true}>
            <AdminReportsContent />
        </ProtectedRoute>
    )
}
