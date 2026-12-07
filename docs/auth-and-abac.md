# Authentication (Better Auth) & Authorization (ABAC + Roles)

## 1. Better Auth Setup Guidelines

- Use `better-auth` with the PostgreSQL / Drizzle adapter connected to Neon.
- Configure `BETTER_AUTH_SECRET` (>= 32 chars) and `BETTER_AUTH_URL`.
- Extend the Better Auth `user` model with `additionalFields` required by ABAC:
  - `role`: `"customer" | "pharmacist" | "inventory_manager" | "support" | "admin" | "superadmin"` (default `"customer"`, `input: false` so users cannot self-assign roles during sign-up!)
  - `accountStatus`: `"active" | "suspended" | "pending_verification"` (default `"active"`, `input: false`)
  - `ageVerified`: `boolean` (default `false`, `input: false`)
  - `pharmacistLicenseId`: `string | null` (`input: false`)
  - `pharmacistLicenseVerified`: `boolean` (default `false`, `input: false`)
- Enable Better Auth email verification (`emailAndPassword.requireEmailVerification: true`, `emailVerification.sendOnSignUp: true`, `autoSignInAfterVerification: true`).
- Initial `superadmin` bootstrap (`/admin/setup`): allowed ONLY when `0` `superadmin` users exist in `user`, gated by `SUPERADMIN_SETUP_TOKEN` (timing-safe comparison), and guarded at the PostgreSQL layer by a partial unique index (`user_single_superadmin_idx`) allowing at most one `superadmin`.
- Staff/Admin login portal: `/admin/login` (rejects `"customer"` accounts); Superadmin-exclusive user management: `/admin/users`.
- Expose the catch-all API route in TanStack Start at `src/routes/api/auth/$.ts`.
- Never trust `role` or `userId` submitted from the client; always read from `auth.api.getSession({ headers })`.

## 2. ABAC Policy Model (Role-Aware Attribute-Based Access Control)

Authorization is evaluated by a single pure policy module (e.g., `src/server/authz/policy.ts`) with **default-deny** semantics:

```ts
export type Role =
  | "customer"
  | "pharmacist"
  | "inventory_manager"
  | "support"
  | "admin"
  | "superadmin";

export type ProductCategory = "medicine" | "office_supplies" | "food";

export type Action =
  | "read"
  | "create"
  | "update"
  | "delete"
  | "purchase"
  | "approve_prescription"
  | "fulfill"
  | "refund";

export interface Subject {
  id: string;
  role: Role;
  accountStatus: "active" | "suspended" | "pending_verification";
  emailVerified: boolean;
  ageVerified: boolean;
  pharmacistLicenseVerified: boolean;
  mfaVerified?: boolean;
}

export interface Resource {
  type: "product" | "cart" | "order" | "prescription" | "inventory" | "user" | "site_settings";
  id?: string;
  ownerId?: string;
  targetRole?: Role;
  category?: ProductCategory;
  requiresPrescription?: boolean;
  ageRestricted?: boolean;
  perishable?: boolean;
  isExpired?: boolean;
  status?: string;
  prescriptionApproved?: boolean;
}

export interface Environment {
  shippingCountry?: string;
  now?: Date;
}
```

### Core Policy Rules

1. **Global Account & Email Verification Gate**:
   - Any subject with `accountStatus !== "active"` or `emailVerified !== true` is denied all mutating, purchasing, and privileged read actions.
2. **Catalog Read (`product:read`)**:
   - Public for active catalog items, except controlled/restricted metadata visible only to `pharmacist`, `inventory_manager`, `admin`, or `superadmin`.
3. **Purchasing (`product:purchase` / `order:create`)**:
   - `office_supplies`: Allowed for any active, email-verified authenticated user when stock is available.
   - `food`: Denied if `isExpired === true`. If `perishable === true`, requires supported local `shippingCountry`/zone.
   - `medicine`:
     - Denied if `isExpired === true`.
     - If `ageRestricted === true`, requires `subject.ageVerified === true`.
     - If `requiresPrescription === true`, requires a valid, non-expired `prescriptionApproved === true` record owned by `subject.id`.
4. **Medicine & Prescription Governance**:
   - `prescription:approve_prescription` (or reject): Allowed ONLY when `subject.role === "pharmacist"` **AND** `subject.pharmacistLicenseVerified === true`. Neither `admin` nor `superadmin` can approve medical prescriptions without verified pharmacist credentials (separation of duties).
   - `product:create` / `product:update` for `category === "medicine"`: Allowed for `pharmacist` (verified), `admin`, or `superadmin`.
5. **Inventory & Catalog Management**:
   - `inventory:update` / `product:create` / `product:update` for `office_supplies` and `food`: Allowed for `inventory_manager`, `admin`, or `superadmin`.
   - `product:delete`: Soft-archive (`isActive = false`) preferred; hard delete restricted to `admin` or `superadmin` with `mfaVerified === true` and zero order history.
6. **Orders & Refunds**:
   - `order:read`: Allowed if `resource.ownerId === subject.id` OR `subject.role` in `["support", "pharmacist", "inventory_manager", "admin", "superadmin"]`.
   - `order:fulfill`: Allowed for `inventory_manager`, `admin`, or `superadmin`; orders containing prescription medicine additionally require `prescriptionApproved === true` and pharmacist sign-off.
   - `order:refund`: Allowed for `support`, `admin`, or `superadmin`.
7. **User Governance (`user:read` / `user:update` — Superadmin Exclusive)**:
   - Only active, email-verified `superadmin` may read the user directory / other users' profiles and assign user roles (`customer`, `pharmacist`, `inventory_manager`, `support`, `admin`) or ABAC attributes (`accountStatus`, `ageVerified`, `pharmacistLicenseId`, `pharmacistLicenseVerified`), and cannot demote/suspend themselves or promote a second `superadmin`.
   - All other roles (including `admin` and `support`) are denied `user:read` for other users/directory and denied `user:update` (they may only read their own profile).
8. **Site Branding CMS (`site_settings:read` / `site_settings:update` — `/admin/branding`)**:
   - `site_settings:read` is public so the root shell, header, favicon, `/admin/login`, and `/admin/setup` can render active branding.
   - `site_settings:update` is restricted to active, email-verified `admin` or `superadmin`.

## 3. Enforcement Pattern in TanStack Start

Every `createServerFn` or server route handler must:
1. Fetch the Better Auth session from request headers.
2. Load the target resource record (and relevant attributes like `category`, `requiresPrescription`, `ownerId`) from Neon Postgres.
3. Call `assertAuthorized(subject, action, resource, environment)` which throws a `403 Forbidden` (or `401 Unauthorized` when unauthenticated) before any mutation occurs.
4. Write unit tests covering both **allow** and **deny** paths for every rule in the policy matrix.
