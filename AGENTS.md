# AGENTS.md — Enjap E-Commerce AI Engineering Rules

All AI coding agents working in this repository MUST follow these rules strictly.

## 1. Project Scope & Product Verticals

Enjap is a multi-category e-commerce platform selling three regulated/distinct product types:
1. **Medicine** — OTC and prescription items (`requiresPrescription`, `ageRestricted`, `activeIngredient`, `dosage`, `expiryDate`, pharmacist verification).
2. **Office Supplies** — Standard retail & B2B/bulk office items (`sku`, `bulkTier`, `departmentEligible`).
3. **Food** — Consumables & perishables (`perishable`, `expiryDate`, `allergens`, `storageTemp`, `shippingZones`).

Every product shares a base catalog schema plus typed category attributes—never hardcode category-specific hacks inside UI components or checkout routes.

## 2. Locked Technology Stack

Do NOT introduce competing frameworks or auth/DB layers unless explicitly requested by the user:
- **App Framework**: TanStack Start (TypeScript `strict: true`, React, TanStack Router)
- **Database**: PostgreSQL hosted on **Neon** (`@neondatabase/serverless` + Drizzle ORM recommended)
- **Hosting / Runtime**: **Vercel** (stateless serverless/edge compatible; never depend on local disk writes in app code)
- **Styling**: **Tailwind CSS**
- **Authentication**: **Better Auth** (`better-auth`)
- **Authorization**: **ABAC (Attribute-Based Access Control)** layered with user **roles**

See [`docs/tech-stack.md`](./docs/tech-stack.md) for deployment and Neon pooling rules.

## 3. Authentication & ABAC Rules (Mandatory)

See [`docs/auth-and-abac.md`](./docs/auth-and-abac.md) for the full policy matrix and schema.

1. **Better Auth is the single source of truth for identity & sessions.**
   - Never roll custom JWTs, password hashing, or session cookies.
   - Mount Better Auth handler at `/api/auth/$` in TanStack Start.
   - Always resolve the current user on the server via `auth.api.getSession({ headers })`.
2. **Every protected server function, API route, and loader MUST enforce ABAC.**
   - Use a single central policy engine (`evaluatePolicy(subject, action, resource, environment)` / `assertAuthorized(...)`) — do NOT scatter ad-hoc `if (user.role === 'admin')` checks across routes.
   - Default decision is **DENY** (fail closed).
   - Client-side UI hiding is convenience only; security lives on the server.
3. **Evaluate all four ABAC dimensions where relevant:**
   - **Subject**: `id`, `role` (`customer`, `pharmacist`, `inventory_manager`, `support`, `admin`, `superadmin`), `emailVerified`, `ageVerified`, `accountStatus`, `pharmacistLicenseVerified`.
   - **Resource**: `type` (`product`, `cart`, `order`, `prescription`, `inventory`, `user`), `category` (`medicine`, `office_supplies`, `food`), `ownerId`, `requiresPrescription`, `ageRestricted`, `status`.
   - **Action**: `read`, `create`, `update`, `delete`, `purchase`, `approve_prescription`, `fulfill`, `refund`.
   - **Environment**: `shippingCountry` / `region`, `mfaVerified`, `requestTime`.
4. **Never trust client payloads for identity or pricing.**
   - Derive `userId` and `role` exclusively from the server Better Auth session.
   - Recompute line-item prices, discounts, tax, and prescription/age eligibility server-side from Neon Postgres before creating orders or payments.

## 4. Anti-Slop & Code Quality Standards

See [`docs/validation-and-forms.md`](./docs/validation-and-forms.md) for form, password UI, and input length rules.

- **Use `@tanstack/react-form` + shared `zod` schemas** for all forms (`<PasswordInput />` with show/hide eye toggle is mandatory for all password/secret inputs).
- **No speculative abstractions or dead code**: Write only what is needed for the current task.
- **No `any`, `@ts-ignore`, or `@ts-expect-error`**: Fix types properly and validate external inputs (forms, server functions, webhooks) with a schema validator (e.g., `zod`).
- **No silent error swallowing**: Never write empty `catch {}` blocks or return fake success responses on DB/auth failure.
- **No mocked security**: Never bypass Better Auth or ABAC checks with dev backdoors (`?admin=true`, hardcoded test user fallbacks in production paths).
- **Keep functions small & cohesive**: Extract shared policy helpers, DB queries, and domain validators rather than duplicating logic across medicine/office/food handlers.
- **Database safety**:
  - Use `DATABASE_URL` (pooled Neon URL) for runtime queries and `DATABASE_URL_UNPOOLED` for migrations.
  - All schema changes must go through versioned migrations; never run `DROP TABLE`, `TRUNCATE`, or destructive SQL without explicit human approval.

## 5. Sandbox & Destructive Command Guardrails

See [`docs/sandbox-security.md`](./docs/sandbox-security.md).

- **Do NOT delete files destructively** (`rm -rf`, `Remove-Item -Recurse`, `del`, `unlink`) on the host. Use safe edits, `git` status checks, or run inside the hardened Docker sandbox (`docker-compose.sandbox.yml`), where deletions are quarantined to `.sandbox-trash/`.
- **Do NOT read, log, or commit `.env` secrets** or modify `.git` history (`git push --force`, `git reset --hard`, `git clean -fd`).
- **Verify changes before reporting done**: Run typecheck, lint, and tests after edits and report exact command results honestly.
