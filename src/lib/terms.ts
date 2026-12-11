export const CURRENT_TERMS_VERSION = 'v2.0';
export const CURRENT_TERMS_DATE = 'Dezembro de 2026';

export function getRequestClientInfo(headers: Headers) {
    const forwardedFor = headers.get('x-forwarded-for');
    const ip =
        headers.get('cf-connecting-ip') ||
        (forwardedFor ? forwardedFor.split(',')[0].trim() : null) ||
        headers.get('x-real-ip') ||
        'desconhecido';
    const userAgent = (headers.get('user-agent') || 'desconhecido').slice(0, 500);
    const acceptLanguage = (headers.get('accept-language') || '').slice(0, 120);
    return { ip, userAgent, acceptLanguage };
}
