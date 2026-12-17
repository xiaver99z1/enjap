import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import {
  LOGIN_CAPTCHA_THRESHOLD,
  clearFailedLoginAttempts,
  getFailedLoginCount,
  recordFailedLoginAttempt,
  verifyAndConsumeCaptchaFromHeaders,
} from "./captcha";
import {
  sendPasswordResetEmailMessage,
  sendVerificationEmailMessage,
} from "./email";
import { resolveServerBaseUrl, resolveTrustedOrigins } from "./url";
import {
  FIELD_LIMITS,
  validateServerPasswordComplexity,
} from "./validation/auth";

/**
 * Defers Better Auth background work (including password reset & verification emails)
 * so response latency cannot leak account existence, using Vercel `waitUntil` when present.
 */
function runAuthBackgroundTask(promise: Promise<unknown>): void {
  const safePromise = promise.catch((err) => {
    console.error("[enjap:auth] Background task failed:", err);
  });
  const requestContextSymbol = Symbol.for("@vercel/request-context");
  const globalWithCtx = globalThis as Record<
    symbol,
    { get?: () => { waitUntil?: (task: Promise<unknown>) => void } } | undefined
  >;
  const waitUntil = globalWithCtx[requestContextSymbol]?.get?.()?.waitUntil;
  if (typeof waitUntil === "function") {
    waitUntil(safePromise);
    return;
  }
  void safePromise;
}

function extractBodyEmail(body: unknown): string {
  if (!body || typeof body !== "object" || !("email" in body)) {
    return "";
  }
  const raw = (body as { email?: unknown }).email;
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function buildSocialProviders() {
  const env = process.env;
  const providers: {
    facebook?: { clientId: string; clientSecret: string };
    google?: { clientId: string; clientSecret: string };
  } = {};

  const fbId = env.FACEBOOK_CLIENT_ID?.trim();
  const fbSecret = env.FACEBOOK_CLIENT_SECRET?.trim();
  if (fbId && fbSecret) {
    providers.facebook = { clientId: fbId, clientSecret: fbSecret };
  }

  const googleId = env.GOOGLE_CLIENT_ID?.trim();
  const googleSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (googleId && googleSecret) {
    providers.google = { clientId: googleId, clientSecret: googleSecret };
  }

  return providers;
}

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set and at least 32 characters long.",
    );
  }

  return betterAuth({
    secret,
    baseURL: resolveServerBaseUrl(),
    trustedOrigins: resolveTrustedOrigins(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    socialProviders: buildSocialProviders(),
    advanced: {
      backgroundTasks: {
        handler: runAuthBackgroundTask,
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const errorMessage = validateServerPasswordComplexity(
          ctx.path,
          ctx.method,
          ctx.body,
        );
        if (errorMessage) {
          throw APIError.fromStatus("BAD_REQUEST", { message: errorMessage });
        }

        // Enforce CAPTCHA on HTTP sign-up and on HTTP sign-in after 3 failed attempts.
        const isHttpRequest = Boolean(ctx.request);
        const method = ctx.method?.toUpperCase() ?? "GET";
        if (!isHttpRequest || method !== "POST") {
          return;
        }

        const headers = ctx.headers ?? ctx.request?.headers;
        if (ctx.path === "/sign-up/email") {
          const valid = await verifyAndConsumeCaptchaFromHeaders(headers);
          if (!valid) {
            throw APIError.fromStatus("BAD_REQUEST", {
              message: "Please complete the CAPTCHA verification correctly.",
            });
          }
          return;
        }

        if (ctx.path === "/sign-in/email") {
          const email = extractBodyEmail(ctx.body);
          if (email) {
            const failedCount = await getFailedLoginCount(email);
            if (failedCount >= LOGIN_CAPTCHA_THRESHOLD) {
              const valid = await verifyAndConsumeCaptchaFromHeaders(headers);
              if (!valid) {
                throw APIError.fromStatus("BAD_REQUEST", {
                  message:
                    "CAPTCHA verification is required after 3 failed sign-in attempts.",
                });
              }
            }
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const method = ctx.method?.toUpperCase() ?? "GET";
        if (method !== "POST" || ctx.path !== "/sign-in/email") {
          return;
        }

        const email = extractBodyEmail(ctx.body);
        if (!email) {
          return;
        }

        if (isAPIError(ctx.context.returned)) {
          await recordFailedLoginAttempt(email);
          return;
        }

        if (ctx.context.newSession) {
          await clearFailedLoginAttempts(email);
        }
      }),
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: FIELD_LIMITS.PASSWORD_MIN,
      maxPasswordLength: FIELD_LIMITS.PASSWORD_MAX,
      sendResetPassword: async ({ user, url }) => {
        await sendPasswordResetEmailMessage({
          to: user.email,
          name: user.name,
          resetUrl: url,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendVerificationEmailMessage({
          to: user.email,
          name: user.name,
          verificationUrl: url,
        });
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "customer",
          input: false,
        },
        accountStatus: {
          type: "string",
          required: true,
          defaultValue: "active",
          input: false,
        },
        ageVerified: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        pharmacistLicenseId: {
          type: "string",
          required: false,
          input: false,
        },
        pharmacistLicenseVerified: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
        phoneNumber: {
          type: "string",
          required: false,
          input: false,
        },
        deliveryAddress: {
          type: "string",
          required: false,
          input: false,
        },
        deliveryNotes: {
          type: "string",
          required: false,
          input: false,
        },
        latitude: {
          type: "number",
          required: false,
          input: false,
        },
        longitude: {
          type: "number",
          required: false,
          input: false,
        },
      },
    },
    plugins: [
      // Must remain the final plugin so TanStack Start cookie mutations apply cleanly.
      tanstackStartCookies(),
    ],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;

let cachedAuth: AuthInstance | null = null;

/**
 * Lazily initializes and returns the singleton Better Auth server instance.
 */
export function getAuth(): AuthInstance {
  if (!cachedAuth) {
    cachedAuth = createAuth();
  }
  return cachedAuth;
}
