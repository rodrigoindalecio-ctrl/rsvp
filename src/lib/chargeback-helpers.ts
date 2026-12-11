import { supabaseAdmin } from '@/lib/supabase-admin';
import { sendEmail } from '@/lib/email';

export type ChargebackStatus = 'OPEN' | 'DISPUTING' | 'RECOVERED' | 'DEDUCTED';

export const ACTIVE_RETENTION_STATUSES: ChargebackStatus[] = ['OPEN', 'DISPUTING', 'DEDUCTED'];
export const COUPLE_ALERT_STATUSES: ChargebackStatus[] = ['OPEN', 'DISPUTING'];

export interface MatchedGuestEvidence {
    id: string;
    name: string;
    email: string | null;
    telefone: string | null;
    grupo: string | null;
    status: string | null;
    companions_list: Array<{ name: string; category?: string; isConfirmed?: boolean }>;
    updated_at: string | null;
    confirmed_at: string | null;
    message: string | null;
}

export interface ChargebackContextData {
    transaction: {
        id: string;
        event_id: string;
        mp_payment_id: string | null;
        guest_name: string | null;
        guest_email: string | null;
        amount_bruto: number;
        amount_net: number;
        amount_fee: number;
        payment_method: string | null;
        status: string;
        created_at: string | null;
        paid_at: string | null;
        release_date: string | null;
        withdrawal_id: string | null;
        items: Array<{ id?: string; name: string; price: number; quantity: number }>;
        message: string | null;
    };
    event: {
        id: string;
        slug: string;
        coupleNames: string;
        created_by: string | null;
        eventDate: string | null;
        eventLocation: string | null;
    };
    withdrawal: {
        id: string;
        amount: number;
        status: string;
        requested_at: string | null;
        completed_at: string | null;
        pix_key: string | null;
        pix_type: string | null;
        beneficiary: string | null;
        receipt_url: string | null;
    } | null;
    matchedGuests: MatchedGuestEvidence[];
    estimatedRetainedNet: number;
}

export function formatBRL(value: number): string {
    return Number(value || 0).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

export function formatDateTimeBRT(isoString: string | null | undefined): string {
    if (!isoString) return '-';
    try {
        return new Date(isoString).toLocaleString('pt-BR', {
            timeZone: 'America/Sao_Paulo',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return isoString;
    }
}

/**
 * Resolve caminhos privados (`storage:chargebacks/...`) em URLs assinadas temporárias,
 * mantendo URLs HTTP(S) já públicas intactas.
 */
export async function resolveEvidenceUrls(urls: string[] | null | undefined, expiresInSeconds = 60 * 60 * 24 * 7): Promise<string[]> {
    if (!Array.isArray(urls) || urls.length === 0) return [];

    return Promise.all(
        urls.map(async (raw) => {
            if (!raw) return '';
            if (raw.startsWith('http://') || raw.startsWith('https://')) {
                return raw;
            }
            const cleanPath = raw.replace(/^storage:chargebacks\//, '').replace(/^chargebacks\//, '');
            const { data, error } = await supabaseAdmin.storage
                .from('chargebacks')
                .createSignedUrl(cleanPath, expiresInSeconds);
            if (error || !data?.signedUrl) {
                return raw;
            }
            return data.signedUrl;
        })
    ).then((list) => list.filter(Boolean));
}

/**
 * Cruza uma transação com os dados do evento, saque (withdrawals) e convidados (guests/RSVP).
 */
export async function crossReferenceTransactionEvidence(transactionId: string): Promise<ChargebackContextData | null> {
    const { data: tx, error: txError } = await supabaseAdmin
        .from('gift_transactions')
        .select('*')
        .eq('id', transactionId)
        .single();

    if (txError || !tx) return null;

    const [{ data: event }, { data: withdrawal }, { data: allGuests }] = await Promise.all([
        supabaseAdmin
            .from('events')
            .select('id, slug, created_by, event_settings')
            .eq('id', tx.event_id)
            .single(),
        tx.withdrawal_id
            ? supabaseAdmin
                .from('withdrawals')
                .select('*')
                .eq('id', tx.withdrawal_id)
                .maybeSingle()
            : Promise.resolve({ data: null }),
        supabaseAdmin
            .from('guests')
            .select('id, name, email, telefone, grupo, status, companions_list, updated_at, confirmed_at, message')
            .eq('event_id', tx.event_id)
    ]);

    const settings = typeof event?.event_settings === 'string'
        ? JSON.parse(event.event_settings)
        : (event?.event_settings || {});

    const guestEmail = (tx.guest_email || '').trim().toLowerCase();
    const nameTokens = (tx.guest_name || '')
        .toLowerCase()
        .split(/\s+/)
        .filter((t: string) => t.length >= 4 && !['para', 'com', 'dos', 'das', 'maria', 'jose', 'joao'].includes(t));

    const matchedGuests: MatchedGuestEvidence[] = (allGuests || [])
        .filter((g: any) => {
            if (guestEmail && g.email && g.email.trim().toLowerCase() === guestEmail) {
                return true;
            }
            const hay = `${g.name || ''} ${JSON.stringify(g.companions_list || [])}`.toLowerCase();
            return nameTokens.some((tok: string) => hay.includes(tok));
        })
        .map((g: any) => ({
            id: g.id,
            name: g.name,
            email: g.email || null,
            telefone: g.telefone || null,
            grupo: g.grupo || null,
            status: g.status || null,
            companions_list: Array.isArray(g.companions_list) ? g.companions_list : [],
            updated_at: g.updated_at || null,
            confirmed_at: g.confirmed_at || null,
            message: g.message || null
        }));

    const isWithdrawalCompleted = String(withdrawal?.status || '').toUpperCase() === 'COMPLETED';
    const amountNet = Number(tx.amount_net || 0);

    return {
        transaction: {
            id: tx.id,
            event_id: tx.event_id,
            mp_payment_id: tx.mp_payment_id || null,
            guest_name: tx.guest_name || null,
            guest_email: tx.guest_email || null,
            amount_bruto: Number(tx.amount_bruto || tx.amount_gross || 0),
            amount_net: amountNet,
            amount_fee: Number(tx.amount_fee || 0),
            payment_method: tx.payment_method || null,
            status: tx.status,
            created_at: tx.created_at || null,
            paid_at: tx.paid_at || null,
            release_date: tx.release_date || null,
            withdrawal_id: tx.withdrawal_id || null,
            items: Array.isArray(tx.items) ? tx.items : [],
            message: tx.message || null
        },
        event: {
            id: event?.id || tx.event_id,
            slug: event?.slug || settings?.slug || '',
            coupleNames: settings?.coupleNames || 'Casal',
            created_by: event?.created_by || null,
            eventDate: settings?.eventDate || null,
            eventLocation: settings?.eventLocation || null
        },
        withdrawal: withdrawal
            ? {
                id: withdrawal.id,
                amount: Number(withdrawal.amount || 0),
                status: String(withdrawal.status || 'PENDING').toUpperCase(),
                requested_at: withdrawal.requested_at || null,
                completed_at: withdrawal.completed_at || null,
                pix_key: withdrawal.pix_key || null,
                pix_type: withdrawal.pix_type || null,
                beneficiary: withdrawal.beneficiary || null,
                receipt_url: withdrawal.receipt_url || null
            }
            : null,
        matchedGuests,
        estimatedRetainedNet: isWithdrawalCompleted ? amountNet : 0
    };
}

/**
 * Calcula saldo total, pendente, retido por chargeback e disponível para saque sem dupla subtração.
 */
export function computeFinancialStats(params: {
    transactions: Array<{ id: string; status: string; amount_net: number; release_date?: string | null; withdrawal_id?: string | null }>;
    withdrawals: Array<{ id: string; amount: number; status?: string | null }>;
    chargebacks: Array<{ transaction_id: string; status: string; amount_net_retained: number }>;
    now?: Date;
}) {
    const now = params.now || new Date();
    const chargebackByTxId = new Map(
        (params.chargebacks || []).map((cb) => [cb.transaction_id, cb])
    );

    let totalNet = 0;
    let pendingNet = 0;
    let releasedBaseNet = 0;

    for (const t of params.transactions || []) {
        const net = Number(t.amount_net || 0);
        const st = String(t.status || '').toUpperCase();

        if (st === 'APPROVED') {
            totalNet += net;
            if (t.release_date && new Date(t.release_date) > now) {
                pendingNet += net;
            } else {
                releasedBaseNet += net;
            }
        } else if (st === 'CHARGEBACK') {
            // Se o valor original já havia sido sacado (possui retenção registrada),
            // mantemos na base liberada para cancelar o débito em totalWithdrawn e
            // aplicamos a subtração explícita via retainedNet abaixo (evita subtrair 2x).
            const cb = chargebackByTxId.get(t.id);
            if (cb && Number(cb.amount_net_retained || 0) > 0) {
                releasedBaseNet += net;
            }
        }
    }

    const totalWithdrawn = (params.withdrawals || [])
        .filter((w) => {
            const st = String(w.status || 'PENDING').toUpperCase();
            return st === 'COMPLETED' || st === 'PENDING';
        })
        .reduce((acc, w) => acc + Number(w.amount || 0), 0);

    const retainedNet = (params.chargebacks || [])
        .filter((cb) => ACTIVE_RETENTION_STATUSES.includes(String(cb.status || '').toUpperCase() as ChargebackStatus))
        .reduce((acc, cb) => acc + Number(cb.amount_net_retained || 0), 0);

    const availableNet = Math.max(0, Math.round((releasedBaseNet - totalWithdrawn - retainedNet) * 100) / 100);

    return {
        totalNet: Math.round(totalNet * 100) / 100,
        pendingNet: Math.round(pendingNet * 100) / 100,
        retainedNet: Math.round(retainedNet * 100) / 100,
        availableNet
    };
}

/**
 * Envia o e-mail formal de notificação de contestação (chargeback) para o e-mail do evento.
 */
export async function sendChargebackNotificationEmail(chargebackId: string) {
    const { data: cb, error: cbError } = await supabaseAdmin
        .from('chargebacks')
        .select('*')
        .eq('id', chargebackId)
        .single();

    if (cbError || !cb) {
        throw new Error('Registro de chargeback não encontrado.');
    }

    const context = await crossReferenceTransactionEvidence(cb.transaction_id);
    if (!context) {
        throw new Error('Transação vinculada ao chargeback não encontrada.');
    }

    const recipientEmail = context.event.created_by;
    if (!recipientEmail) {
        throw new Error('Evento não possui e-mail de cadastro (created_by) para envio.');
    }

    const signedEvidenceUrls = await resolveEvidenceUrls(cb.evidence_urls, 60 * 60 * 24 * 30);
    const { transaction: tx, event, withdrawal, matchedGuests } = context;
    const retainedAmount = Number(cb.amount_net_retained || 0);

    const itemsHtml = tx.items.length > 0
        ? tx.items.map((item) => `
            <li style="margin-bottom: 4px;">
                ${item.quantity || 1}x <strong>${item.name}</strong> — R$ ${formatBRL(Number(item.price || 0) * Number(item.quantity || 1))}
            </li>
        `).join('')
        : '<li>Presente em dinheiro na lista do casal</li>';

    const guestsHtml = matchedGuests.length > 0
        ? matchedGuests.map((g) => {
            const companions = g.companions_list.length > 0
                ? g.companions_list.map((c) => c.name).join(', ')
                : 'Sem acompanhantes listados';
            return `
                <div style="background: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 10px; padding: 14px; margin-bottom: 10px;">
                    <p style="margin: 0 0 6px; font-weight: bold; color: #111827;">${g.name} ${g.grupo ? `<span style="font-size: 12px; color: #6B7280;">(${g.grupo})</span>` : ''}</p>
                    <p style="margin: 0 0 4px; font-size: 13px; color: #374151;"><strong>E-mail:</strong> ${g.email || '-'} | <strong>Telefone:</strong> ${g.telefone || '-'}</p>
                    <p style="margin: 0 0 4px; font-size: 13px; color: #374151;"><strong>Status RSVP:</strong> ${g.status || '-'} | <strong>Confirmado/Atualizado em:</strong> ${formatDateTimeBRT(g.updated_at || g.confirmed_at)}</p>
                    <p style="margin: 0 0 4px; font-size: 13px; color: #374151;"><strong>Acompanhantes:</strong> ${companions}</p>
                    ${g.message ? `<p style="margin: 8px 0 0; padding: 10px; background: #FFFFFF; border-left: 3px solid #991B1B; font-style: italic; font-size: 13px; color: #1F2937;">"${g.message}"</p>` : ''}
                </div>
            `;
        }).join('')
        : '<p style="font-size: 13px; color: #6B7280;">Nenhum convidado com correspondência direta automática na lista RSVP. Utilize os dados do pagador acima para identificação.</p>';

    const evidenceHtml = signedEvidenceUrls.length > 0
        ? `
            <div style="margin-top: 12px;">
                ${signedEvidenceUrls.map((url, idx) => `
                    <div style="margin-bottom: 12px;">
                        <a href="${url}" target="_blank" rel="noreferrer" style="display: inline-block; margin-bottom: 6px; color: #991B1B; font-weight: bold; font-size: 13px; text-decoration: underline;">
                            📎 Abrir Print / Comprovante #${idx + 1}
                        </a>
                        <div>
                            <img src="${url}" alt="Evidência ${idx + 1}" style="max-width: 100%; max-height: 320px; border-radius: 8px; border: 1px solid #E5E7EB;" />
                        </div>
                    </div>
                `).join('')}
            </div>
        `
        : '<p style="font-size: 13px; color: #6B7280;">Nenhum print anexado até o momento.</p>';

    const withdrawalHtml = withdrawal
        ? `
            <div style="background: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 10px; padding: 14px; margin-top: 12px;">
                <p style="margin: 0 0 6px; font-weight: bold; color: #065F46;">Repasse PIX Anterior Localizado</p>
                <p style="margin: 0 0 4px; font-size: 13px; color: #064E3B;"><strong>ID do Saque:</strong> ${withdrawal.id}</p>
                <p style="margin: 0 0 4px; font-size: 13px; color: #064E3B;"><strong>Status:</strong> ${withdrawal.status} | <strong>Data do Pagamento:</strong> ${formatDateTimeBRT(withdrawal.completed_at || withdrawal.requested_at)}</p>
                <p style="margin: 0 0 4px; font-size: 13px; color: #064E3B;"><strong>Beneficiário:</strong> ${withdrawal.beneficiary || '-'} | <strong>Chave PIX:</strong> ${withdrawal.pix_key || '-'}</p>
                ${withdrawal.receipt_url ? `<p style="margin: 8px 0 0;"><a href="${withdrawal.receipt_url}" target="_blank" rel="noreferrer" style="color: #047857; font-weight: bold; text-decoration: underline;">Ver Comprovante do PIX Repassado ↗</a></p>` : ''}
            </div>
        `
        : '<p style="font-size: 13px; color: #6B7280;">O valor desta transação ainda não havia sido transferido via saque PIX.</p>';

    const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'https://rsvp.vanessabidinotti.com.br').replace(/['"]+/g, '').trim();

    const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 660px; margin: 0 auto; padding: 24px; background: #FFFFFF; border: 1px solid #FECACA; border-radius: 16px; color: #1F2937;">
            <div style="background: #991B1B; color: #FFFFFF; padding: 18px 22px; border-radius: 12px; margin-bottom: 20px;">
                <p style="margin: 0 0 4px; font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; opacity: 0.85;">Alerta Financeiro Crítico • Contestação (Chargeback)</p>
                <h2 style="margin: 0; font-size: 20px;">Presente Contestado no Cartão — ${event.coupleNames}</h2>
            </div>

            <p style="font-size: 14px; line-height: 1.6; color: #374151;">
                Olá, <strong>${event.coupleNames}</strong>. Recebemos uma notificação oficial da operadora de pagamentos (InfinitePay) informando que uma compra de presente realizada em sua lista foi contestada pelo titular do cartão.
            </p>

            ${retainedAmount > 0 ? `
                <div style="background: #FEF2F2; border-left: 4px solid #DC2626; padding: 14px 16px; border-radius: 8px; margin: 16px 0;">
                    <p style="margin: 0; font-size: 13px; color: #7F1D1D; line-height: 1.6;">
                        <strong>Aviso sobre Retenção e Compensação Automática:</strong><br/>
                        Como o valor líquido de <strong>R$ ${formatBRL(retainedAmount)}</strong> já foi transferido anteriormente para sua conta via PIX, este montante ficará <strong>retido e será compensado automaticamente no seu próximo saque</strong> até a resolução da disputa ou cancelamento da contestação pelo convidado junto ao banco.
                    </p>
                </div>
            ` : ''}

            <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #6B7280; margin: 22px 0 10px;">1. Resumo da Transação Contestada</h3>
            <table style="width: 100%; border-collapse: collapse; font-size: 13px; background: #F9FAFB; border-radius: 10px; overflow: hidden;">
                <tr><td style="padding: 8px 12px; color: #6B7280; border-bottom: 1px solid #E5E7EB;">Pagador no Checkout:</td><td style="padding: 8px 12px; font-weight: bold; border-bottom: 1px solid #E5E7EB;">${tx.guest_name || '-'} (${tx.guest_email || '-'})</td></tr>
                <tr><td style="padding: 8px 12px; color: #6B7280; border-bottom: 1px solid #E5E7EB;">NSU / ID Adquirente:</td><td style="padding: 8px 12px; font-family: monospace; border-bottom: 1px solid #E5E7EB;">${tx.mp_payment_id || tx.id}</td></tr>
                <tr><td style="padding: 8px 12px; color: #6B7280; border-bottom: 1px solid #E5E7EB;">Data/Hora da Compra:</td><td style="padding: 8px 12px; border-bottom: 1px solid #E5E7EB;">${formatDateTimeBRT(tx.paid_at || tx.created_at)}</td></tr>
                <tr><td style="padding: 8px 12px; color: #6B7280; border-bottom: 1px solid #E5E7EB;">Valor Bruto / Líquido:</td><td style="padding: 8px 12px; font-weight: bold; color: #991B1B; border-bottom: 1px solid #E5E7EB;">R$ ${formatBRL(tx.amount_bruto)} bruto / R$ ${formatBRL(tx.amount_net)} líquido</td></tr>
            </table>
            <div style="margin-top: 10px; font-size: 13px; color: #374151;">
                <strong>Itens selecionados:</strong>
                <ul style="margin: 6px 0 0 18px; padding: 0;">${itemsHtml}</ul>
            </div>

            <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #6B7280; margin: 22px 0 10px;">2. Cruzamento de Provas no Sistema (RSVP & Mural)</h3>
            ${guestsHtml}

            <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #6B7280; margin: 22px 0 10px;">3. Comprovante de Repasse Anterior</h3>
            ${withdrawalHtml}

            <h3 style="font-size: 14px; text-transform: uppercase; letter-spacing: 1px; color: #6B7280; margin: 22px 0 10px;">4. Prints da Contestação Anexados</h3>
            ${evidenceHtml}

            ${cb.notes ? `
                <div style="margin-top: 18px; padding: 12px 14px; background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 8px; font-size: 13px; color: #78350F;">
                    <strong>Observações da Administração:</strong><br/>
                    ${cb.notes}
                </div>
            ` : ''}

            <div style="text-align: center; margin-top: 26px;">
                <a href="${baseUrl}/dashboard" style="background: #991B1B; color: #FFFFFF; padding: 13px 26px; border-radius: 10px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">
                    Acessar Painel dos Noivos e Dossiê
                </a>
            </div>
        </div>
    `;

    await sendEmail({
        to: recipientEmail,
        subject: `⚠️ ALERTA DE CONTESTAÇÃO (Chargeback): R$ ${formatBRL(tx.amount_bruto)} — ${tx.guest_name || 'Convidado'}`,
        html
    });

    const notifiedAt = new Date().toISOString();
    await supabaseAdmin
        .from('chargebacks')
        .update({ notified_couple_at: notifiedAt, updated_at: notifiedAt })
        .eq('id', chargebackId);

    return { recipientEmail, notifiedAt };
}
