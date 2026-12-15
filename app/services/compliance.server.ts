import { Prisma } from "@prisma/client";
import db from "../db.server";
import { sendEmail } from "./email.server";
import { redactShop } from "./shop.server";
import { customerDataRequestEmail } from "./emails.server";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

type CustomerRef = { id?: number | string; email?: string | null; phone?: string | null };

export type DataRequestPayload = { customer?: CustomerRef; data_request?: { id?: number | string } };
export type CustomerRedactPayload = { customer?: CustomerRef };

function openRequest(args: {
  topic: string;
  shopDomain: string;
  customerId?: string | null;
  requestId?: string | null;
}) {
  return db.complianceRequest.create({
    data: {
      topic: args.topic,
      shopDomain: args.shopDomain,
      shopifyCustomerId: args.customerId ?? null,
      shopifyRequestId: args.requestId ?? null,
      dueAt: new Date(Date.now() + THIRTY_DAYS_MS),
    },
  });
}

function customerWhere(shopId: string, customer: CustomerRef) {
  const or: Record<string, string>[] = [];
  if (customer.id != null) or.push({ customerShopifyId: String(customer.id) });
  if (customer.email) or.push({ customerEmail: customer.email });
  return { shopId, OR: or };
}

/**
 * customers/data_request – we must give the MERCHANT the data we hold about this customer.
 * We email a JSON export to the merchant's notification address (Shopify forwards the request to the store owner).
 */
export async function handleDataRequest(shopDomain: string, payload: DataRequestPayload) {
  const customer: CustomerRef = payload.customer ?? {};
  const record = await openRequest({
    topic: "customers/data_request",
    shopDomain,
    customerId: customer.id != null ? String(customer.id) : null,
    requestId: payload.data_request?.id != null ? String(payload.data_request.id) : null,
  });

  const shop = await db.shop.findUnique({ where: { shopDomain }, include: { settings: true } });
  const hasLookup = customer.id != null || !!customer.email;
  if (!shop || !hasLookup) {
    await db.complianceRequest.update({
      where: { id: record.id },
      data: { status: "COMPLETED", completedAt: new Date(), note: "No data held for this customer." },
    });
    return;
  }

  const quotes = await db.quoteRequest.findMany({
    where: customerWhere(shop.id, customer),
    include: { items: true, attachments: true, activities: true },
  });

  if (quotes.length === 0) {
    await db.complianceRequest.update({
      where: { id: record.id },
      data: { status: "COMPLETED", completedAt: new Date(), note: "No data held for this customer." },
    });
    return;
  }

  const to = shop.settings?.notificationEmail || shop.email;
  if (!to) throw new Error("No merchant email available to deliver the data export");

  const exportJson = JSON.stringify({ customer: { id: customer.id, email: customer.email }, quotes }, null, 2);
  const template = customerDataRequestEmail(shop.name ?? shop.shopDomain, shopDomain);
  const requestId = payload.data_request?.id != null ? String(payload.data_request.id) : "";
  const subject = requestId ? `Customer data request ${requestId}` : template.subject;
  const result = await sendEmail({
    template: "customer_data_request",
    to,
    subject,
    html: template.html,
    text: template.text,
    shopId: shop.id,
    attachments: [{ filename: "customer-data.json", content: exportJson, contentType: "application/json" }],
  });
  if (!result.ok) {
    await db.complianceRequest.update({
      where: { id: record.id },
      data: { status: "FAILED", completedAt: new Date(), note: "Could not email customer data export." },
    });
    throw new Error(`Could not email data export: ${result.error}`); // 500 → Shopify retries
  }

  await db.complianceRequest.update({
    where: { id: record.id },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
}

/**
 * customers/redact – erase/anonymise one customer's personal data. Quote totals stay (merchant's business record),
 * but nothing identifies the person any more.
 */
export async function handleCustomerRedact(shopDomain: string, payload: CustomerRedactPayload) {
  const customer: CustomerRef = payload.customer ?? {};
  const record = await openRequest({
    topic: "customers/redact",
    shopDomain,
    customerId: customer.id != null ? String(customer.id) : null,
  });

  const shop = await db.shop.findUnique({ where: { shopDomain } });
  if (shop && (customer.id != null || customer.email)) {
    const where = customerWhere(shop.id, customer);
    const quotes = await db.quoteRequest.findMany({ where, select: { id: true } });
    const quoteIds = quotes.map((q) => q.id);

    await db.$transaction([
      // TODO(storage): also delete the stored files for these attachments from object storage.
      db.quoteAttachment.deleteMany({ where: { quoteId: { in: quoteIds } } }),
      db.quoteActivity.updateMany({ where: { quoteId: { in: quoteIds } }, data: { metadata: Prisma.DbNull, actorLabel: null } }),
      db.quoteRequest.updateMany({
        where: { id: { in: quoteIds } },
        data: {
          customerShopifyId: null,
          customerEmail: "redacted@redacted.invalid",
          customerName: null,
          customerPhone: null,
          companyName: null,
          customerNote: null,
          formAnswers: Prisma.DbNull,
          redactedAt: new Date(),
        },
      }),
      ...(customer.email
        ? [db.emailLog.deleteMany({ where: { shopId: shop.id, toEmail: customer.email } })]
        : []),
    ]);
  }

  await db.complianceRequest.update({
    where: { id: record.id },
    data: { status: "COMPLETED", completedAt: new Date() },
  });
}

/** shop/redact – 48h after uninstall: delete every row we hold for the shop. */
export async function handleShopRedact(shopDomain: string) {
  const record = await openRequest({ topic: "shop/redact", shopDomain });
  const result = await redactShop(shopDomain);
  await db.complianceRequest.update({
    where: { id: record.id },
    data: {
      status: "COMPLETED",
      completedAt: new Date(),
      note: result.deleted ? "Shop data deleted." : `Nothing deleted${"reason" in result ? ` (${result.reason})` : ""}.`,
    },
  });
}
