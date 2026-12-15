export type EmailTemplateResult = {
  subject: string;
  html: string;
  text: string;
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function testEmail(shopName: string): EmailTemplateResult {
  const safeName = escapeHtml(shopName);
  return {
    subject: "RFQ app - test email",
    html: `<p>This is a test email from the RFQ app for <b>${safeName}</b>.</p>`,
    text: `This is a test email from the RFQ app for ${shopName}.`,
  };
}

export function customerDataRequestEmail(shopName: string, shopDomain: string): EmailTemplateResult {
  const safeName = escapeHtml(shopName);
  const safeDomain = escapeHtml(shopDomain);
  return {
    subject: "Customer data request",
    html: `<p>A customer asked for a copy of the personal data stored by the RFQ app for <b>${safeName}</b> (${safeDomain}).</p>
           <p>The export is attached as JSON. Please send it to the customer.</p>`,
    text: `A customer asked for a copy of the personal data stored by the RFQ app for ${shopName} (${shopDomain}). The export is attached as JSON. Please send it to the customer.`,
  };
}
