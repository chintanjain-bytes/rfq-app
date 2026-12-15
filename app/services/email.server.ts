import nodemailer, { type Transporter } from "nodemailer";
import db from "../db.server";
import { env } from "../env.server";

let transporter: Transporter | null = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    });
  }
  return transporter;
}

export type SendEmailInput = {
  /** Machine name of the email, stored in EmailLog (e.g. "new_quote_merchant"). */
  template: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  shopId?: string | null;
  quoteId?: string | null;
  replyTo?: string | null;
  fromName?: string | null;
  attachments?: { filename: string; content: string | Buffer; contentType?: string }[];
};

/**
 * Single entry point for ALL outgoing mail. Never call nodemailer directly elsewhere.
 * Every attempt is written to `email_logs`. Never throws – returns { ok } so callers (and webhooks) stay safe.
 */
export async function sendEmail(input: SendEmailInput): Promise<{ ok: boolean; error?: string }> {
  const override = env.email.devOverrideTo;
  const recipient = override || input.to;
  const subject = override && override !== input.to ? `[DEV → ${input.to}] ${input.subject}` : input.subject;

  try {
    if (!input.to.trim()) throw new Error("Email recipient is empty");
    if (!subject.trim()) throw new Error("Email subject is empty");
    if (!env.smtp.host) throw new Error("SMTP_HOST is not configured");

    const info = await getTransporter().sendMail({
      from: `"${input.fromName || env.email.fromName}" <${env.email.fromAddress}>`,
      to: recipient,
      replyTo: input.replyTo || undefined,
      subject,
      html: input.html,
      text: input.text,
      attachments: input.attachments,
    });

    await db.emailLog.create({
      data: {
        shopId: input.shopId ?? null,
        quoteId: input.quoteId ?? null,
        template: input.template,
        toEmail: input.to,
        subject,
        status: "SENT",
        providerMessageId: info.messageId ?? null,
      },
    });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[email] send failed:", message);
    await db.emailLog
      .create({
        data: {
          shopId: input.shopId ?? null,
          quoteId: input.quoteId ?? null,
          template: input.template,
          toEmail: input.to,
          subject,
          status: "FAILED",
          error: message.slice(0, 2000),
        },
      })
      .catch(() => undefined);
    return { ok: false, error: message };
  }
}
