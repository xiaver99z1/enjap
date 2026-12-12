import nodemailer from "nodemailer";

export interface VerificationEmailPayload {
  to: string;
  name: string;
  verificationUrl: string;
}

export interface PasswordResetEmailPayload {
  to: string;
  name: string;
  resetUrl: string;
}

interface TransactionalEmailInput {
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  devLabel: string;
  devUrl: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createSmtpTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) {
    return null;
  }

  const host = process.env.SMTP_HOST ?? "smtp.gmail.com";
  const parsedPort = Number(process.env.SMTP_PORT ?? "465");
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true"
      : port === 465;

  return {
    from: process.env.EMAIL_FROM ?? `Enjap <${user}>`,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    }),
  };
}

async function sendTransactionalEmail(
  input: TransactionalEmailInput,
): Promise<void> {
  const smtp = createSmtpTransporter();
  if (smtp) {
    await smtp.transporter.sendMail({
      from: smtp.from,
      to: input.to,
      subject: input.subject,
      text: input.textBody,
      html: input.htmlBody,
    });
    return;
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.EMAIL_FROM;
  if (resendApiKey && fromAddress) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [input.to],
        subject: input.subject,
        text: input.textBody,
        html: input.htmlBody,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `Failed to send ${input.devLabel.toLowerCase()} email via Resend (${response.status}): ${errorBody}`,
      );
    }
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Email delivery is not configured in production. Set SMTP_USER/SMTP_PASS (or RESEND_API_KEY/EMAIL_FROM).",
    );
  }

  console.info(
    `[enjap:dev-email] ${input.devLabel} link for ${input.to}: ${input.devUrl}`,
  );
}

/**
 * Dispatches verification emails via SMTP (Gmail or custom SMTP) when configured,
 * with Resend HTTP API fallback and explicit fail-closed behavior in production.
 */
export async function sendVerificationEmailMessage(
  payload: VerificationEmailPayload,
): Promise<void> {
  const safeName = escapeHtml(payload.name);
  const safeUrl = escapeHtml(payload.verificationUrl);

  await sendTransactionalEmail({
    to: payload.to,
    subject: "Verify your Enjap email address",
    textBody: `Hi ${payload.name},\n\nPlease verify your Enjap account by opening this link:\n${payload.verificationUrl}\n\nIf you did not create this account, you can ignore this email.`,
    htmlBody: `<p>Hi ${safeName},</p><p>Please verify your Enjap account by clicking the link below:</p><p><a href="${safeUrl}">Verify email address</a></p><p>If you did not create this account, you can ignore this email.</p>`,
    devLabel: "Verification",
    devUrl: payload.verificationUrl,
  });
}

/**
 * Dispatches password reset emails via the configured SMTP / Resend transport.
 */
export async function sendPasswordResetEmailMessage(
  payload: PasswordResetEmailPayload,
): Promise<void> {
  const safeName = escapeHtml(payload.name);
  const safeUrl = escapeHtml(payload.resetUrl);

  await sendTransactionalEmail({
    to: payload.to,
    subject: "Reset your Enjap password",
    textBody: `Hi ${payload.name},\n\nWe received a request to reset your Enjap password. Open this link to set a new password:\n${payload.resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`,
    htmlBody: `<p>Hi ${safeName},</p><p>We received a request to reset your Enjap password. Click the link below to set a new password:</p><p><a href="${safeUrl}">Reset password</a></p><p>If you did not request a password reset, you can safely ignore this email.</p>`,
    devLabel: "Password reset",
    devUrl: payload.resetUrl,
  });
}
