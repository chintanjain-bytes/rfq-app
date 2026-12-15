import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { sendEmail } from "../services/email.server";
import { testEmail } from "../services/emails.server";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await db.shop.findUnique({ where: { shopDomain: session.shop }, include: { settings: true } });
  return {
    notificationEmail: shop?.settings?.notificationEmail ?? "",
    fromName: shop?.settings?.fromName ?? "",
    replyToEmail: shop?.settings?.replyToEmail ?? "",
  };
};

type ActionResult = { ok: boolean; message: string; field?: string };

export const action = async ({ request }: ActionFunctionArgs): Promise<ActionResult> => {
  const { session } = await authenticate.admin(request);
  const shop = await db.shop.findUnique({ where: { shopDomain: session.shop }, include: { settings: true } });
  if (!shop) return { ok: false, message: "Shop not found. Reload the app." };

  const form = await request.formData();
  const intent = String(form.get("intent") ?? "save");

  if (intent === "test") {
    const to = shop.settings?.notificationEmail || shop.email;
    if (!to) return { ok: false, message: "Save a notification email first." };
    const template = testEmail(shop.name ?? shop.shopDomain);
    const result = await sendEmail({
      template: "test_email",
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
      shopId: shop.id,
    });
    return result.ok
      ? { ok: true, message: "Test email sent." }
      : { ok: false, message: `Could not send the test email: ${result.error}` };
  }

  const notificationEmail = String(form.get("notificationEmail") ?? "").trim();
  const replyToEmail = String(form.get("replyToEmail") ?? "").trim();
  const fromName = String(form.get("fromName") ?? "").trim().slice(0, 80);

  if (!EMAIL_RE.test(notificationEmail)) {
    return { ok: false, field: "notificationEmail", message: "Enter a valid email address." };
  }
  if (replyToEmail && !EMAIL_RE.test(replyToEmail)) {
    return { ok: false, field: "replyToEmail", message: "Enter a valid email address." };
  }

  await db.shopSettings.upsert({
    where: { shopId: shop.id },
    create: {
      shopId: shop.id,
      notificationEmail,
      replyToEmail: replyToEmail || null,
      fromName: fromName || null,
      successMessage: "Thanks! We received your request and will get back to you shortly.",
    },
    update: { notificationEmail, replyToEmail: replyToEmail || null, fromName: fromName || null },
  });
  return { ok: true, message: "Settings saved." };
};

export default function Settings() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";

  return (
    <s-page heading="Settings">
      {result && (
        <s-banner tone={result.ok ? "success" : "critical"}>
          <s-paragraph>{result.message}</s-paragraph>
        </s-banner>
      )}

      <s-section heading="Email notifications">
        <Form method="post">
          <input type="hidden" name="intent" value="save" />
          <s-stack direction="block" gap="base">
            <s-email-field
              label="Notification email"
              name="notificationEmail"
              defaultValue={data.notificationEmail}
              details="New quote requests are sent here."
              error={result?.field === "notificationEmail" ? result.message : undefined}
            />
            <s-text-field label="Sender name" name="fromName" defaultValue={data.fromName} />
            <s-email-field
              label="Reply-to email"
              name="replyToEmail"
              defaultValue={data.replyToEmail}
              error={result?.field === "replyToEmail" ? result.message : undefined}
            />
            <s-stack direction="inline" gap="base">
              <s-button type="submit" variant="primary" {...(busy ? { loading: true } : {})}>
                Save
              </s-button>
            </s-stack>
          </s-stack>
        </Form>
      </s-section>

      <s-section heading="Send a test email">
        <Form method="post">
          <input type="hidden" name="intent" value="test" />
          <s-paragraph>Sends a test message to your saved notification email.</s-paragraph>
          <s-button type="submit" {...(busy ? { loading: true } : {})}>
            Send test email
          </s-button>
        </Form>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
