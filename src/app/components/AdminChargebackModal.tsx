'use client';

import { useState, useEffect } from 'react';
import { X, Upload, AlertTriangle, CheckCircle2, FileText, Users, Wallet, ShieldAlert, Loader2, ExternalLink, Trash2 } from 'lucide-react';
import type { ChargebackContextData } from '@/lib/chargeback-helpers';

interface Props {
    isOpen: boolean;
    transactionId: string | null;
    eventId: string;
    onClose: () => void;
    onSuccess: () => void;
}

interface UploadedEvidence {
    storageRef: string;
    previewUrl: string;
    fileName: string;
}

export default function AdminChargebackModal({ isOpen, transactionId, eventId, onClose, onSuccess }: Props) {
    const [loadingContext, setLoadingContext] = useState(false);
    const [context, setContext] = useState<ChargebackContextData | null>(null);
    const [contextError, setContextError] = useState<string | null>(null);
    const [evidences, setEvidences] = useState<UploadedEvidence[]>([]);
    const [uploading, setUploading] = useState(false);
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);

    useEffect(() => {
        if (!isOpen || !transactionId) return;
        setContext(null);
        setContextError(null);
        setEvidences([]);
        setNotes('');
        setSubmitError(null);
        setLoadingContext(true);

        fetch(`/api/admin/chargebacks/context?transactionId=${encodeURIComponent(transactionId)}`)
            .then(async (res) => {
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Erro ao carregar evidências.');
                setContext(data);
            })
            .catch((err) => setContextError(err.message || 'Erro ao carregar contexto da transação.'))
            .finally(() => setLoadingContext(false));
    }, [isOpen, transactionId]);

    if (!isOpen || !transactionId) return null;

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;
        setUploading(true);
        setSubmitError(null);

        try {
            const uploaded: UploadedEvidence[] = [];
            for (const file of files) {
                const formData = new FormData();
                formData.append('file', file);
                formData.append('eventId', eventId);

                const res = await fetch('/api/admin/chargebacks/upload', {
                    method: 'POST',
                    body: formData
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || `Erro ao enviar ${file.name}`);

                uploaded.push({
                    storageRef: data.storageRef,
                    previewUrl: data.previewUrl,
                    fileName: file.name
                });
            }
            setEvidences((prev) => [...prev, ...uploaded]);
        } catch (err: any) {
            setSubmitError(err.message || 'Erro ao enviar arquivo.');
        } finally {
            setUploading(false);
            e.target.value = '';
        }
    };

    const handleRemoveEvidence = (index: number) => {
        setEvidences((prev) => prev.filter((_, i) => i !== index));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        setSubmitError(null);

        try {
            const res = await fetch('/api/admin/chargebacks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    transactionId,
                    evidenceUrls: evidences.map((ev) => ev.storageRef),
                    notes,
                    notifyCouple: true
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Erro ao registrar chargeback.');

            onSuccess();
            onClose();
        } catch (err: any) {
            setSubmitError(err.message || 'Erro ao confirmar registro.');
        } finally {
            setSubmitting(false);
        }
    };

    const formatMoney = (val: number) =>
        `R$ ${Number(val || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const formatDate = (iso: string | null) =>
        iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '-';

    return (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
            <div className="bg-surface border border-border-soft rounded-[2rem] w-full max-w-3xl shadow-2xl max-h-[92vh] overflow-y-auto p-6 md:p-8 space-y-6">
                <div className="flex items-start justify-between gap-4 border-b border-border-soft pb-4">
                    <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-danger-light text-danger flex items-center justify-center shrink-0">
                            <ShieldAlert size={22} />
                        </div>
                        <div>
                            <h3 className="text-lg font-black text-text-primary tracking-tight">
                                Registrar Chargeback / Contestação
                            </h3>
                            <p className="text-xs text-text-muted">
                                Registra disputa, calcula retenção automática e notifica o casal com as provas cruzadas.
                            </p>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-2 rounded-xl text-text-muted hover:bg-bg-light transition-colors">
                        <X size={18} />
                    </button>
                </div>

                {loadingContext ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-3 text-text-muted">
                        <Loader2 size={28} className="animate-spin text-brand" />
                        <p className="text-xs font-bold uppercase tracking-widest">Cruzando dados no Supabase...</p>
                    </div>
                ) : contextError ? (
                    <div className="p-4 rounded-2xl bg-danger-light text-danger text-xs font-bold">
                        {contextError}
                    </div>
                ) : context ? (
                    <form onSubmit={handleSubmit} className="space-y-6">
                        {/* 1. Dados da Transação */}
                        <div className="bg-bg-light border border-border-soft rounded-2xl p-4 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-black uppercase tracking-widest text-text-muted flex items-center gap-1.5">
                                    <FileText size={13} /> Dados da Transação
                                </span>
                                <span className="text-[10px] font-mono bg-white px-2.5 py-1 rounded-lg border border-border-soft text-text-muted">
                                    NSU: {context.transaction.mp_payment_id || context.transaction.id}
                                </span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                <div>
                                    <p className="text-[10px] text-text-muted font-bold">Pagador</p>
                                    <p className="font-bold text-text-primary truncate">{context.transaction.guest_name || '-'}</p>
                                    <p className="text-[10px] text-text-muted truncate">{context.transaction.guest_email || '-'}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] text-text-muted font-bold">Data / Hora</p>
                                    <p className="font-bold text-text-primary">{formatDate(context.transaction.paid_at || context.transaction.created_at)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] text-text-muted font-bold">Valor Bruto</p>
                                    <p className="font-black text-danger">{formatMoney(context.transaction.amount_bruto)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] text-text-muted font-bold">Valor Líquido</p>
                                    <p className="font-black text-text-primary">{formatMoney(context.transaction.amount_net)}</p>
                                </div>
                            </div>
                            {context.transaction.items.length > 0 && (
                                <div className="pt-2 border-t border-border-soft">
                                    <p className="text-[10px] font-black uppercase tracking-wider text-text-muted mb-1">Itens Selecionados:</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {context.transaction.items.map((item, idx) => (
                                            <span key={idx} className="text-[11px] bg-white border border-border-soft px-2.5 py-1 rounded-lg font-medium text-text-primary">
                                                {item.quantity || 1}x {item.name} ({formatMoney(item.price)})
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* 2. Cruzamento com Convidados (RSVP & Mural) */}
                        <div className="bg-bg-light border border-border-soft rounded-2xl p-4 space-y-3">
                            <p className="text-[10px] font-black uppercase tracking-widest text-text-muted flex items-center gap-1.5">
                                <Users size={13} /> Vínculo na Lista de Convidados / Mural ({context.matchedGuests.length})
                            </p>
                            {context.matchedGuests.length > 0 ? (
                                <div className="space-y-2">
                                    {context.matchedGuests.map((g) => (
                                        <div key={g.id} className="bg-white border border-border-soft rounded-xl p-3 text-xs space-y-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="font-black text-text-primary">
                                                    {g.name} {g.grupo ? <span className="text-brand font-bold">({g.grupo})</span> : null}
                                                </span>
                                                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    RSVP: {g.status || '-'}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-text-muted">
                                                E-mail: <strong>{g.email || '-'}</strong> • Tel: <strong>{g.telefone || '-'}</strong>
                                            </p>
                                            {g.companions_list.length > 0 && (
                                                <p className="text-[11px] text-text-muted">
                                                    Acompanhantes: <strong>{g.companions_list.map((c) => c.name).join(', ')}</strong>
                                                </p>
                                            )}
                                            {g.message && (
                                                <p className="text-[11px] italic text-text-primary bg-bg-light p-2 rounded-lg border-l-2 border-brand mt-1">
                                                    "{g.message}"
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs text-text-muted italic">
                                    Nenhum convidado correspondente encontrado automaticamente pelo e-mail/nome na tabela guests.
                                </p>
                            )}
                        </div>

                        {/* 3. Status do Repasse (Withdrawals) */}
                        <div className={`rounded-2xl p-4 border ${context.estimatedRetainedNet > 0 ? 'bg-danger-light/60 border-danger/30' : 'bg-bg-light border-border-soft'}`}>
                            <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1 text-xs">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-text-muted flex items-center gap-1.5">
                                        <Wallet size={13} /> Status do Repasse aos Noivos
                                    </p>
                                    {context.withdrawal ? (
                                        <>
                                            <p className="font-bold text-text-primary">
                                                Saque #{context.withdrawal.id.slice(0, 8)} • Status: <span className="uppercase">{context.withdrawal.status}</span>
                                            </p>
                                            <p className="text-[11px] text-text-muted">
                                                Pago em {formatDate(context.withdrawal.completed_at || context.withdrawal.requested_at)} para {context.withdrawal.beneficiary || '-'} (PIX: {context.withdrawal.pix_key || '-'})
                                            </p>
                                            {context.withdrawal.receipt_url && (
                                                <a
                                                    href={context.withdrawal.receipt_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="inline-flex items-center gap-1 text-[11px] font-black text-brand hover:underline mt-1"
                                                >
                                                    Ver Comprovante PIX do Repasse <ExternalLink size={12} />
                                                </a>
                                            )}
                                        </>
                                    ) : (
                                        <p className="text-xs text-text-muted">
                                            Esta transação ainda não foi incluída em nenhum saque PIX.
                                        </p>
                                    )}
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-[10px] font-black uppercase tracking-wider text-text-muted">Retenção Automática</p>
                                    <p className={`text-base font-black ${context.estimatedRetainedNet > 0 ? 'text-danger' : 'text-text-primary'}`}>
                                        {formatMoney(context.estimatedRetainedNet)}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* 4. Upload de Prints da Contestação */}
                        <div className="space-y-2">
                            <label className="text-[10px] font-black uppercase tracking-widest text-text-muted block">
                                Prints da Contestação (InfinitePay / Adquirente)
                            </label>
                            <div className="flex flex-wrap items-center gap-3">
                                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-dashed border-brand/40 bg-brand-pale/40 hover:bg-brand-pale text-brand text-xs font-black transition-all">
                                    {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                                    {uploading ? 'Enviando...' : 'Anexar Prints (JPG, PNG, PDF)'}
                                    <input
                                        type="file"
                                        multiple
                                        accept="image/*,.pdf"
                                        onChange={handleFileUpload}
                                        disabled={uploading}
                                        className="hidden"
                                    />
                                </label>
                                <span className="text-[11px] text-text-muted">
                                    {evidences.length} arquivo(s) anexado(s)
                                </span>
                            </div>

                            {evidences.length > 0 && (
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                                    {evidences.map((ev, idx) => (
                                        <div key={idx} className="relative group bg-bg-light border border-border-soft rounded-xl p-2 flex items-center gap-2">
                                            {ev.previewUrl && !ev.fileName.toLowerCase().endsWith('.pdf') ? (
                                                <img src={ev.previewUrl} alt={ev.fileName} className="w-10 h-10 object-cover rounded-lg shrink-0" />
                                            ) : (
                                                <FileText size={20} className="text-brand shrink-0" />
                                            )}
                                            <span className="text-[11px] font-bold text-text-primary truncate flex-1">{ev.fileName}</span>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveEvidence(idx)}
                                                className="p-1 text-danger hover:bg-danger-light rounded-lg"
                                                title="Remover"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* 5. Observações Administrativas */}
                        <div className="space-y-2">
                            <label className="text-[10px] font-black uppercase tracking-widest text-text-muted block">
                                Observações / Detalhes da Disputa
                            </label>
                            <textarea
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Ex.: Contestação aberta na InfinitePay em 11/12/2026 — Portadora Maria Bordignom (AUT 081798). Prazo de defesa até..."
                                className="w-full h-24 px-4 py-3 bg-bg-light border border-border-soft rounded-xl text-xs text-text-primary outline-none focus:border-brand resize-none"
                            />
                        </div>

                        {submitError && (
                            <div className="p-3 rounded-xl bg-danger-light text-danger text-xs font-bold flex items-center gap-2">
                                <AlertTriangle size={15} /> {submitError}
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-border-soft">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={submitting}
                                className="px-5 py-3 rounded-xl border border-border-soft text-[10px] font-black uppercase tracking-widest text-text-muted hover:bg-bg-light"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={submitting || uploading}
                                className="px-6 py-3 rounded-xl bg-danger text-white text-[10px] font-black uppercase tracking-widest shadow-lg hover:opacity-95 disabled:opacity-50 flex items-center gap-2"
                            >
                                {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                                {submitting ? 'Registrando e Notificando...' : 'Confirmar Chargeback e Notificar Casal'}
                            </button>
                        </div>
                    </form>
                ) : null}
            </div>
        </div>
    );
}
