export interface SmsOtpPayload {
  phoneNumber: string;
  code: string;
  purpose: "signin" | "reset";
}

/**
 * Dispatches SMS OTP codes via Twilio or Semaphore when configured,
 * falling back to Textbelt's free dev gateway (`textbelt` key, 1 SMS/day/IP)
 * and dev console logging in non-production environments.
 */
export async function sendSmsOtpMessage(payload: SmsOtpPayload): Promise<void> {
  const messageBody =
    payload.purpose === "reset"
      ? `Your Enjap password reset code is ${payload.code}. It expires in 5 minutes.`
      : `Your Enjap verification code is ${payload.code}. It expires in 5 minutes.`;

  // 1. Optional Twilio gateway
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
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
  const semaphoreKey = process.env.SEMAPHORE_API_KEY?.trim();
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

  // 3. Free Textbelt API (free zero-signup dev key "textbelt", or paid TEXTBELT_API_KEY)
  const textbeltKey = process.env.TEXTBELT_API_KEY?.trim() || "textbelt";
  try {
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
    if (res.ok && data.success) {
      return;
    }

    if (process.env.NODE_ENV === "production") {
      throw new Error(
        data.error ||
          "SMS OTP delivery failed. Configure TWILIO_*, SEMAPHORE_API_KEY, or a paid TEXTBELT_API_KEY.",
      );
    }

    console.warn(
      `[enjap:dev-sms] Textbelt dev notice (${data.error ?? res.status}); OTP for ${payload.phoneNumber}: ${payload.code}`,
    );
  } catch (err) {
    if (process.env.NODE_ENV === "production") {
      throw err instanceof Error
        ? err
        : new Error("SMS OTP delivery failed in production.");
    }
    console.info(
      `[enjap:dev-sms] OTP for ${payload.phoneNumber}: ${payload.code}`,
    );
  }
}
