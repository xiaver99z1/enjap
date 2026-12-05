import { createHash, timingSafeEqual } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, user } from "@/db";
import { getAuth } from "@/lib/auth";
import { AuthorizationError } from "@/server/authz/assert";

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export const getSetupStatusFn = createServerFn({ method: "GET" }).handler(async () => {
  const db = getDb();
  const [row] = await db.select({ total: count() }).from(user);
  const totalUsers = Number(row?.total ?? 0);
  const setupSecret = process.env.SUPERADMIN_SETUP_TOKEN;

  return {
    needsSetup: totalUsers === 0,
    setupTokenConfigured: Boolean(setupSecret && setupSecret.length >= 32),
  };
});

const bootstrapSuperadminSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(12).max(128),
  setupToken: z.string().min(32),
});

export const bootstrapSuperadminFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => bootstrapSuperadminSchema.parse(input))
  .handler(async ({ data }) => {
    const expectedToken = process.env.SUPERADMIN_SETUP_TOKEN;
    if (!expectedToken || expectedToken.length < 32) {
      throw new AuthorizationError(
        403,
        "Superadmin setup is disabled until SUPERADMIN_SETUP_TOKEN (>= 32 chars) is configured.",
      );
    }

    if (!timingSafeMatch(data.setupToken, expectedToken)) {
      throw new AuthorizationError(403, "Invalid superadmin setup token.");
    }

    const db = getDb();
    const [existingCount] = await db.select({ total: count() }).from(user);
    if (Number(existingCount?.total ?? 0) > 0) {
      throw new AuthorizationError(
        403,
        "Initial setup is locked because at least one user is already registered.",
      );
    }

    const signUpResult = await getAuth().api.signUpEmail({
      body: {
        name: data.name,
        email: data.email,
        password: data.password,
      },
    });

    const createdUserId = signUpResult?.user?.id;
    if (!createdUserId) {
      throw new Error("Failed to create superadmin user via Better Auth.");
    }

    // Atomic promotion guard: succeeds only if no other user row exists,
    // reinforced by PostgreSQL partial unique index `user_single_superadmin_idx`.
    const promoted = await db
      .update(user)
      .set({ role: "superadmin" })
      .where(
        and(
          eq(user.id, createdUserId),
          sql`NOT EXISTS (SELECT 1 FROM "user" AS u2 WHERE u2.id <> ${createdUserId})`,
        ),
      )
      .returning({
        id: user.id,
        email: user.email,
        role: user.role,
      });

    if (promoted.length === 0) {
      await db.delete(user).where(eq(user.id, createdUserId));
      throw new AuthorizationError(
        403,
        "Concurrent user registration detected; superadmin bootstrap aborted.",
      );
    }

    return {
      email: promoted[0]!.email,
      role: promoted[0]!.role,
      verificationRequired: true,
    };
  });
