import crypto from "node:crypto";
import { and, eq, isNull, lt, gt, sql } from "drizzle-orm";
import { captchaChallenges, getDb, loginAttempts } from "@/db";

export const LOGIN_CAPTCHA_THRESHOLD = 3;

const CAPTCHA_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CAPTCHA_TTL_MS = 5 * 60 * 1000;

export function getTurnstileConfig(): {
  enabled: boolean;
  siteKey: string | null;
  secretKey: string | null;
} {
  const env = process.env;
  const siteKey = env.TURNSTILE_SITE_KEY?.trim() || null;
  const secretKey = env.TURNSTILE_SECRET_KEY?.trim() || null;
  return {
    enabled: Boolean(siteKey && secretKey),
    siteKey,
    secretKey,
  };
}

function getHmacSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be configured for CAPTCHA verification.");
  }
  return secret;
}

export function hashCaptchaAnswer(
  challengeId: string,
  answer: string,
  secret: string,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${challengeId}:${answer.trim().toUpperCase()}`)
    .digest("hex");
}

export function renderCaptchaSvgDataUrl(code: string): string {
  const chars = code.split("");
  const noiseLines = Array.from({ length: 5 }, (_, idx) => {
    const x1 = crypto.randomInt(0, 40);
    const y1 = crypto.randomInt(6, 50);
    const x2 = crypto.randomInt(140, 180);
    const y2 = crypto.randomInt(6, 50);
    const opacity = (0.28 + (idx % 3) * 0.1).toFixed(2);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#028187" stroke-width="1.4" opacity="${opacity}" />`;
  }).join("");

  const dots = Array.from({ length: 16 }, () => {
    const cx = crypto.randomInt(6, 174);
    const cy = crypto.randomInt(6, 50);
    return `<circle cx="${cx}" cy="${cy}" r="1.3" fill="#64748b" opacity="0.45" />`;
  }).join("");

  const letters = chars
    .map((ch, idx) => {
      const x = 22 + idx * 31 + crypto.randomInt(-3, 4);
      const y = 37 + crypto.randomInt(-5, 6);
      const rot = crypto.randomInt(-18, 19);
      return `<text x="${x}" y="${y}" transform="rotate(${rot} ${x} ${y})" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="26" font-weight="700" fill="#0f172a">${ch}</text>`;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="56" viewBox="0 0 180 56"><rect width="180" height="56" rx="8" fill="#f8fafc" stroke="#cbd5e1" />${noiseLines}${dots}${letters}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export async function createSvgCaptchaChallenge(): Promise<{
  challengeId: string;
  imageDataUrl: string;
}> {
  const challengeId = crypto.randomUUID();
  const code = Array.from({ length: 5 }, () => {
    return CAPTCHA_ALPHABET[crypto.randomInt(0, CAPTCHA_ALPHABET.length)]!;
  }).join("");

  const now = new Date();
  const expiresAt = new Date(now.getTime() + CAPTCHA_TTL_MS);
  const answerHash = hashCaptchaAnswer(challengeId, code, getHmacSecret());

  const db = getDb();
  await db
    .delete(captchaChallenges)
    .where(lt(captchaChallenges.expiresAt, new Date(now.getTime() - 3_600_000)));

  await db.insert(captchaChallenges).values({
    id: challengeId,
    answerHash,
    expiresAt,
  });

  return {
    challengeId,
    imageDataUrl: renderCaptchaSvgDataUrl(code),
  };
}

export async function verifyAndConsumeCaptchaFromHeaders(
  headers: Headers | undefined | null,
): Promise<boolean> {
  if (!headers) {
    return false;
  }

  const turnstile = getTurnstileConfig();
  if (turnstile.enabled && turnstile.secretKey) {
    const token = headers.get("x-captcha-response")?.trim();
    if (!token) {
      return false;
    }
    try {
      const formBody = new URLSearchParams({
        secret: turnstile.secretKey,
        response: token,
      });
      const res = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: formBody,
        },
      );
      if (!res.ok) {
        return false;
      }
      const data = (await res.json()) as { success?: boolean };
      return data.success === true;
    } catch (err) {
      console.error("Turnstile verification request failed:", err);
      return false;
    }
  }

  const challengeId = headers.get("x-captcha-id")?.trim() ?? "";
  const answer = headers.get("x-captcha-answer")?.trim() ?? "";
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(challengeId) || answer.length < 3 || answer.length > 16) {
    return false;
  }

  const now = new Date();
  const db = getDb();
  // Atomically consume the challenge so replays or parallel guesses cannot succeed.
  const [consumed] = await db
    .update(captchaChallenges)
    .set({ usedAt: now })
    .where(
      and(
        eq(captchaChallenges.id, challengeId),
        isNull(captchaChallenges.usedAt),
        gt(captchaChallenges.expiresAt, now),
      ),
    )
    .returning({ answerHash: captchaChallenges.answerHash });

  if (!consumed) {
    return false;
  }

  const expectedHex = hashCaptchaAnswer(challengeId, answer, getHmacSecret());
  const a = Buffer.from(expectedHex, "hex");
  const b = Buffer.from(consumed.answerHash, "hex");
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export async function getFailedLoginCount(email: string): Promise<number> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return 0;
  }
  const db = getDb();
  const [row] = await db
    .select({ failedCount: loginAttempts.failedCount })
    .from(loginAttempts)
    .where(eq(loginAttempts.email, normalized))
    .limit(1);
  return row?.failedCount ?? 0;
}

export async function recordFailedLoginAttempt(email: string): Promise<number> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return 0;
  }
  const db = getDb();
  const [row] = await db
    .insert(loginAttempts)
    .values({
      email: normalized,
      failedCount: 1,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: loginAttempts.email,
      set: {
        failedCount: sql`${loginAttempts.failedCount} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ failedCount: loginAttempts.failedCount });
  return row?.failedCount ?? 1;
}

export async function clearFailedLoginAttempts(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return;
  }
  const db = getDb();
  await db.delete(loginAttempts).where(eq(loginAttempts.email, normalized));
}
