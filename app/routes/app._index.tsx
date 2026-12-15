import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const shop = await db.shop.findUnique({
    where: { shopDomain: session.shop },
    include: { settings: true, _count: { select: { quotes: true } } },
  });

  const quoteCounts = shop
    ? await db.quoteRequest.groupBy({
        by: ["status"],
        where: { shopId: shop.id },
        _count: { _all: true },
      })
    : [];
  const quoteCountByStatus = Object.fromEntries(
    quoteCounts.map((row) => [row.status, row._count._all]),
  ) as Partial<Record<"SUBMITTED" | "IN_REVIEW" | "PROPOSED" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CANCELLED" | "ORDERED", number>>;

  const recentQuotes = shop
    ? await db.quoteRequest.findMany({
        where: { shopId: shop.id },
        orderBy: { submittedAt: "desc" },
        take: 5,
        select: {
          id: true,
          quoteNumber: true,
          customerName: true,
          customerEmail: true,
          status: true,
          totalAmount: true,
          submittedAt: true,
        },
      })
    : [];

  const recentWebhooks = await db.webhookEvent.findMany({
    where: { shopDomain: session.shop },
    orderBy: { receivedAt: "desc" },
    take: 5,
    select: { id: true, topic: true, status: true, receivedAt: true },
  });

  return {
    shopDomain: session.shop,
    name: shop?.name ?? session.shop,
    plan: shop?.planName ?? "—",
    status: shop?.status ?? "INSTALLED",
    currencyCode: shop?.currencyCode ?? "USD",
    installedAt: shop?.installedAt.toISOString() ?? null,
    quoteCount: shop?._count.quotes ?? 0,
    submittedCount: quoteCountByStatus.SUBMITTED ?? 0,
    proposedCount: quoteCountByStatus.PROPOSED ?? 0,
    acceptedCount: quoteCountByStatus.ACCEPTED ?? 0,
    recentQuotes: recentQuotes.map((quote) => ({
      id: quote.id,
      quoteNumber: quote.quoteNumber,
      customerName: quote.customerName ?? quote.customerEmail,
      customerEmail: quote.customerEmail,
      status: quote.status,
      totalAmount: quote.totalAmount.toString(),
      submittedAt: quote.submittedAt.toISOString(),
    })),
    hasNotificationEmail: Boolean(shop?.settings?.notificationEmail),
    recentWebhooks: recentWebhooks.map((w) => ({ ...w, receivedAt: w.receivedAt.toISOString() })),
  };
};

export default function Index() {
  const data = useLoaderData<typeof loader>();

  const statusTone = (status: string) => {
    if (status === "ACCEPTED" || status === "ORDERED") return "success";
    if (status === "PROPOSED") return "info";
    if (status === "REJECTED" || status === "CANCELLED" || status === "EXPIRED") return "critical";
    return "caution";
  };

  const statusLabel = (status: string) =>
    status.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

  return (
    <s-page heading="Overview">
      <s-button slot="primary-action" href="/app/settings" variant="primary">
        Configure app
      </s-button>

      {!data.hasNotificationEmail && (
        <s-banner tone="warning" heading="Set a notification email">
          <s-text>New quote requests will not be delivered until you choose a notification address.</s-text>
          <s-button slot="secondary-actions" href="/app/settings">
            Go to settings
          </s-button>
        </s-banner>
      )}

      <s-grid gridTemplateColumns="repeat(auto-fit, minmax(180px, 1fr))" gap="base">
        <s-box padding="base" border="base" borderRadius="base" background="base">
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Total quote requests</s-text>
            <s-heading>{data.quoteCount}</s-heading>
          </s-stack>
        </s-box>
        <s-box padding="base" border="base" borderRadius="base" background="base">
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Awaiting response</s-text>
            <s-heading>{data.submittedCount}</s-heading>
          </s-stack>
        </s-box>
        <s-box padding="base" border="base" borderRadius="base" background="base">
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Proposed quotes</s-text>
            <s-heading>{data.proposedCount}</s-heading>
          </s-stack>
        </s-box>
        <s-box padding="base" border="base" borderRadius="base" background="base">
          <s-stack direction="block" gap="small">
            <s-text color="subdued">Accepted quotes</s-text>
            <s-heading>{data.acceptedCount}</s-heading>
          </s-stack>
        </s-box>
      </s-grid>

      <s-section heading="Recent quote requests">
        {data.recentQuotes.length === 0 ? (
          <s-empty-state heading="No quote requests yet">
            <s-text slot="subheading">
              Incoming quote requests will appear here once customers start using your storefront.
            </s-text>
          </s-empty-state>
        ) : (
          <s-table variant="auto">
            <s-table-header-row>
              <s-table-header listSlot="primary">Quote</s-table-header>
              <s-table-header>Customer</s-table-header>
              <s-table-header>Submitted</s-table-header>
              <s-table-header format="currency">Total</s-table-header>
              <s-table-header>Status</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {data.recentQuotes.map((quote) => (
                <s-table-row key={quote.id}>
                  <s-table-cell>
                    <s-text type="strong">{quote.quoteNumber}</s-text>
                  </s-table-cell>
                  <s-table-cell>
                    <s-stack direction="block" gap="small">
                      <s-text type="strong">{quote.customerName}</s-text>
                      <s-text color="subdued">{quote.customerEmail}</s-text>
                    </s-stack>
                  </s-table-cell>
                  <s-table-cell>
                    {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(quote.submittedAt))}
                  </s-table-cell>
                  <s-table-cell>{Number(quote.totalAmount).toLocaleString("en", { style: "currency", currency: data.currencyCode })}</s-table-cell>
                  <s-table-cell>
                    <s-badge tone={statusTone(quote.status)}>{statusLabel(quote.status)}</s-badge>
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>

      <s-section slot="aside" heading="Store">
        <s-stack direction="block" gap="small">
          <s-text type="strong">{data.name}</s-text>
          <s-text color="subdued">{data.shopDomain}</s-text>
          <s-text color="subdued">Plan: {data.plan}</s-text>
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="Recent webhook activity">
        {data.recentWebhooks.length === 0 ? (
          <s-paragraph>No webhook events yet.</s-paragraph>
        ) : (
          <s-stack direction="block" gap="small">
            {data.recentWebhooks.map((w) => (
              <s-stack key={w.id} direction="inline" gap="small">
                <s-badge tone={w.status === "FAILED" ? "critical" : "info"}>{w.status.toLowerCase()}</s-badge>
                <s-text>{w.topic}</s-text>
              </s-stack>
            ))}
          </s-stack>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
