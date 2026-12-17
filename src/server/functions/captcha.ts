import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  LOGIN_CAPTCHA_THRESHOLD,
  createSvgCaptchaChallenge,
  getFailedLoginCount,
  getTurnstileConfig,
} from "@/lib/captcha";

export type CaptchaChallengePayload =
  | { mode: "turnstile"; siteKey: string }
  | { mode: "svg"; challengeId: string; imageDataUrl: string };

export const createCaptchaChallengeFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<CaptchaChallengePayload> => {
  const turnstile = getTurnstileConfig();
  if (turnstile.enabled && turnstile.siteKey) {
    return { mode: "turnstile", siteKey: turnstile.siteKey };
  }

  const svgChallenge = await createSvgCaptchaChallenge();
  return {
    mode: "svg",
    challengeId: svgChallenge.challengeId,
    imageDataUrl: svgChallenge.imageDataUrl,
  };
});

const loginCaptchaCheckSchema = z.object({
  email: z.string().trim().max(254),
});

export const getLoginCaptchaStateFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => loginCaptchaCheckSchema.parse(input))
  .handler(async ({ data }) => {
    const failedCount = await getFailedLoginCount(data.email);
    return {
      required: failedCount >= LOGIN_CAPTCHA_THRESHOLD,
      failedCount,
    };
  });
