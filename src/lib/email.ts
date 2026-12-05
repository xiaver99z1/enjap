export interface VerificationEmailPayload {
  to: string;
  name: string;
  verificationUrl: string;
}

/**
 * Dispatches verification emails via Resend HTTP API (serverless-compatible).
 * In local non-production environments without RESEND_API_KEY, logs the link for dev testing.
 * In production, missing email configuration fails closed with an explicit error.
 */
export async function sendVerificationEmailMessage(
  payload: VerificationEmailPayload,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.EMAIL_FROM;

  if (!apiKey || !fromAddress) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "RESEND_API_KEY and EMAIL_FROM must be configured in production to send verification emails.",
      );
    }

    console.info(
      `[enjap:dev-email] Verification link for ${payload.to}: ${payload.verificationUrl}`,
    );
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress,
      to: [payload.to],
      subject: "Verify your Enjap email address",
      text: `Hi ${payload.name},\n\nPlease verify your Enjap account by opening this link:\n${payload.verificationUrl}\n\nIf you did not create this account, you can ignore this email.`,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Failed to send verification email via Resend (${response.status}): ${errorBody}`,
    );
  }
}
