'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ShieldCheck, FileText, ExternalLink, Loader2, CheckCircle2 } from 'lucide-react';

export default function TermsReacceptModal() {
    const [visible, setVisible] = useState(false);
    const [currentVersion, setCurrentVersion] = useState('v2.0');
    const [accepted, setAccepted] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetch('/api/auth/terms', { cache: 'no-store' })
            .then((r) => r.json())
            .then((data) => {
                if (data?.needsReaccept) {
                    setCurrentVersion(data.currentVersion || 'v2.0');
                    setVisible(true);
                }
            })
            .catch(() => {});
    }, []);

    if (!visible) return null;

    const handleAccept = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!accepted) return;
        setSubmitting(true);
        setError(null);

        try {
            const res = await fetch('/api/auth/terms', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ accepted: true })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Erro ao registrar aceite.');
            setVisible(false);
        } catch (err: any) {
            setError(err.message || 'Não foi possível salvar seu aceite.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[350] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in">
            <div className="bg-surface border border-border-soft rounded-[2.5rem] w-full max-w-lg shadow-2xl p-7 md:p-9 space-y-5">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-brand-pale text-brand flex items-center justify-center shrink-0">
                        <ShieldCheck size={22} />
                    </div>
                    <div>
                        <span className="text-[10px] font-black uppercase tracking-widest text-brand">
                            Atualização Legal • {currentVersion}
                        </span>
                        <h3 className="text-xl font-serif text-text-primary leading-tight">
                            Atualizamos nossos Termos de Uso
                        </h3>
                    </div>
                </div>

                <p className="text-xs text-text-secondary leading-relaxed">
                    Para continuar utilizando seu painel e solicitar saques com total segurança jurídica, revise e aceite a nova versão dos Termos de Uso:
                </p>

                <div className="bg-bg-light border border-border-soft rounded-2xl p-4 space-y-2 text-xs text-text-secondary">
                    <p className="font-bold text-text-primary flex items-center gap-1.5">
                        <FileText size={14} className="text-brand" /> Principais atualizações ({currentVersion}):
                    </p>
                    <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
                        <li>
                            <strong>Prazos de liberação:</strong> D+1 para presentes pagos via Pix e até D+7 para cartão de crédito.
                        </li>
                        <li>
                            <strong>Contestações (Chargebacks):</strong> Em caso de estorno pelo portador do cartão após repasse já efetuado, o valor líquido é deduzido/compensado automaticamente no saldo do evento.
                        </li>
                        <li>
                            <strong>Defesa documental:</strong> Autorização de uso dos registros do RSVP e mural exclusivamente para defesa junto às adquirentes.
                        </li>
                    </ul>
                    <div className="pt-2">
                        <Link
                            href="/termos"
                            target="_blank"
                            className="inline-flex items-center gap-1.5 font-black text-[11px] text-brand hover:underline"
                        >
                            Ler Termos de Uso completos ({currentVersion}) <ExternalLink size={12} />
                        </Link>
                    </div>
                </div>

                <form onSubmit={handleAccept} className="space-y-4">
                    <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-bg-light border border-border-soft cursor-pointer text-xs text-text-primary">
                        <input
                            type="checkbox"
                            required
                            checked={accepted}
                            onChange={(e) => setAccepted(e.target.checked)}
                            className="mt-0.5 w-4 h-4 accent-brand rounded shrink-0"
                        />
                        <span className="leading-snug">
                            Li e aceito os <strong>Termos de Uso ({currentVersion})</strong> e a{' '}
                            <Link href="/privacidade" target="_blank" className="font-bold text-brand hover:underline">
                                Política de Privacidade (LGPD)
                            </Link>.
                        </span>
                    </label>

                    {error && (
                        <p className="text-xs font-bold text-danger bg-danger-light p-3 rounded-xl">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={!accepted || submitting}
                        className="w-full py-4 rounded-2xl bg-brand hover:bg-brand-dark text-white text-[11px] font-black uppercase tracking-widest shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 transition-all"
                    >
                        {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                        {submitting ? 'Registrando aceite...' : `Aceitar Termos ${currentVersion} e Continuar`}
                    </button>
                </form>
            </div>
        </div>
    );
}
