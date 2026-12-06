import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb, user } from "@/db";
import { AuthorizationError, assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

export const listUsersFn = createServerFn({ method: "GET" }).handler(async () => {
  const headers = getRequestHeaders();
  const subject = await getSessionSubject(headers);

  assertAuthorized(subject, "read", {
    type: "user",
    id: "directory",
  });

  const db = getDb();
  return await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      role: user.role,
      accountStatus: user.accountStatus,
      ageVerified: user.ageVerified,
      pharmacistLicenseId: user.pharmacistLicenseId,
      pharmacistLicenseVerified: user.pharmacistLicenseVerified,
      createdAt: user.createdAt,
    })
    .from(user)
    .orderBy(desc(user.createdAt));
});

const updateUserGovernanceSchema = z
  .object({
    userId: z.string().trim().min(1).max(128),
    role: z
      .enum(["customer", "pharmacist", "inventory_manager", "support", "admin"])
      .optional(),
    accountStatus: z.enum(["active", "suspended", "pending_verification"]).optional(),
    ageVerified: z.boolean().optional(),
    pharmacistLicenseId: z.string().trim().min(3).max(120).nullable().optional(),
    pharmacistLicenseVerified: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.role !== undefined ||
      value.accountStatus !== undefined ||
      value.ageVerified !== undefined ||
      value.pharmacistLicenseId !== undefined ||
      value.pharmacistLicenseVerified !== undefined,
    { message: "At least one governance field must be provided." },
  );

export const updateUserGovernanceFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => updateUserGovernanceSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const db = getDb();

    const [target] = await db
      .select({
        id: user.id,
        role: user.role,
      })
      .from(user)
      .where(eq(user.id, data.userId))
      .limit(1);

    if (!target) {
      throw new Error("Target user not found.");
    }

    assertAuthorized(subject, "update", {
      type: "user",
      id: target.id,
      ownerId: target.id,
      currentRole: target.role,
      targetRole: data.role ?? target.role,
    });

    // Partial update: only touch fields explicitly provided so concurrent edits do not overwrite each other.
    const patch: Partial<typeof user.$inferInsert> = {};
    if (data.role !== undefined) {
      patch.role = data.role;
    }
    if (data.accountStatus !== undefined) {
      patch.accountStatus = data.accountStatus;
    }
    if (data.ageVerified !== undefined) {
      patch.ageVerified = data.ageVerified;
    }
    if (data.pharmacistLicenseId !== undefined) {
      patch.pharmacistLicenseId = data.pharmacistLicenseId;
    }
    if (data.pharmacistLicenseVerified !== undefined) {
      patch.pharmacistLicenseVerified = data.pharmacistLicenseVerified;
    }

    const [updated] = await db
      .update(user)
      .set(patch)
      .where(and(eq(user.id, target.id), ne(user.role, "superadmin")))
      .returning({
        id: user.id,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
        ageVerified: user.ageVerified,
        pharmacistLicenseVerified: user.pharmacistLicenseVerified,
      });

    if (!updated) {
      throw new AuthorizationError(
        403,
        "Target user could not be updated or is protected.",
      );
    }

    return updated;
  });
