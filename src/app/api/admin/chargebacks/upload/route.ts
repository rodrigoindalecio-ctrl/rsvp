import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { verifyAuth } from '@/lib/auth-utils';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'application/pdf': 'pdf'
};

export async function POST(req: NextRequest) {
    try {
        const isAuth = await verifyAuth(req, true);
        if (!isAuth) {
            return NextResponse.json({ error: 'Acesso não autorizado' }, { status: 401 });
        }

        const formData = await req.formData();
        const file = formData.get('file') as File | null;
        const eventId = ((formData.get('eventId') as string) || 'geral').replace(/[^a-zA-Z0-9_-]/g, '');

        if (!file) {
            return NextResponse.json({ error: 'Nenhum arquivo enviado.' }, { status: 400 });
        }

        if (file.size > MAX_FILE_SIZE) {
            return NextResponse.json({ error: 'O arquivo excede o limite de 10MB.' }, { status: 400 });
        }

        const mimeType = (file.type || '').toLowerCase();
        const safeExt = ALLOWED_MIME_TYPES[mimeType];
        if (!safeExt) {
            return NextResponse.json({
                error: 'Formato não suportado. Envie JPG, PNG, WEBP, GIF ou PDF.'
            }, { status: 400 });
        }

        const fileName = `${eventId}/${Date.now()}_${crypto.randomUUID()}.${safeExt}`;
        const buffer = Buffer.from(await file.arrayBuffer());

        // Tentar enviar para o bucket privado 'chargebacks'
        const { error: privateErr } = await supabaseAdmin.storage
            .from('chargebacks')
            .upload(fileName, buffer, {
                contentType: mimeType,
                cacheControl: '31536000',
                upsert: false
            });

        if (!privateErr) {
            const { data: signedData } = await supabaseAdmin.storage
                .from('chargebacks')
                .createSignedUrl(fileName, 60 * 60 * 24 * 7);

            return NextResponse.json({
                storageRef: `storage:chargebacks/${fileName}`,
                previewUrl: signedData?.signedUrl || ''
            });
        }

        // Fallback caso o bucket privado ainda não tenha sido criado no SQL Editor
        const fallbackPath = `chargebacks/${fileName}`;
        const { error: fallbackErr } = await supabaseAdmin.storage
            .from('event-images')
            .upload(fallbackPath, buffer, {
                contentType: mimeType,
                cacheControl: '31536000',
                upsert: false
            });

        if (fallbackErr) {
            console.error('[CHARGEBACK UPLOAD ERROR]', privateErr, fallbackErr);
            return NextResponse.json({ error: 'Erro ao salvar print no Storage.' }, { status: 500 });
        }

        const { data: publicData } = supabaseAdmin.storage
            .from('event-images')
            .getPublicUrl(fallbackPath);

        return NextResponse.json({
            storageRef: publicData.publicUrl,
            previewUrl: publicData.publicUrl
        });
    } catch (error: any) {
        console.error('[CHARGEBACK UPLOAD EXCEPTION]', error);
        return NextResponse.json({ error: error.message || 'Erro interno no upload.' }, { status: 500 });
    }
}
