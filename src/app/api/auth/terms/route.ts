import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { getSession } from '@/lib/auth-utils';
import { CURRENT_TERMS_VERSION, getRequestClientInfo } from '@/lib/terms';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const session = await getSession();
        if (!session?.email) {
            return NextResponse.json({ needsReaccept: false, currentVersion: CURRENT_TERMS_VERSION });
        }

        // Admins não precisam passar pelo modal de re-aceite de anfitrião
        if (session.role === 'admin') {
            return NextResponse.json({
                needsReaccept: false,
                acceptedVersion: CURRENT_TERMS_VERSION,
                currentVersion: CURRENT_TERMS_VERSION
            });
        }

        const { data: user } = await supabaseAdmin
            .from('admin_users')
            .select('terms_version, terms_accepted_at')
            .eq('email', String(session.email).toLowerCase().trim())
            .maybeSingle();

        const acceptedVersion = user?.terms_version || null;
        const needsReaccept = acceptedVersion !== CURRENT_TERMS_VERSION;

        return NextResponse.json({
            needsReaccept,
            acceptedVersion,
            currentVersion: CURRENT_TERMS_VERSION,
            acceptedAt: user?.terms_accepted_at || null
        });
    } catch (error: any) {
        console.error('[AUTH TERMS GET ERROR]', error);
        return NextResponse.json({ needsReaccept: false, currentVersion: CURRENT_TERMS_VERSION });
    }
}

export async function POST(req: NextRequest) {
    try {
        const session = await getSession();
        if (!session?.email) {
            return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });
        }

        const body = await req.json().catch(() => ({}));
        if (body.accepted !== true) {
            return NextResponse.json({ error: 'É necessário marcar o aceite dos Termos de Uso.' }, { status: 400 });
        }

        const cleanEmail = String(session.email).toLowerCase().trim();
        const { ip, userAgent } = getRequestClientInfo(req.headers);
        const now = new Date().toISOString();

        const { error: updateErr } = await supabaseAdmin
            .from('admin_users')
            .update({
                terms_version: CURRENT_TERMS_VERSION,
                terms_accepted_at: now,
                privacy_accepted_at: now,
                consent_ip: ip,
                consent_user_agent: userAgent
            })
            .eq('email', cleanEmail);

        if (updateErr) {
            console.error('[AUTH TERMS POST UPDATE ERROR]', updateErr);
            return NextResponse.json({ error: 'Erro ao registrar aceite dos termos.' }, { status: 500 });
        }

        await supabaseAdmin
            .from('terms_acceptances')
            .insert({
                user_email: cleanEmail,
                terms_version: CURRENT_TERMS_VERSION,
                ip_address: ip,
                user_agent: userAgent,
                accepted_at: now
            })
            .then(() => {}, () => {});

        return NextResponse.json({
            ok: true,
            termsVersion: CURRENT_TERMS_VERSION,
            acceptedAt: now
        });
    } catch (error: any) {
        console.error('[AUTH TERMS POST ERROR]', error);
        return NextResponse.json({ error: error.message || 'Erro interno.' }, { status: 500 });
    }
}
