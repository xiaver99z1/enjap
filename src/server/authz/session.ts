import { getAuth } from "@/lib/auth";
import type { AccountStatus, Role, Subject } from "./policy";

const VALID_ROLES = new Set<Role>([
  "customer",
  "rider",
  "pharmacist",
  "inventory_manager",
  "support",
  "admin",
  "superadmin",
]);

const VALID_STATUSES = new Set<AccountStatus>([
  "active",
  "suspended",
  "pending_verification",
]);

function parseRole(raw: unknown): Role {
  if (typeof raw === "string" && VALID_ROLES.has(raw as Role)) {
    return raw as Role;
  }
  return "customer";
}

function parseAccountStatus(raw: unknown): AccountStatus {
  if (typeof raw === "string" && VALID_STATUSES.has(raw as AccountStatus)) {
    return raw as AccountStatus;
  }
  return "pending_verification";
}

/**
 * Resolves the authenticated ABAC Subject from Better Auth session cookies/headers.
 * Returns null for unauthenticated requests; never trusts client-supplied identity fields.
 */
export async function getSessionSubject(headers: Headers): Promise<Subject | null> {
  const session = await getAuth().api.getSession({ headers });
  if (!session?.user) {
    return null;
  }

  const user = session.user as Record<string, unknown>;
  if (typeof user.id !== "string" || user.id.length === 0) {
    return null;
  }

  return {
    id: user.id,
    role: parseRole(user.role),
    accountStatus: parseAccountStatus(user.accountStatus),
    emailVerified: user.emailVerified === true,
    phoneNumberVerified: user.phoneNumberVerified === true,
    ageVerified: user.ageVerified === true,
    pharmacistLicenseVerified: user.pharmacistLicenseVerified === true,
    mfaVerified: false,
  };
}
