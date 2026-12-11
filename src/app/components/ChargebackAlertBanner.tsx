'use client';

import { useState, useEffect } from 'react';
import { ShieldAlert, ExternalLink, FileText, Users, Wallet, X, Image as ImageIcon, MessageSquare, Phone, Mail, Send, CheckCircle2, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface ChargebackItem {
    id: string;
    status: string;
    amount_gross: number;
    amount_net_retained: number;
    evidence_urls?: string[];
    notes?: string | null;
    couple_reply?: string | null;
    couple_reply_at?: string | null;
    created_at?: string;
    context?: {
        transaction?: {
            id: string;
            mp_payment_id?: string | null;
            guest_name?: string | null;
            guest_email?: string | null;
            amount_bruto?: number;
            amount_net?: number;
            created_at?: string | null;
            paid_at?: string | null;
            items?: Array<{ name: string; price: number; quantity: number }>;
            message?: string | null;
        };
        withdrawal?: {
            id: string;
            amount: number;
            status: string;
            completed_at?: string | null;
            requested_at?: string | null;
            pix_key?: string | null;
            beneficiary?: string | null;
            receipt_url?: string | null;
        } | null;
        matchedGuests?: Array<{
            id: string;
            name: string;
            email?: string | null;
            telefone?: string | null;
            grupo?: string | null;
            status?: string | null;
            companions_list?: Array<{ name: string; isConfirmed?: boolean }>;
            updated_at?: string | null;
            confirmed_at?: string | null;
            message?: string | null;
        }>;
    } | null;
}

interface Props {
    eventId: string;
    chargebacks?: ChargebackItem[];
}

export default function ChargebackAlertBanner({ eventId, chargebacks: externalChargebacks }: Props) {
    const [internalChargebacks, setInternalChargebacks] = useState<ChargebackItem[]>([]);
    const [selectedDossier, setSelectedDossier] = useState<ChargebackItem | null>(null);
    const [replyText, setReplyText] = useState('');
    const [sendingReply, setSendingReply] = useState(false);
    const [replyFeedback, setReplyFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
    const [localReplies, setLocalReplies] = useState<Record<string, { text: string; at: string }>>({});

    const handleOpenDossier = (cb: ChargebackItem) => {
        setSelectedDossier(cb);
        setReplyText(localReplies[cb.id]?.text ?? cb.couple_reply ?? '');
        setReplyFeedback(null);
    };

    const handleSendReply = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedDossier || !replyText.trim()) return;
        setSendingReply(true);
        setReplyFeedback(null);

        try {
            const res = await fetch(`/api/events/${eventId}/chargebacks/reply`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    chargebackId: selectedDossier.id,
                    message: replyText.trim()
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Erro ao enviar mensagem.');

            const savedAt = data.chargeback?.couple_reply_at || new Date().toISOString();
            setLocalReplies((prev) => ({
                ...prev,
                [selectedDossier.id]: { text: replyText.trim(), at: savedAt }
            }));
            setReplyFeedback({
                type: 'success',
                text: 'Mensagem enviada para a administração! Nossa equipe já recebeu por e-mail.'
            });
        } catch (err: any) {
            setReplyFeedback({
                type: 'error',
                text: err.message || 'Não foi possível enviar sua mensagem.'
            });
        } finally {
            setSendingReply(false);
        }
    };

    useEffect(() => {
        if (externalChargebacks !== undefined || !eventId) return;

        const load = () => {
            fetch(`/api/events/${eventId}/gifts?_t=${Date.now()}`, { cache: 'no-store' })
                .then((r) => r.json())
                .then((data) => {
                    if (Array.isArray(data?.chargebacks)) {
                        setInternalChargebacks(data.chargebacks);
                    }
                })
                .catch(() => {});
        };

        load();

        const channel = supabase
            .channel(`chargebacks-banner-${eventId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'chargebacks', filter: `event_id=eq.${eventId}` },
                () => load()
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [eventId, externalChargebacks]);

    const list = externalChargebacks !== undefined ? externalChargebacks : internalChargebacks;
    const activeChargebacks = (list || []).filter((cb) => {
        const st = String(cb.status || '').toUpperCase();
        return st === 'OPEN' || st === 'DISPUTING';
    });

    if (activeChargebacks.length === 0) return null;

    const formatMoney = (val: number) =>
        `R$ ${Number(val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const formatDate = (iso?: string | null) =>
        iso
            ? new Date(iso).toLocaleString('pt-BR', {
                  timeZone: 'America/Sao_Paulo',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
              })
            : '-';

    return (
        <>
            <div className="space-y-4 mb-6">
                {activeChargebacks.map((cb) => {
                    const tx = cb.context?.transaction;
                    const withdrawal = cb.context?.withdrawal;
                    const items = Array.isArray(tx?.items) ? tx.items : [];
                    const evidences = Array.isArray(cb.evidence_urls) ? cb.evidence_urls : [];
                    const retained = Number(cb.amount_net_retained || 0);

                    return (
                        <div
                            key={cb.id}
                            className="bg-rose-50 dark:bg-rose-950/30 border-2 border-rose-300 dark:border-rose-800 rounded-[2rem] p-6 md:p-7 shadow-lg animate-in fade-in"
                        >
                            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                                <div className="space-y-3 flex-1">
                                    <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-md">
                                            <ShieldAlert size={20} />
                                        </div>
                                        <div>
                                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black uppercase tracking-widest mb-1">
                                                Alerta Crítico • Contestação ({cb.status})
                                            </span>
                                            <h3 className="text-base md:text-lg font-black text-rose-950 dark:text-rose-100 leading-tight">
                                                Presente contestado no cartão: {tx?.guest_name || 'Convidado'} ({formatMoney(cb.amount_gross)})
                                            </h3>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-white/80 dark:bg-black/20 rounded-2xl p-4 border border-rose-200/80">
                                        <div>
                                            <p className="text-[10px] font-black uppercase text-rose-700/70">Pagador / E-mail</p>
                                            <p className="font-bold text-text-primary">{tx?.guest_name || '-'}</p>
                                            <p className="text-[11px] text-text-muted truncate">{tx?.guest_email || '-'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase text-rose-700/70">Data da Compra</p>
                                            <p className="font-bold text-text-primary">{formatDate(tx?.paid_at || tx?.created_at)}</p>
                                            <p className="text-[10px] font-mono text-text-muted truncate">NSU: {tx?.mp_payment_id || tx?.id || '-'}</p>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-black uppercase text-rose-700/70">Valor Contestado</p>
                                            <p className="font-black text-rose-700 text-sm">{formatMoney(cb.amount_gross)} bruto</p>
                                            {retained > 0 && (
                                                <p className="text-[11px] font-bold text-rose-700">Retenção líquida: {formatMoney(retained)}</p>
                                            )}
                                        </div>
                                    </div>

                                    {items.length > 0 && (
                                        <div className="text-xs text-rose-950 dark:text-rose-100">
                                            <span className="font-black text-[10px] uppercase tracking-wider text-rose-800 mr-2">Itens selecionados:</span>
                                            {items.map((it, idx) => (
                                                <span key={idx} className="inline-block bg-white/90 border border-rose-200 rounded-lg px-2 py-0.5 text-[11px] font-semibold mr-1.5 mb-1">
                                                    {it.quantity || 1}x {it.name}
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {retained > 0 ? (
                                        <div className="p-3.5 rounded-xl bg-rose-100/90 dark:bg-rose-900/40 border border-rose-300 text-xs text-rose-950 dark:text-rose-100 leading-relaxed">
                                            <strong>Compensação Automática de Saldo:</strong> Como este valor já foi transferido para sua conta via PIX, o montante líquido de{' '}
                                            <strong className="underline">{formatMoney(retained)}</strong> ficará retido e será compensado automaticamente no seu próximo saque caso o convidado não retire a contestação junto ao banco.
                                        </div>
                                    ) : (
                                        <div className="p-3.5 rounded-xl bg-rose-100/90 dark:bg-rose-900/40 border border-rose-300 text-xs text-rose-950 dark:text-rose-100 leading-relaxed">
                                            <strong>Aviso de Disputa:</strong> O valor desta compra foi bloqueado pela operadora enquanto a contestação estiver em análise.
                                        </div>
                                    )}

                                    {(evidences.length > 0 || withdrawal?.receipt_url) && (
                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            {evidences.map((url, idx) => (
                                                <a
                                                    key={idx}
                                                    href={url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-[11px] font-bold text-rose-800 hover:bg-rose-100 transition-colors"
                                                >
                                                    <ImageIcon size={13} /> Print da Contestação #{idx + 1} <ExternalLink size={11} />
                                                </a>
                                            ))}
                                            {withdrawal?.receipt_url && (
                                                <a
                                                    href={withdrawal.receipt_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition-colors"
                                                >
                                                    <Wallet size={13} /> Comprovante PIX Repassado <ExternalLink size={11} />
                                                </a>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="flex flex-col gap-2 shrink-0 lg:w-56">
                                    <button
                                        type="button"
                                        onClick={() => handleOpenDossier(cb)}
                                        className="w-full py-3.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase tracking-widest shadow-md transition-all flex items-center justify-center gap-2"
                                    >
                                        <FileText size={15} /> Ver Dossiê / Responder
                                    </button>
                                    {(localReplies[cb.id]?.text || cb.couple_reply) && (
                                        <p className="text-[10px] text-emerald-700 font-bold text-center">
                                            ✓ Retorno enviado à administração
                                        </p>
                                    )}
                                    <p className="text-[10px] text-rose-800/80 text-center leading-snug">
                                        Consulte os dados do RSVP, converse com o convidado e envie seu retorno para nossa equipe.
                                    </p>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Modal de Dossiê Completo de Evidências para o Casal */}
            {selectedDossier && (
                <div className="fixed inset-0 z-[260] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
                    <div className="bg-surface border border-border-soft rounded-[2rem] w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto p-6 md:p-8 space-y-5">
                        <div className="flex items-start justify-between gap-4 border-b border-border-soft pb-4">
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-rose-600">Dossiê de Evidências</p>
                                <h3 className="text-xl font-serif text-text-primary">
                                    Dados do Convidado e Pagamento Contestado
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedDossier(null)}
                                className="p-2 rounded-xl text-text-muted hover:bg-bg-light"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Convidados vinculados no RSVP */}
                        <div className="space-y-3">
                            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted flex items-center gap-1.5">
                                <Users size={13} /> Registro na Lista de Convidados (RSVP)
                            </p>
                            {selectedDossier.context?.matchedGuests && selectedDossier.context.matchedGuests.length > 0 ? (
                                selectedDossier.context.matchedGuests.map((g) => (
                                    <div key={g.id} className="bg-bg-light border border-border-soft rounded-2xl p-4 space-y-2 text-xs">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="text-sm font-black text-text-primary">
                                                {g.name} {g.grupo ? <span className="text-brand font-bold">({g.grupo})</span> : null}
                                            </span>
                                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase">
                                                RSVP: {g.status || '-'}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-4 text-[11px] text-text-secondary">
                                            {g.email && (
                                                <span className="flex items-center gap-1"><Mail size={12} /> {g.email}</span>
                                            )}
                                            {g.telefone && (
                                                <span className="flex items-center gap-1"><Phone size={12} /> {g.telefone}</span>
                                            )}
                                        </div>
                                        {g.companions_list && g.companions_list.length > 0 && (
                                            <p className="text-[11px] text-text-secondary">
                                                <strong>Acompanhantes:</strong> {g.companions_list.map((c) => c.name).join(', ')}
                                            </p>
                                        )}
                                        <p className="text-[10px] text-text-muted">
                                            Confirmação/Atualização: {formatDate(g.updated_at || g.confirmed_at)}
                                        </p>
                                        {g.message && (
                                            <div className="mt-2 p-3 bg-white border-l-2 border-brand rounded-r-xl text-xs italic text-text-primary flex items-start gap-2">
                                                <MessageSquare size={14} className="text-brand shrink-0 mt-0.5" />
                                                <span>"{g.message}"</span>
                                            </div>
                                        )}
                                    </div>
                                ))
                            ) : (
                                <p className="text-xs text-text-muted italic bg-bg-light p-4 rounded-xl">
                                    Não encontramos correspondência automática pelo e-mail/nome na lista de convidados. Utilize os dados do checkout abaixo para contato.
                                </p>
                            )}
                        </div>

                        {/* Prints anexados */}
                        {selectedDossier.evidence_urls && selectedDossier.evidence_urls.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                                    Prints da Contestação Anexados
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {selectedDossier.evidence_urls.map((url, idx) => (
                                        <a
                                            key={idx}
                                            href={url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="block border border-border-soft rounded-xl overflow-hidden hover:border-brand transition-all bg-bg-light p-2"
                                        >
                                            <img src={url} alt={`Print ${idx + 1}`} className="w-full h-40 object-contain rounded-lg" />
                                            <p className="text-[10px] font-bold text-brand text-center mt-1.5 flex items-center justify-center gap-1">
                                                Abrir em tela cheia <ExternalLink size={10} />
                                            </p>
                                        </a>
                                    ))}
                                </div>
                            </div>
                        )}

                        {selectedDossier.notes && (
                            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                                <p className="font-black text-[10px] uppercase tracking-wider mb-1">Observações da Administração</p>
                                <p>{selectedDossier.notes}</p>
                            </div>
                        )}

                        {/* Campo para o Casal enviar retorno/mensagem ao Admin */}
                        <form onSubmit={handleSendReply} className="space-y-3 pt-3 border-t border-border-soft">
                            <div>
                                <label className="text-[10px] font-black uppercase tracking-widest text-text-muted block mb-1">
                                    Enviar Mensagem / Retorno para a Administração
                                </label>
                                <p className="text-[11px] text-text-muted mb-2">
                                    Já conversou com o convidado ou tem alguma informação sobre esta contestação? Envie aqui diretamente para nossa equipe.
                                </p>
                                {(localReplies[selectedDossier.id] || selectedDossier.couple_reply) && (
                                    <div className="mb-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                                        <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 mb-0.5">
                                            Último retorno enviado ({formatDate(localReplies[selectedDossier.id]?.at || selectedDossier.couple_reply_at)}):
                                        </p>
                                        <p className="whitespace-pre-wrap">{localReplies[selectedDossier.id]?.text || selectedDossier.couple_reply}</p>
                                    </div>
                                )}
                                <textarea
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    placeholder="Ex.: Conversamos com a tia Luzia, ela reconheceu a compra e já ligou no banco para cancelar a contestação..."
                                    className="w-full h-24 px-4 py-3 bg-bg-light border border-border-soft rounded-xl text-xs text-text-primary outline-none focus:border-brand resize-none"
                                    maxLength={2000}
                                />
                            </div>

                            {replyFeedback && (
                                <div className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${replyFeedback.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>
                                    {replyFeedback.type === 'success' && <CheckCircle2 size={15} />}
                                    <span>{replyFeedback.text}</span>
                                </div>
                            )}

                            <div className="flex items-center justify-between gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setSelectedDossier(null)}
                                    className="px-5 py-3 rounded-xl border border-border-soft text-[10px] font-black uppercase tracking-widest text-text-muted hover:bg-bg-light"
                                >
                                    Fechar
                                </button>
                                <button
                                    type="submit"
                                    disabled={sendingReply || !replyText.trim()}
                                    className="px-6 py-3 rounded-xl bg-brand text-white text-[10px] font-black uppercase tracking-widest hover:bg-brand-dark disabled:opacity-50 flex items-center gap-2"
                                >
                                    {sendingReply ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                                    {sendingReply ? 'Enviando...' : 'Enviar para Administração'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
