import fs from 'fs';
import path from 'path';

function loadEnv() {
    const envVars = { ...process.env };
    for (const fileName of ['.env', '.env.local']) {
        const filePath = path.resolve(process.cwd(), fileName);
        if (fs.existsSync(filePath)) {
            const content = fs.readFileSync(filePath, 'utf8');
            for (const rawLine of content.split(/\r?\n/)) {
                const line = rawLine.trim();
                if (!line || line.startsWith('#')) continue;
                const eqIndex = line.indexOf('=');
                if (eqIndex === -1) continue;
                const key = line.slice(0, eqIndex).trim();
                const value = line.slice(eqIndex + 1).trim().replace(/^['"]|['"]$/g, '');
                if (!(key in envVars)) {
                    envVars[key] = value;
                }
            }
        }
    }
    return envVars;
}

const env = loadEnv();
const supabaseUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceRoleKey) {
    console.error(
        'ERRO: SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY não encontrados no .env, .env.local ou variáveis de ambiente.'
    );
    process.exit(1);
}

const TARGET_TX_ID = 'cea05071-de47-46af-82f2-0eac21603c46';

async function restQuery(label, table, params = {}) {
    const url = new URL(`${supabaseUrl}/rest/v1/${table}`);
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) {
            url.searchParams.set(k, String(v));
        }
    }

    try {
        const headers = {
            apikey: serviceRoleKey,
            Accept: 'application/json'
        };
        if (!serviceRoleKey.startsWith('sb_')) {
            headers.Authorization = `Bearer ${serviceRoleKey}`;
        }
        const res = await fetch(url.toString(), { headers });
        const text = await res.text();
        let json = null;
        try {
            json = text ? JSON.parse(text) : null;
        } catch {
            json = text;
        }
        if (!res.ok) {
            return { label, error: `HTTP ${res.status}: ${typeof json === 'string' ? json : JSON.stringify(json)}`, data: null };
        }
        return { label, error: null, data: json };
    } catch (err) {
        return { label, error: err.message, data: null };
    }
}

async function main() {
    const report = {
        extractedAt: new Date().toISOString(),
        target: {
            txId: TARGET_TX_ID,
            buyer: 'Maria Bordignom',
            date: '2026-11-29 13:17',
            amount: 315.0,
            aut: '081798',
            event: 'Karen e Matheus (13/02/2027)'
        },
        queries: {}
    };

    // 1. Buscar transação exata por ID ou mp_payment_id (order_nsu / transaction_nsu)
    const txById = await restQuery('gift_transaction_by_id', 'gift_transactions', {
        select: '*,gifts(*),events(*)',
        or: `(id.eq.${TARGET_TX_ID},mp_payment_id.eq.${TARGET_TX_ID})`
    });
    report.queries.txById = txById;

    // 2. Busca complementar em gift_transactions por nome
    report.queries.txByName = await restQuery('gift_transactions_by_name', 'gift_transactions', {
        select: '*,gifts(*),events(*)',
        or: '(guest_name.ilike.*Bordign*,guest_name.ilike.*Maria*,guest_name.ilike.*Lusia*,guest_name.ilike.*Luzia*)',
        order: 'created_at.desc',
        limit: 30
    });

    // 3. Buscar evento Karen e Matheus
    const eventsMatch = await restQuery('events_karen_matheus', 'events', {
        select: '*',
        or: '(slug.ilike.*karen*,slug.ilike.*matheus*)'
    });
    report.queries.eventsMatch = eventsMatch;

    const txRecord = Array.isArray(txById.data) ? txById.data[0] : null;
    const eventId =
        txRecord?.event_id ||
        (Array.isArray(eventsMatch.data) ? eventsMatch.data[0]?.id : null) ||
        null;

    if (eventId) {
        // 4. Presentes do evento
        report.queries.eventGifts = await restQuery('event_gifts', 'gifts', {
            select: '*',
            event_id: `eq.${eventId}`
        });

        // 5. Transações de Bordign* ou Maria no evento
        report.queries.eventBuyerTransactions = await restQuery('event_buyer_transactions', 'gift_transactions', {
            select: '*',
            event_id: `eq.${eventId}`,
            or: '(guest_name.ilike.*Bordign*,guest_name.ilike.*Maria*)',
            order: 'created_at.desc'
        });

        // 6. Saques/repasses do evento
        report.queries.eventWithdrawals = await restQuery('event_withdrawals', 'withdrawals', {
            select: '*',
            event_id: `eq.${eventId}`,
            order: 'requested_at.desc'
        });

        // 7. Cruzar na tabela guests (RSVP) do evento por sobrenome Bordign*, Lusia, Luzia e Maria
        report.queries.eventGuestsMatched = await restQuery('event_guests_matched', 'guests', {
            select: '*',
            event_id: `eq.${eventId}`,
            or: '(name.ilike.*Bordign*,name.ilike.*Lusia*,name.ilike.*Luzia*,email.ilike.*bordign*)'
        });

        report.queries.eventGuestsByMaria = await restQuery('event_guests_maria', 'guests', {
            select: '*',
            event_id: `eq.${eventId}`,
            name: 'ilike.*Maria*'
        });

        // Buscar todos os convidados do evento para varrer companions_list em JS
        const allGuestsRes = await restQuery('event_guests_all', 'guests', {
            select: '*',
            event_id: `eq.${eventId}`
        });
        if (Array.isArray(allGuestsRes.data)) {
            const matchedInJson = allGuestsRes.data.filter((g) => {
                const hay = JSON.stringify(g).toLowerCase();
                return hay.includes('bordign') || hay.includes('lusia') || hay.includes('luzia');
            });
            report.queries.eventGuestsDeepMatch = {
                label: 'event_guests_deep_match',
                error: null,
                totalEventGuests: allGuestsRes.data.length,
                data: matchedInJson
            };
        }

        // 8. Mensagens no mural do evento (gift_transactions e guests com message)
        report.queries.eventGiftMessages = await restQuery('event_gift_messages', 'gift_transactions', {
            select: 'id,guest_name,guest_email,message,amount_bruto,status,created_at,paid_at',
            event_id: `eq.${eventId}`,
            and: '(message.not.is.null,message.neq.)',
            order: 'created_at.desc'
        });

        report.queries.eventGuestMessages = await restQuery('event_guest_messages', 'guests', {
            select: 'id,name,message,confirmed_at,updated_at,status',
            event_id: `eq.${eventId}`,
            and: '(message.not.is.null,message.neq.)',
            order: 'confirmed_at.desc'
        });
    }

    // 9. Busca global em guests por Bordign*
    report.queries.globalGuestsBordign = await restQuery('global_guests_bordign', 'guests', {
        select: '*',
        name: 'ilike.*Bordign*',
        limit: 30
    });

    // 10. Verificar tabela messages caso exista
    report.queries.messagesTable = await restQuery('messages_table', 'messages', {
        select: '*',
        limit: 20
    });

    console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
    console.error('Erro fatal na extração:', err);
    process.exit(1);
});
