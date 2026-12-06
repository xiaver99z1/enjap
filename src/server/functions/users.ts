import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { getDb, user } from "@/db";
import { updateUserGovernanceSchema } from "@/lib/validation/users";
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
        pharmacistLicenseId: user.pharmacistLicenseId,
        pharmacistLicenseVerified: user.pharmacistLicenseVerified,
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

    const normalizedLicenseId =
      data.pharmacistLicenseId === "" ? null : data.pharmacistLicenseId;

    const effectiveLicenseId =
      normalizedLicenseId !== undefined ? normalizedLicenseId : target.pharmacistLicenseId;
    const effectiveLicenseVerified =
      data.pharmacistLicenseVerified !== undefined
        ? data.pharmacistLicenseVerified
        : normalizedLicenseId === null
          ? false
          : target.pharmacistLicenseVerified;

    if (effectiveLicenseVerified === true && !effectiveLicenseId) {
      throw new AuthorizationError(
        403,
        "A pharmacist license ID is required before marking a pharmacist license as verified.",
      );
    }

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
    if (normalizedLicenseId !== undefined) {
      patch.pharmacistLicenseId = normalizedLicenseId;
      // Clearing a license ID automatically revokes license verification so no unnumbered verified pharmacist remains.
      if (normalizedLicenseId === null && data.pharmacistLicenseVerified === undefined) {
        patch.pharmacistLicenseVerified = false;
      }
    }
    if (data.pharmacistLicenseVerified !== undefined) {
      patch.pharmacistLicenseVerified = data.pharmacistLicenseVerified;
    }

    const whereConditions = [eq(user.id, target.id), ne(user.role, "superadmin")];
    if (effectiveLicenseVerified === true && normalizedLicenseId === undefined) {
      whereConditions.push(isNotNull(user.pharmacistLicenseId));
    }

    const [updated] = await db
      .update(user)
      .set(patch)
      .where(and(...whereConditions))
      .returning({
        id: user.id,
        email: user.email,
        role: user.role,
        accountStatus: user.accountStatus,
        ageVerified: user.ageVerified,
        pharmacistLicenseId: user.pharmacistLicenseId,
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
