import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, count, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { getDb, orders, user, withDbTransaction } from "@/db";
import { getAuth } from "@/lib/auth";
import {
  createStaffUserSchema,
  updateUserGovernanceSchema,
} from "@/lib/validation/users";
import { AuthorizationError, assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

export interface DirectoryUserRecord {
  id: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  emailVerified: boolean;
  phoneNumberVerified: boolean;
  role:
    | "customer"
    | "rider"
    | "pharmacist"
    | "inventory_manager"
    | "support"
    | "admin"
    | "superadmin";
  accountStatus: "active" | "suspended" | "pending_verification";
  deliveryAddress: string | null;
  deliveryNotes: string | null;
  ageVerified: boolean;
  pharmacistLicenseId: string | null;
  pharmacistLicenseVerified: boolean;
  orderCount: number;
  settledSpentCents: number;
  totalOrderValueCents: number;
  deliveryCount: number;
  createdAt: Date;
}

async function fetchDirectoryUsers(
  kind: "staff" | "customer" | "all",
): Promise<DirectoryUserRecord[]> {
  const headers = getRequestHeaders();
  const subject = await getSessionSubject(headers);

  assertAuthorized(subject, "read", {
    type: "user",
    id: "directory",
  });

  const db = getDb();
  const baseQuery = db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      phoneNumber: user.phoneNumber,
      emailVerified: user.emailVerified,
      phoneNumberVerified: user.phoneNumberVerified,
      role: user.role,
      accountStatus: user.accountStatus,
      deliveryAddress: user.deliveryAddress,
      deliveryNotes: user.deliveryNotes,
      ageVerified: user.ageVerified,
      pharmacistLicenseId: user.pharmacistLicenseId,
      pharmacistLicenseVerified: user.pharmacistLicenseVerified,
      createdAt: user.createdAt,
    })
    .from(user);

  const rows =
    kind === "staff"
      ? await baseQuery
          .where(ne(user.role, "customer"))
          .orderBy(desc(user.createdAt))
      : kind === "customer"
        ? await baseQuery
            .where(eq(user.role, "customer"))
            .orderBy(desc(user.createdAt))
        : await baseQuery.orderBy(desc(user.createdAt));

  if (rows.length === 0) {
    return [];
  }

  const userIds = rows.map((r) => r.id);
  const [customerAggs, riderAggs] = await Promise.all([
    db
      .select({
        userId: orders.userId,
        orderCount: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} NOT IN ('cancelled', 'refunded') THEN 1 ELSE 0 END), 0)`,
        totalOrderValueCents: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} NOT IN ('cancelled', 'refunded') THEN ${orders.totalCents} ELSE 0 END), 0)`,
        settledSpentCents: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} IN ('paid', 'delivered', 'fulfilled') THEN ${orders.totalCents} ELSE 0 END), 0)`,
      })
      .from(orders)
      .where(inArray(orders.userId, userIds))
      .groupBy(orders.userId),
    db
      .select({
        riderId: orders.riderId,
        deliveryCount: count(orders.id),
      })
      .from(orders)
      .where(inArray(orders.riderId, userIds))
      .groupBy(orders.riderId),
  ]);

  const customerMap = new Map(
    customerAggs.map((row) => [
      row.userId,
      {
        orderCount: Number(row.orderCount ?? 0),
        totalOrderValueCents: Number(row.totalOrderValueCents ?? 0),
        settledSpentCents: Number(row.settledSpentCents ?? 0),
      },
    ]),
  );
  const riderMap = new Map(
    riderAggs
      .filter((row): row is { riderId: string; deliveryCount: number } =>
        Boolean(row.riderId),
      )
      .map((row) => [row.riderId, Number(row.deliveryCount ?? 0)]),
  );

  return rows.map((r) => {
    const custStats = customerMap.get(r.id);
    return {
      ...r,
      orderCount: custStats?.orderCount ?? 0,
      settledSpentCents: custStats?.settledSpentCents ?? 0,
      totalOrderValueCents: custStats?.totalOrderValueCents ?? 0,
      deliveryCount: riderMap.get(r.id) ?? 0,
    };
  });
}

export const listUsersFn = createServerFn({ method: "GET" }).handler(async () =>
  fetchDirectoryUsers("staff"),
);

export const listCustomersFn = createServerFn({ method: "GET" }).handler(
  async () => fetchDirectoryUsers("customer"),
);

export const createStaffUserFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => createStaffUserSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "create", {
      type: "user",
      targetRole: data.role,
    });

    const db = getDb();
    const [existingByEmail] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, data.email))
      .limit(1);
    if (existingByEmail) {
      throw new Error(`An account with email '${data.email}' already exists.`);
    }

    if (data.phoneNumber) {
      const [existingByPhone] = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.phoneNumber, data.phoneNumber))
        .limit(1);
      if (existingByPhone) {
        throw new Error(
          `Mobile number '${data.phoneNumber}' is already registered.`,
        );
      }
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
      throw new Error("Failed to create user account.");
    }

    try {
      const [updated] = await db
        .update(user)
        .set({
          role: data.role,
          accountStatus: "active",
          phoneNumber: data.phoneNumber,
          phoneNumberVerified: false,
          updatedAt: new Date(),
        })
        .where(eq(user.id, createdUserId))
        .returning({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          phoneNumber: user.phoneNumber,
          accountStatus: user.accountStatus,
        });

      if (!updated) {
        throw new Error("Created user row was not found.");
      }
      return updated;
    } catch (err) {
      await db.delete(user).where(eq(user.id, createdUserId));
      throw err;
    }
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

    const updated = await withDbTransaction(async (tx) => {
      const [savedUser] = await tx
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

      if (!savedUser) {
        throw new AuthorizationError(
          403,
          "Target user could not be updated or is protected.",
        );
      }

      const riderLostAuthority =
        target.role === "rider" &&
        (savedUser.role !== "rider" || savedUser.accountStatus !== "active");

      if (riderLostAuthority) {
        // Release unclaimed-pickup orders (`going_to_store`) back to pending queue when rider is suspended or reassigned.
        await tx
          .update(orders)
          .set({
            riderId: null,
            riderAssignedAt: null,
            status: "pending",
            updatedAt: new Date(),
          })
          .where(
            and(eq(orders.riderId, target.id), eq(orders.status, "going_to_store")),
          );
      }

      return savedUser;
    });

    return updated;
  });
