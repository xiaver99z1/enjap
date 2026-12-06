import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { sendVerificationEmailMessage } from "./email";

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set and at least 32 characters long.",
    );
  }

  return betterAuth({
    secret,
    baseURL: process.env.BETTER_AUTH_URL ?? process.env.APP_URL ?? "http://localhost:3000",
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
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
