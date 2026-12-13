'use client'

import { SharedLayout } from '@/app/components/shared-layout'
import { ProtectedRoute } from '@/lib/protected-route'
import { useAdmin } from '@/lib/admin-context'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useMemo } from 'react'
import { supabase } from '@/lib/supabase'

type EventFilterTab = 'all' | 'upcoming' | 'past' | 'risk'

function AdminDashboardContent() {
  const { events, metrics } = useAdmin()
  const router = useRouter()
  const [searchTerm, setSearchTerm] = useState('')
  const [eventFilter, setEventFilter] = useState<EventFilterTab>('all')
  const [chartRange, setChartRange] = useState<'7d' | '30d'>('7d')
  const [guestCounts, setGuestCounts] = useState<Record<string, any>>({})
  const [giftTotals, setGiftTotals] = useState<Record<string, number>>({})

  useEffect(() => {
    if (events.length === 0) return

    async function fetchCounts() {
      const counts: Record<string, any> = {}
      try {
        const { data, error } = await supabase
          .from('guests')
          .select('event_id, status, companions_list')

        if (error) throw error

        data.forEach(g => {
          if (!counts[g.event_id]) {
            counts[g.event_id] = { total: 0, confirmed: 0, pending: 0 }
          }
          const cCount = 1 + (g.companions_list?.length || 0)
          counts[g.event_id].total += cCount

          if (g.status === 'confirmed') {
            counts[g.event_id].confirmed += 1 + (g.companions_list?.filter((c: any) => c.isConfirmed).length || 0)
          } else if (g.status === 'pending') {
            counts[g.event_id].pending += cCount
          }
        })
        setGuestCounts(counts)
      } catch (err) {
        console.error('Erro ao carregar contagens:', err)
      }
    }

    fetchCounts()
  }, [events])

  useEffect(() => {
    if (events.length === 0) return
    async function fetchGiftTotals() {
      try {
        const { data, error } = await supabase
          .from('gift_transactions')
          .select('event_id, amount_net')
          .eq('status', 'APPROVED')

        if (error) throw error

        const totals: Record<string, number> = {}
        ;(data || []).forEach((t: any) => {
          totals[t.event_id] = (totals[t.event_id] || 0) + Number(t.amount_net)
        })
        setGiftTotals(totals)
      } catch (err) {
        console.error('Erro ao buscar totais de presentes:', err)
      }
    }
    fetchGiftTotals()
  }, [events])

  const eventBadges: Record<string, any> = (metrics as any)?.eventBadges || {}
  const riskSummary = (metrics as any)?.riskSummary || { negativeEventsCount: 0, activeChargebacksCount: 0, anomalyCount: 0 }
  const financialHealth = (metrics as any)?.financialHealth || {
    revenue7d: metrics?.totalRevenue || 0,
    revenue30d: 0,
    totalRevenueAllTime: 0,
    totalToTransfer: 0,
    totalRetainedChargebacks: 0
  }

  const hasRiskAlert =
    (riskSummary.negativeEventsCount || 0) > 0 ||
    (riskSummary.activeChargebacksCount || 0) > 0 ||
    (riskSummary.anomalyCount || 0) > 0

  const chartData = useMemo(() => {
    if (chartRange === '30d' && Array.isArray((metrics as any)?.transactionHistory30d)) {
      return (metrics as any).transactionHistory30d
    }
    return metrics?.transactionHistory || []
  }, [chartRange, metrics])

  const todayStart = useMemo(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  }, [])

  const filteredEvents = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    const list = events.filter(event => {
      const couple = (event.eventSettings?.coupleNames || '').toLowerCase()
      const slug = (event.slug || '').toLowerCase()
      if (query && !couple.includes(query) && !slug.includes(query)) return false

      const rawDate = event.eventSettings?.eventDate
      const evDate = rawDate ? new Date(`${String(rawDate).slice(0, 10)}T12:00:00`) : null
      const badge = eventBadges[event.id]

      if (eventFilter === 'upcoming') {
        return evDate ? evDate >= todayStart : false
      }
      if (eventFilter === 'past') {
        return evDate ? evDate < todayStart : false
      }
      if (eventFilter === 'risk') {
        return Boolean(badge && (badge.availableNet < 0 || badge.chargebackCount > 0))
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (eventFilter === 'upcoming') {
        const da = a.eventSettings?.eventDate ? new Date(a.eventSettings.eventDate).getTime() : Infinity
        const db = b.eventSettings?.eventDate ? new Date(b.eventSettings.eventDate).getTime() : Infinity
        return da - db
      }
      if (eventFilter === 'past') {
        const da = a.eventSettings?.eventDate ? new Date(a.eventSettings.eventDate).getTime() : 0
        const db = b.eventSettings?.eventDate ? new Date(b.eventSettings.eventDate).getTime() : 0
        return db - da
      }
      return 0
    })
  }, [events, searchTerm, eventFilter, eventBadges, todayStart])

  const formatBRL = (value: number) =>
    `R$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const pendingWithdrawalsCount = metrics?.pendingWithdrawals || 0
  const pendingWithdrawalsAmount = Number((metrics as any)?.pendingWithdrawalsAmount || 0)
  const newUsers7d = (metrics as any)?.newUsers7d ?? metrics?.newUsers ?? 0
  const upcomingEvents7d = (metrics as any)?.upcomingEvents7d ?? metrics?.upcomingEvents ?? 0

  return (
    <SharedLayout
      role="admin"
      title="Painel Administrativo"
      subtitle="Visão geral, risco financeiro e gestão de eventos"
      headerActions={
        <>
          <button
            onClick={() => router.push('/admin/novo-evento')}
            className="px-5 py-3 bg-emerald-600 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-emerald-600/20 hover:bg-emerald-700 hover:-translate-y-0.5 transition-all flex items-center gap-2"
          >
            + Novo Evento
          </button>
          <button
            onClick={() => router.push('/admin/users')}
            className="px-5 py-3 bg-white border border-border-soft rounded-2xl text-[10px] font-black uppercase tracking-widest text-text-secondary hover:text-brand hover:border-brand/20 transition-all shadow-sm flex items-center gap-2"
          >
            👥 Usuários
          </button>
          <button
            onClick={() => router.push('/admin/presentes/biblioteca')}
            className="px-5 py-3 bg-white border border-border-soft rounded-2xl text-[10px] font-black uppercase tracking-widest text-text-secondary hover:text-brand hover:border-brand/20 transition-all shadow-sm flex items-center gap-2"
          >
            📚 Biblioteca
          </button>
          <button
            onClick={() => router.push('/admin/withdrawals')}
            className="px-5 py-3 bg-white border border-border-soft rounded-2xl text-[10px] font-black uppercase tracking-widest text-text-secondary hover:text-brand hover:border-brand/20 transition-all shadow-sm flex items-center gap-2"
          >
            💰 Saques
          </button>
          <button
            onClick={() => router.push('/admin/reports')}
            className="px-5 py-3 bg-brand text-white rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-brand/20 hover:bg-brand/90 hover:-translate-y-0.5 transition-all flex items-center gap-2"
          >
            📊 Relatórios
          </button>
        </>
      }
    >
      {/* ── SEÇÃO DE EXCEÇÕES E ALERTAS OPERACIONAIS ─────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {/* Saques Pendentes */}
        <div
          onClick={() => router.push('/admin/withdrawals')}
          className={`p-6 rounded-[2rem] border transition-all cursor-pointer flex items-center justify-between group ${pendingWithdrawalsCount > 0 ? 'bg-danger/5 border-danger/30 hover:bg-danger/10' : 'bg-surface border-border-soft opacity-75 hover:opacity-100'}`}
        >
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-1">Saques Pendentes</p>
            <h4 className={`text-2xl font-black ${pendingWithdrawalsCount > 0 ? 'text-danger' : 'text-text-primary'}`}>
              {pendingWithdrawalsCount}
            </h4>
            <p className="text-[10px] font-bold text-text-muted mt-0.5">
              {pendingWithdrawalsCount > 0 ? formatBRL(pendingWithdrawalsAmount) : 'Fila zerada'}
            </p>
          </div>
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all group-hover:scale-110 ${pendingWithdrawalsCount > 0 ? 'bg-danger text-white shadow-lg shadow-danger/20' : 'bg-bg-light text-text-muted'}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></svg>
          </div>
        </div>

        {/* Risco & Chargebacks */}
        <div
          onClick={() => router.push('/admin/reports')}
          className={`p-6 rounded-[2rem] border transition-all cursor-pointer flex items-center justify-between group ${hasRiskAlert ? 'bg-danger/5 border-danger/30 hover:bg-danger/10' : 'bg-surface border-border-soft opacity-75 hover:opacity-100'}`}
        >
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-1">Risco & Chargebacks</p>
            <h4 className={`text-2xl font-black ${hasRiskAlert ? 'text-danger' : 'text-emerald-600'}`}>
              {hasRiskAlert ? `${riskSummary.activeChargebacksCount || riskSummary.anomalyCount} ALERTA` : 'OK'}
            </h4>
            <p className="text-[10px] font-bold text-text-muted mt-0.5">
              {riskSummary.negativeEventsCount > 0
                ? `${riskSummary.negativeEventsCount} saldo(s) negativo(s)`
                : hasRiskAlert
                  ? 'Verificar conciliação'
                  : 'Sem pendências'}
            </p>
          </div>
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all group-hover:scale-110 ${hasRiskAlert ? 'bg-danger text-white shadow-lg shadow-danger/20' : 'bg-bg-light text-text-muted'}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
          </div>
        </div>

        {/* Eventos Próximos (7 dias) */}
        <div
          onClick={() => setEventFilter('upcoming')}
          className="p-6 bg-surface border border-border-soft rounded-[2rem] cursor-pointer flex items-center justify-between group opacity-90 hover:opacity-100 hover:border-brand/20 transition-all"
        >
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-1">Eventos (Próx. 7d)</p>
            <h4 className="text-2xl font-black text-text-primary">{upcomingEvents7d}</h4>
            <p className="text-[10px] font-bold text-text-muted mt-0.5">Agenda da semana</p>
          </div>
          <div className="w-12 h-12 bg-bg-light text-text-muted rounded-2xl flex items-center justify-center transition-all group-hover:scale-110">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><rect width="18" height="18" x="3" y="4" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
          </div>
        </div>

        {/* Novos Cadastros (7d) */}
        <div
          onClick={() => router.push('/admin/users')}
          className={`p-6 rounded-[2rem] border transition-all cursor-pointer flex items-center justify-between group ${newUsers7d > 0 ? 'bg-brand/5 border-brand/20 hover:bg-brand/10' : 'bg-surface border-border-soft opacity-75 hover:opacity-100'}`}
        >
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted mb-1">Novos Cadastros (7d)</p>
            <h4 className={`text-2xl font-black ${newUsers7d > 0 ? 'text-brand' : 'text-text-primary'}`}>
              +{newUsers7d}
            </h4>
            <p className="text-[10px] font-bold text-text-muted mt-0.5">Contas criadas na semana</p>
          </div>
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all group-hover:scale-110 ${newUsers7d > 0 ? 'bg-brand text-white shadow-lg shadow-brand/20' : 'bg-bg-light text-text-muted'}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          </div>
        </div>
      </div>

      {/* ── TORRE DE CONTROLE + SAÚDE FINANCEIRA ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-10">
        <div className="lg:col-span-2 bg-gradient-to-br from-brand-dark to-[#5C1D0B] rounded-[3rem] p-8 md:p-10 shadow-2xl relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-96 h-96 bg-white/5 rounded-full -mr-48 -mt-48 blur-3xl pointer-events-none" />

          <div className="relative z-10">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
              <div>
                <h3 className="text-xl font-black text-white tracking-tight">Torre de Controle</h3>
                <p className="text-[10px] font-black text-white/50 uppercase tracking-[0.2em]">
                  Volume Bruto Aprovado ({chartRange === '7d' ? 'Últimos 7 dias' : 'Últimos 30 dias'})
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-white/10 rounded-full border border-white/10">
                <button
                  type="button"
                  onClick={() => setChartRange('7d')}
                  className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${chartRange === '7d' ? 'bg-white text-brand-dark' : 'text-white/70 hover:text-white'}`}
                >
                  7 dias
                </button>
                <button
                  type="button"
                  onClick={() => setChartRange('30d')}
                  className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${chartRange === '30d' ? 'bg-white text-brand-dark' : 'text-white/70 hover:text-white'}`}
                >
                  30 dias
                </button>
              </div>
            </div>

            <div className="h-48 flex items-end gap-1.5 md:gap-2.5 mb-2">
              {chartData.map((day: any, idx: number) => {
                const max = Math.max(...chartData.map((d: any) => d.total), 1)
                const height = (day.total / max) * 100
                const showLabel = chartRange === '7d' || idx % 5 === 0 || idx === chartData.length - 1
                const parsedDate = new Date(`${day.date}T12:00:00`)

                return (
                  <div key={day.date} className="flex-1 flex flex-col items-center gap-2 group/bar min-w-0">
                    <div className="relative w-full h-40 flex items-end">
                      <div
                        className={`w-full transition-all duration-300 rounded-t-lg relative border-t border-white/20 ${day.total > 0 ? 'bg-white/70 group-hover/bar:bg-white' : 'bg-white/15 group-hover/bar:bg-white/30'}`}
                        style={{ height: `${Math.max(height, 4)}%` }}
                      >
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 bg-white text-brand-dark text-[9px] font-black px-2.5 py-1 rounded-md opacity-0 group-hover/bar:opacity-100 transition-opacity shadow-2xl pointer-events-none whitespace-nowrap z-20">
                          {parsedDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}: {formatBRL(day.total)} ({day.count})
                        </div>
                      </div>
                    </div>
                    <span className="text-[8px] font-black text-white/40 uppercase tracking-tighter h-3 truncate">
                      {showLabel
                        ? chartRange === '7d'
                          ? parsedDate.toLocaleDateString('pt-BR', { weekday: 'short' })
                          : parsedDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
                        : ''}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Saúde Financeira Real da Plataforma */}
        <div className="bg-surface border border-border-soft rounded-[3rem] p-8 md:p-9 flex flex-col justify-between shadow-sm relative overflow-hidden">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-2 h-2 bg-brand rounded-full" />
              <p className="text-[11px] font-black text-text-muted uppercase tracking-[0.2em]">Saúde Financeira</p>
            </div>
            <h3 className="text-3xl font-black text-text-primary tracking-tighter">
              {formatBRL(financialHealth.revenue30d)}
            </h3>
            <p className="text-[10px] font-bold text-text-muted uppercase tracking-widest mt-1">
              Taxas da plataforma (30 dias)
            </p>
            <p className="text-[11px] text-text-secondary mt-2">
              Últimos 7 dias: <strong>{formatBRL(financialHealth.revenue7d)}</strong>
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-border-soft space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Taxas Totais (Histórico)</span>
              <span className="font-black text-text-primary">{formatBRL(financialHealth.totalRevenueAllTime)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">A Repassar aos Casais</span>
              <span className="font-black text-emerald-700">{formatBRL(financialHealth.totalToTransfer)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted">Retido por Chargeback</span>
              <span className={`font-black ${financialHealth.totalRetainedChargebacks > 0 ? 'text-danger' : 'text-text-muted'}`}>
                {formatBRL(financialHealth.totalRetainedChargebacks)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── FAIXA DE MÉTRICAS GLOBAIS (5 COLUNAS ALINHADAS) ──────────────────── */}
      <div className="bg-surface rounded-[3rem] border border-border-soft p-8 md:p-10 mb-10 shadow-sm relative overflow-hidden">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-6 md:gap-4 md:divide-x divide-border-soft/50">
          <div className="text-center md:px-3">
            <p className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] mb-2">Total de Eventos</p>
            <p className="text-3xl font-black text-text-primary tracking-tighter">{events.length}</p>
          </div>

          <div className="text-center md:px-3">
            <p className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] mb-2">Total Convidados</p>
            <p className="text-3xl font-black text-brand tracking-tighter">
              {Object.values(guestCounts).reduce((acc, curr) => acc + curr.total, 0)}
            </p>
          </div>

          <div className="text-center md:px-3">
            <p className="text-[10px] font-black text-success-dark uppercase tracking-[0.2em] mb-2">Confirmados</p>
            <p className="text-3xl font-black text-success-dark tracking-tighter">
              {Object.values(guestCounts).reduce((acc, curr) => acc + curr.confirmed, 0)}
            </p>
          </div>

          <div className="text-center md:px-3">
            <p className="text-[10px] font-black text-brand uppercase tracking-[0.2em] mb-2">Taxa Média</p>
            <div className="flex items-center justify-center gap-1">
              <p className="text-3xl font-black text-brand tracking-tighter">
                {Object.values(guestCounts).reduce((acc, curr) => acc + curr.total, 0) > 0
                  ? Math.round(
                      (Object.values(guestCounts).reduce((acc, curr) => acc + curr.confirmed, 0) /
                        Object.values(guestCounts).reduce((acc, curr) => acc + curr.total, 0)) *
                        100
                    )
                  : 0}
              </p>
              <span className="text-lg font-bold text-brand-light/50">%</span>
            </div>
          </div>

          <div className="text-center md:px-3 col-span-2 md:col-span-1">
            <p className="text-[10px] font-black text-success-dark uppercase tracking-[0.2em] mb-2">💰 Total Presentes</p>
            <p className="text-2xl font-black text-success-dark tracking-tighter">
              {formatBRL(Object.values(giftTotals).reduce((a, b) => a + b, 0))}
            </p>
          </div>
        </div>
      </div>

      {/* ── LISTA DE EVENTOS COM FILTROS E STATUS ───────────────────────────── */}
      <div className="bg-surface rounded-[3rem] border border-border-soft overflow-hidden shadow-sm">
        <div className="p-6 md:p-10 border-b border-border-soft flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder="Buscar por casal ou código..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-6 py-4 bg-bg-light border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-4 focus:ring-brand/5 transition-all placeholder:text-text-muted text-text-primary"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'upcoming', label: 'Próximos' },
                { id: 'past', label: 'Realizados' },
                { id: 'risk', label: 'Alerta Financeiro' }
              ] as { id: EventFilterTab; label: string }[]
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEventFilter(tab.id)}
                className={`px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border ${
                  eventFilter === tab.id
                    ? tab.id === 'risk'
                      ? 'bg-danger text-white border-danger shadow-md'
                      : 'bg-brand text-white border-brand shadow-md'
                    : 'bg-bg-light text-text-muted border-border-soft hover:border-brand/30 hover:text-brand'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 md:p-10">
          {filteredEvents.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-text-muted font-serif italic text-lg">Nenhum evento encontrado para este filtro...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
              {filteredEvents.map(event => {
                const count = guestCounts[event.id] || { total: 0, confirmed: 0, pending: 0 }
                const rate = count.total > 0 ? Math.round((count.confirmed / count.total) * 100) : 0
                const badge = eventBadges[event.id]

                return (
                  <div key={event.id} className="bg-surface rounded-[2.5rem] p-7 border border-border-soft hover:border-brand/20 transition-all group hover:shadow-2xl hover:shadow-brand/[0.03] flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between items-start mb-6">
                        <div className="w-14 h-14 bg-brand-pale rounded-2xl flex items-center justify-center text-2xl shadow-inner group-hover:scale-110 transition-transform">
                          {event.eventSettings.eventType === 'casamento' ? '💒' : '👑'}
                        </div>
                        <div className="text-right">
                          <p className="text-[9px] font-black text-brand uppercase tracking-widest">{rate}% Confirmado</p>
                          <p className="text-[9px] font-bold text-text-muted uppercase mt-1">{count.total} convidados</p>
                        </div>
                      </div>

                      <h3 className="text-xl font-serif font-black text-text-primary mb-1.5 group-hover:text-brand transition-colors tracking-tight leading-tight">
                        {event.eventSettings.coupleNames}
                      </h3>
                      <p className="text-xs font-bold text-text-muted mb-4 uppercase tracking-widest italic">
                        {event.eventSettings.eventDate
                          ? new Date(`${String(event.eventSettings.eventDate).slice(0, 10)}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
                          : 'Data não definida'}
                      </p>

                      {/* Badges operacionais e financeiros */}
                      {badge && (
                        <div className="flex flex-wrap gap-1.5 mb-5">
                          <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${badge.giftListEnabled ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-bg-light text-text-muted border border-border-soft'}`}>
                            {badge.giftListEnabled ? 'Lista Ativa' : 'Lista Inativa'}
                          </span>
                          {badge.giftListEnabled && !badge.hasPix && (
                            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
                              Sem PIX
                            </span>
                          )}
                          {badge.availableNet < 0 && (
                            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-danger-light text-danger border border-danger/20">
                              Saldo {formatBRL(badge.availableNet)}
                            </span>
                          )}
                          {badge.chargebackCount > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-danger text-white">
                              {badge.chargebackCount} Chargeback
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      {giftTotals[event.id] > 0 && (
                        <div className="mb-5 px-4 py-3 bg-success-light border border-success/20 rounded-2xl flex items-center justify-between">
                          <span className="text-[9px] font-black text-success-dark uppercase tracking-widest">Presentes Recebidos</span>
                          <span className="text-sm font-black text-success-dark">
                            {formatBRL(giftTotals[event.id])}
                          </span>
                        </div>
                      )}

                      <button
                        onClick={() => router.push(`/admin/evento/${event.id}`)}
                        className="w-full py-4 bg-brand text-white rounded-2xl text-[10px] font-black uppercase tracking-[0.2em] shadow-lg shadow-brand/20 hover:bg-brand-dark hover:-translate-y-0.5 transition-all"
                      >
                        Gerenciar Evento
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </SharedLayout>
  )
}

export default function AdminDashboard() {
  return (
    <ProtectedRoute requireAdmin={true}>
      <AdminDashboardContent />
    </ProtectedRoute>
  )
}
