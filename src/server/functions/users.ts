import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { desc, eq } from "drizzle-orm";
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

const updateUserGovernanceSchema = z.object({
  userId: z.string().min(1),
  role: z
    .enum(["customer", "pharmacist", "inventory_manager", "support", "admin"])
    .optional(),
  accountStatus: z.enum(["active", "suspended", "pending_verification"]).optional(),
  ageVerified: z.boolean().optional(),
  pharmacistLicenseId: z.string().max(120).nullable().optional(),
  pharmacistLicenseVerified: z.boolean().optional(),
});

export const updateUserGovernanceFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => updateUserGovernanceSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const db = getDb();

    const [target] = await db
      .select()
      .from(user)
      .where(eq(user.id, data.userId))
      .limit(1);

    if (!target) {
      throw new Error("Target user not found.");
    }

    if (target.role === "superadmin") {
      throw new AuthorizationError(
        403,
        "The superadmin account cannot be modified via user governance updates.",
      );
    }

    assertAuthorized(subject, "update", {
      type: "user",
      id: target.id,
      ownerId: target.id,
      targetRole: data.role ?? target.role,
    });

    const [updated] = await db
      .update(user)
      .set({
        role: data.role ?? target.role,
        accountStatus: data.accountStatus ?? target.accountStatus,
        ageVerified: data.ageVerified ?? target.ageVerified,
        pharmacistLicenseId:
          data.pharmacistLicenseId !== undefined
            ? data.pharmacistLicenseId
            : target.pharmacistLicenseId,
        pharmacistLicenseVerified:
          data.pharmacistLicenseVerified ?? target.pharmacistLicenseVerified,
      })
      .where(eq(user.id, target.id))
      .returning({
        id: user.id,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
        ageVerified: user.ageVerified,
        pharmacistLicenseVerified: user.pharmacistLicenseVerified,
      });

    return updated;
  });
