import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "@/lib/auth";
import { profileUpdateSchema } from "@/lib/validation/profile";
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

    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      role: subject.role,
      accountStatus: subject.accountStatus,
      emailVerified: subject.emailVerified,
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

    const auth = getAuth();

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

    await auth.api.updateUser({
      headers,
      body: {
        name: data.name,
        image: data.image,
      },
    });

    if (data.newPassword.length > 0) {
      await auth.api.changePassword({
        headers,
        body: {
          currentPassword: data.currentPassword,
          newPassword: data.newPassword,
          revokeOtherSessions: false,
        },
      });
    }

    const updatedSession = await auth.api.getSession({ headers });
    return {
      name: updatedSession?.user?.name ?? data.name,
      email: updatedSession?.user?.email ?? "",
      image: updatedSession?.user?.image ?? data.image,
    };
  });
