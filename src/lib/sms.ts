export interface SmsOtpPayload {
  phoneNumber: string;
  code: string;
  purpose: "signin" | "reset";
}

/**
 * Dispatches SMS OTP codes through an explicitly configured provider:
 * Twilio -> Semaphore -> Textbelt (paid key in production; `"textbelt"` allowed only
 * outside production). Fails closed when no provider is configured, and never logs
 * live codes unless `SMS_DEV_TRANSPORT=console` is set outside production.
 */
export async function sendSmsOtpMessage(payload: SmsOtpPayload): Promise<void> {
  const env = process.env;
  const isProduction =
    env.NODE_ENV === "production" || env.VERCEL_ENV === "production";
  const messageBody =
    payload.purpose === "reset"
      ? `Your Enjap password reset code is ${payload.code}. It expires in 5 minutes.`
      : `Your Enjap verification code is ${payload.code}. It expires in 5 minutes.`;

  // 1. Optional Twilio gateway
  const twilioSid = env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = env.TWILIO_FROM_NUMBER?.trim();
  if (twilioSid && twilioToken && twilioFrom) {
    const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");
    const body = new URLSearchParams({
      To: payload.phoneNumber,
      From: twilioFrom,
      Body: messageBody,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Twilio SMS failed (${res.status}): ${errText}`);
    }
    return;
  }

  // 2. Optional Semaphore (PH SMS) gateway
  const semaphoreKey = env.SEMAPHORE_API_KEY?.trim();
  if (semaphoreKey) {
    const body = new URLSearchParams({
      apikey: semaphoreKey,
      number: payload.phoneNumber,
      message: messageBody,
    });
    const res = await fetch("https://api.semaphore.co/api/v4/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Semaphore SMS failed (${res.status}): ${errText}`);
    }
    return;
  }

  // 3. Explicit Textbelt API configuration (paid key required in production)
  const textbeltKey = env.TEXTBELT_API_KEY?.trim();
  if (textbeltKey) {
    if (isProduction && textbeltKey.toLowerCase() === "textbelt") {
      throw new Error(
        "Textbelt free demo key cannot be used in production. Configure TWILIO_*, SEMAPHORE_API_KEY, or a paid TEXTBELT_API_KEY.",
      );
    }

    const res = await fetch("https://textbelt.com/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: payload.phoneNumber,
        message: messageBody,
        key: textbeltKey,
      }),
    });
    const data = (await res.json()) as { success?: boolean; error?: string };
    if (!res.ok || !data.success) {
      throw new Error(
        data.error || `Textbelt SMS delivery failed (${res.status}).`,
      );
    }
    return;
  }

  // 4. Isolated local development console sink (strictly opt-in, never in production)
  if (!isProduction && env.SMS_DEV_TRANSPORT === "console") {
    console.info(
      `[enjap:dev-sms] OTP for ${payload.phoneNumber}: ${payload.code}`,
    );
    return;
  }

  throw new Error(
    isProduction
      ? "SMS OTP provider is not configured. Set TWILIO_*, SEMAPHORE_API_KEY, or a paid TEXTBELT_API_KEY."
      : "No SMS provider configured. Set TEXTBELT_API_KEY=textbelt (dev), SMS_DEV_TRANSPORT=console (local dev), SEMAPHORE_API_KEY, or TWILIO_* in .env.",
  );
}
