import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import { account, getDb, user } from "@/db";
import { getAuth } from "@/lib/auth";
import {
  deliveryInfoSchema,
  profileUpdateSchema,
} from "@/lib/validation/profile";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

export interface UserProfileRecord {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  accountStatus: string;
  emailVerified: boolean;
  phoneNumber: string | null;
  phoneNumberVerified: boolean;
  deliveryAddress: string | null;
  deliveryNotes: string | null;
  latitude: number | null;
  longitude: number | null;
  hasPassword: boolean;
  ageVerified: boolean;
}

function isInvalidPasswordError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const maybeRecord = err as {
    body?: { code?: string; message?: string };
    message?: string;
    statusCode?: number;
  };
  if (maybeRecord.body?.code === "INVALID_PASSWORD") {
    return true;
  }
  const msg = (maybeRecord.body?.message ?? maybeRecord.message ?? "").toLowerCase();
  return msg.includes("invalid password");
}

export const getMyProfileFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserProfileRecord | null> => {
    const headers = getRequestHeaders();
    const [subject, session] = await Promise.all([
      getSessionSubject(headers),
      getAuth().api.getSession({ headers }),
    ]);

    if (!subject || !session?.user) {
      return null;
    }

    assertAuthorized(subject, "read", {
      type: "user",
      id: subject.id,
    });

    const db = getDb();
    const [[dbUser], [credAccount]] = await Promise.all([
      db
        .select({
          phoneNumber: user.phoneNumber,
          phoneNumberVerified: user.phoneNumberVerified,
          deliveryAddress: user.deliveryAddress,
          deliveryNotes: user.deliveryNotes,
          latitude: user.latitude,
          longitude: user.longitude,
        })
        .from(user)
        .where(eq(user.id, subject.id))
        .limit(1),
      db
        .select({ id: account.id })
        .from(account)
        .where(
          and(
            eq(account.userId, subject.id),
            eq(account.providerId, "credential"),
            isNotNull(account.password),
          ),
        )
        .limit(1),
    ]);

    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      role: subject.role,
      accountStatus: subject.accountStatus,
      emailVerified: subject.emailVerified,
      phoneNumber: dbUser?.phoneNumber ?? null,
      phoneNumberVerified: dbUser?.phoneNumberVerified ?? false,
      deliveryAddress: dbUser?.deliveryAddress ?? null,
      deliveryNotes: dbUser?.deliveryNotes ?? null,
      latitude: dbUser?.latitude ?? null,
      longitude: dbUser?.longitude ?? null,
      hasPassword: Boolean(credAccount),
      ageVerified: subject.ageVerified,
    };
  },
);

export const updateMyProfileFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => profileUpdateSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "update", {
      type: "user",
      id: subject?.id,
      status: "self_profile",
    });

    if (!subject) {
      throw new Error("Authenticated subject missing.");
    }

    const db = getDb();
    const [credAccount] = await db
      .select({ id: account.id })
      .from(account)
      .where(
        and(
          eq(account.userId, subject.id),
          eq(account.providerId, "credential"),
          isNotNull(account.password),
        ),
      )
      .limit(1);

    const auth = getAuth();

    if (credAccount) {
      if (!data.currentPassword) {
        throw new Error("Current password is required.");
      }

      try {
        await auth.api.verifyPassword({
          headers,
          body: { password: data.currentPassword },
        });
      } catch (err) {
        if (isInvalidPasswordError(err)) {
          throw new Error("Current password is incorrect.");
        }
        throw err instanceof Error
          ? err
          : new Error("Failed to verify current password.");
      }
    }

    await auth.api.updateUser({
      headers,
      body: {
        name: data.name,
        image: data.image,
      },
    });

    if (data.newPassword.length > 0) {
      if (credAccount && data.currentPassword) {
        await auth.api.changePassword({
          headers,
          body: {
            currentPassword: data.currentPassword,
            newPassword: data.newPassword,
            revokeOtherSessions: false,
          },
        });
      } else {
        await auth.api.setPassword({
          headers,
          body: {
            newPassword: data.newPassword,
          },
        });
      }
    }

    const updatedSession = await auth.api.getSession({ headers });
    return {
      name: updatedSession?.user?.name ?? data.name,
      email: updatedSession?.user?.email ?? "",
      image: updatedSession?.user?.image ?? data.image,
      hasPassword: Boolean(credAccount) || data.newPassword.length > 0,
    };
  });

export const updateDeliveryInfoFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => deliveryInfoSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "update", {
      type: "user",
      id: subject?.id,
      status: "self_profile",
    });

    if (!subject) {
      throw new Error("Authenticated subject missing.");
    }

    const db = getDb();
    if (data.phoneNumber) {
      const [conflict] = await db
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.phoneNumber, data.phoneNumber),
            ne(user.id, subject.id),
          ),
        )
        .limit(1);
      if (conflict) {
        throw new Error(
          "That mobile number is already registered to another account.",
        );
      }
    }

    const [updated] = await db
      .update(user)
      .set({
        phoneNumber: data.phoneNumber ?? null,
        deliveryAddress:
          data.deliveryAddress && data.deliveryAddress.length > 0
            ? data.deliveryAddress
            : null,
        deliveryNotes:
          data.deliveryNotes && data.deliveryNotes.length > 0
            ? data.deliveryNotes
            : null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, subject.id))
      .returning({
        phoneNumber: user.phoneNumber,
        deliveryAddress: user.deliveryAddress,
        deliveryNotes: user.deliveryNotes,
        latitude: user.latitude,
        longitude: user.longitude,
      });

    return updated;
  });
