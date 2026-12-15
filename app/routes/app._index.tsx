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
    installedAt: shop?.installedAt.toISOString() ?? null,
    quoteCount: shop?._count.quotes ?? 0,
    hasNotificationEmail: Boolean(shop?.settings?.notificationEmail),
    recentWebhooks: recentWebhooks.map((w) => ({ ...w, receivedAt: w.receivedAt.toISOString() })),
  };
};

export default function Index() {
  const data = useLoaderData<typeof loader>();

  return (
    <s-page heading="Request for Quote">
      <s-button slot="primary-action" href="/app/settings">
        Settings
      </s-button>

      {!data.hasNotificationEmail && (
        <s-banner tone="warning" heading="Set a notification email">
          <s-paragraph>Add the email address that should receive new quote requests.</s-paragraph>
          <s-button slot="secondary-actions" href="/app/settings">
            Go to settings
          </s-button>
        </s-banner>
      )}

      <s-section heading="Welcome">
        <s-paragraph>
          Let customers request quotes on products, review your proposals, and turn accepted quotes into draft orders.
        </s-paragraph>
        <s-stack direction="inline" gap="base">
          <s-badge tone="success">App installed</s-badge>
          <s-text>{data.quoteCount} quote request(s)</s-text>
        </s-stack>
      </s-section>

      <s-section heading="Setup checklist">
        <s-stack direction="block" gap="small">
          <s-stack direction="inline" gap="small">
            <s-badge tone="success">Done</s-badge>
            <s-text>Install the app</s-text>
          </s-stack>
          <s-stack direction="inline" gap="small">
            <s-badge tone={data.hasNotificationEmail ? "success" : "warning"}>
              {data.hasNotificationEmail ? "Done" : "To do"}
            </s-badge>
            <s-text>Choose where quote notifications are sent</s-text>
          </s-stack>
          <s-stack direction="inline" gap="small">
            <s-badge>Coming soon</s-badge>
            <s-text>Add the “Request a quote” button to your theme</s-text>
          </s-stack>
        </s-stack>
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
