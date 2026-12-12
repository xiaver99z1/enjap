import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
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
