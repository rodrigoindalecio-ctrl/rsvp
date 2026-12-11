import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabase } from "@/lib/supabase";
import { calculateInfinitePayReleaseDate, verifyInfinitePayPayment } from "@/lib/infinitepay";

// InfinitePay Webhook Handler
// IMPORTANTE: O webhook da InfinitePay NÃO possui campo 'status'.
// Ele é disparado SOMENTE quando o pagamento é aprovado.
// Formato recebido: { invoice_slug, amount, paid_amount, installments, capture_method, transaction_nsu, order_nsu, receipt_url, items }
// Se respondermos 400, a InfinitePay tenta novamente — usamos isso para garantir entrega.

export async function POST(req: Request) {
  try {
    const body = await req.json();
    console.log("[InfinitePay Webhook] Notificação recebida:", JSON.stringify(body));

    // Derivar baseUrl dos headers da requisição (funciona em qualquer ambiente sem configurar env vars)
    const host = req.headers.get('host');
    const proto = req.headers.get('x-forwarded-proto') || 'https';
    const baseUrl = host ? `${proto}://${host}` : (process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000').replace(/['"]+/g, '').trim();
    console.log('[InfinitePay Webhook] baseUrl resolvido:', baseUrl);

    // order_nsu = nosso transactionId (UUID que enviamos na criação do link)
    const transactionId = body.order_nsu;
    const captureMethod = body.capture_method; // "credit_card" ou "pix"

    if (!transactionId) {
      console.error("[InfinitePay Webhook] order_nsu ausente no payload");
      return NextResponse.json({ error: "order_nsu ausente" }, { status: 400 });
    }

    console.log(`[InfinitePay Webhook] Aprovado | order_nsu: ${transactionId} | método: ${captureMethod}`);

    // Verificar idempotência e dados originais da transação
    const { data: existing, error: fetchError } = await supabaseAdmin
      .from("gift_transactions")
      .select("id, status, amount_bruto, metadata")
      .eq("id", transactionId)
      .single();

    if (fetchError || !existing) {
      console.error("[InfinitePay Webhook] Transação não encontrada:", transactionId);
      return NextResponse.json({ error: "Transação não encontrada" }, { status: 404 });
    }

    if (existing.status === 'APPROVED') {
      console.log(`[InfinitePay Webhook] Transação ${transactionId} já estava aprovada. Ignorando.`);
      return NextResponse.json({ received: true });
    }

    // 🔒 VALIDAÇÃO SERVER-TO-SERVER NA INFINITEPAY (Impede webhook forjado)
    const check = await verifyInfinitePayPayment({
      orderNsu: transactionId,
      transactionNsu: body.transaction_nsu,
      slug: body.invoice_slug
    });

    if (!check.paid) {
      console.warn(`[InfinitePay Webhook] Pagamento NÃO confirmado pela API payment_check | tx: ${transactionId} | erro: ${check.error || 'paid=false'}`);
      return NextResponse.json({ error: "Pagamento não confirmado na operadora" }, { status: 400 });
    }

    const expectedCents = Math.round(Number(existing.amount_bruto || 0) * 100);
    if (check.paidAmountCents !== undefined && expectedCents > 0 && check.paidAmountCents + 10 < expectedCents) {
      console.warn(`[InfinitePay Webhook] Divergência de valor | esperado: ${expectedCents}c | pago: ${check.paidAmountCents}c`);
      return NextResponse.json({ error: "Valor pago divergente do pedido" }, { status: 400 });
    }

    const verifiedMethod = check.captureMethod || captureMethod || 'pix';
    const releaseDate = calculateInfinitePayReleaseDate(verifiedMethod);
    const paymentMethod = verifiedMethod === 'pix' ? 'INFINITEPAY_PIX' : 'INFINITEPAY_CARD';

    const mergedMetadata = {
      ...(typeof existing.metadata === 'object' && existing.metadata ? existing.metadata : {}),
      infinitepay_invoice_slug: body.invoice_slug || null,
      infinitepay_receipt_url: body.receipt_url || null,
      infinitepay_installments: body.installments || null,
      infinitepay_paid_amount_cents: check.paidAmountCents ?? body.paid_amount ?? null,
      infinitepay_verified_at: new Date().toISOString()
    };

    // Atualizar o status no Supabase (com fallback caso coluna metadata ainda não exista)
    const updatePayload: Record<string, any> = {
      status: "APPROVED",
      paid_at: new Date().toISOString(),
      payment_method: paymentMethod,
      release_date: releaseDate.toISOString(),
      mp_payment_id: body.transaction_nsu || null,
      metadata: mergedMetadata
    };

    let { error } = await supabaseAdmin
      .from("gift_transactions")
      .update(updatePayload)
      .eq("id", transactionId);

    if (error && (error.message?.includes('metadata') || error.details?.includes('metadata'))) {
      delete updatePayload.metadata;
      const retry = await supabaseAdmin
        .from("gift_transactions")
        .update(updatePayload)
        .eq("id", transactionId);
      error = retry.error;
    }

    if (error) {
      console.error("[InfinitePay Webhook] Erro ao atualizar Supabase:", error);
      // Retornar 400 para a InfinitePay tentar novamente
      return NextResponse.json({ error: "Erro ao atualizar banco" }, { status: 400 });
    }

    console.log(`[InfinitePay Webhook] Transação ${transactionId} marcada como APPROVED.`);

    // 🔔 REAL-TIME: Broadcast para o dashboard atualizar instantaneamente
    try {
      await supabase.channel('gift_transactions').send({
        type: 'broadcast',
        event: 'UPDATE',
        payload: { transactionId }
      });
    } catch (rtErr) {
      console.error('[InfinitePay Webhook] Erro no real-time broadcast:', rtErr);
    }

    // 📧 EMAILS: Notificar dono e convidado via rota centralizada
    try {
      const { data: tx } = await supabaseAdmin
        .from('gift_transactions')
        .select('*, gifts(*), events(*)')
        .eq('id', transactionId)
        .single();

      if (tx && tx.events) {
        const settings = typeof tx.events.event_settings === 'string'
          ? JSON.parse(tx.events.event_settings)
          : tx.events.event_settings;

        const notificationPrefs = tx.events.notification_settings || {};
        const shouldNotifyGift = notificationPrefs.gifts !== false;

        const emailRes = await fetch(`${baseUrl}/api/send-gift-approved-emails`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.INTERNAL_API_KEY}`
          },
          body: JSON.stringify({
            transactionId: tx.id,
            guestName: tx.guest_name,
            guestEmail: tx.guest_email,
            giftName: tx.gifts?.name || 'Presente em Dinheiro',
            amount: tx.amount_net,
            message: tx.message,
            captureMethod: captureMethod,
            ownerEmail: tx.events.created_by,
            coupleNames: settings?.coupleNames,
            eventSlug: settings?.slug || tx.events.slug,
            baseUrl: baseUrl,
            shouldNotifyOwner: shouldNotifyGift,
          })
        });
        
        const emailData = await emailRes.json();
        console.log('[InfinitePay Webhook] Emails enviados:', emailData.results);
        
        if (!shouldNotifyGift) {
          console.log('[InfinitePay Webhook] Notificação p/ o dono do evento estava desativada pelo usuário.');
        }
      }
    } catch (emailErr) {
      console.error('[InfinitePay Webhook] Erro ao enviar emails:', emailErr);
    }

    return NextResponse.json({ received: true });

  } catch (error: any) {
    console.error("[InfinitePay Webhook] Erro Crítico:", error);
    return NextResponse.json({ error: "Erro interno no webhook" }, { status: 400 });
  }
}
