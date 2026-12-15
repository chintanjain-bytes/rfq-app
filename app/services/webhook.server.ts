import { authenticate } from "../shopify.server";
import db from "../db.server";

export type VerifiedWebhook = Awaited<ReturnType<typeof authenticate.webhook>>;

/**
 * Wraps every webhook route so that all of them behave the same:
 *  1. HMAC verification (authenticate.webhook throws a 401 Response on an invalid signature – required by Shopify).
 *  2. Idempotency on X-Shopify-Webhook-Id (Shopify can deliver the same event more than once).
 *  3. Audit row in `webhook_events` (status, attempts, error) – no payload is stored (may contain PII).
 *  4. 200 on success, 500 on failure so Shopify retries.
 */
export async function handleWebhook(
  request: Request,
  handler: (webhook: VerifiedWebhook, meta: { triggeredAt: Date | null }) => Promise<"skipped" | void>,
): Promise<Response> {
  // Throws 401 for invalid HMAC. Header values below are only trusted AFTER this succeeds.
  const webhook = await authenticate.webhook(request);

  const webhookId =
    request.headers.get("X-Shopify-Webhook-Id") ??
    request.headers.get("X-Shopify-Event-Id");
  if (!webhookId) {
    return new Response("Missing Shopify webhook id", { status: 400 });
  }
  const triggeredAtHeader = request.headers.get("X-Shopify-Triggered-At");
  const triggeredAt = triggeredAtHeader ? new Date(triggeredAtHeader) : null;

  const previous = await db.webhookEvent.findUnique({ where: { webhookId } });
  if (previous?.status === "PROCESSED" || previous?.status === "SKIPPED") {
    return new Response(null, { status: 200 }); // duplicate delivery
  }

  try {
    await db.webhookEvent.upsert({
      where: { webhookId },
      create: {
        webhookId,
        topic: webhook.topic,
        shopDomain: webhook.shop,
        triggeredAt: triggeredAt && !Number.isNaN(triggeredAt.getTime()) ? triggeredAt : null,
      },
      update: { attempts: { increment: 1 } },
    });

    const outcome = await handler(webhook, {
      triggeredAt: triggeredAt && !Number.isNaN(triggeredAt.getTime()) ? triggeredAt : null,
    });
    await db.webhookEvent.update({
      where: { webhookId },
      data: { status: outcome === "skipped" ? "SKIPPED" : "PROCESSED", processedAt: new Date(), error: null },
    });
    return new Response(null, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[webhook] ${webhook.topic} for ${webhook.shop} failed:`, error);
    await db.webhookEvent.update({
      where: { webhookId },
      data: { status: "FAILED", error: message.slice(0, 2000) },
    });
    return new Response("Webhook processing failed", { status: 500 });
  }
}
