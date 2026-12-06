# Forms, UI Controls & Input Validation Standards

All AI coding agents and contributors working on Enjap MUST follow these form, password UI, and validation rules so client UX and server enforcement stay consistent.

## 1. Form & Validation Stack

- **Form Library**: **`@tanstack/react-form`** (`useForm`) paired with **`zod`** schemas via Standard Schema (`validators: { onSubmit: schema }`).
- **Single Source of Truth**: Define shared schemas in `src/lib/validation/` (e.g., [`src/lib/validation/auth.ts`](../src/lib/validation/auth.ts)) and reuse the exact same schema in both `@tanstack/react-form` and `createServerFn().validator(...)`.
- **HTML Input Guards**: Always bind `maxLength` on `<input>` / `<textarea>` elements directly to `FIELD_LIMITS` so browsers enforce the same upper bounds as Zod.

## 2. Password & Secret Input UI Rule (Mandatory)

- **Always use [`<PasswordInput />`](../src/components/ui/password-input.tsx)** for every password, passphrase, or secret token input (login, registration, superadmin setup, password reset/change).
- Never render a raw `<input type="password">` without an accessible show/hide eye toggle button (`aria-label`, `aria-pressed`).
- On account creation and superadmin setup forms, pair `<PasswordInput />` with [`<PasswordRequirements />`](../src/components/ui/password-requirements.tsx) so users see live validation progress.

## 3. Canonical Field Limits & Rules

| Field | Min | Max | Rules / Rationale |
| --- | --- | --- | --- |
| **Password** (sign-up / setup) | `8` | `128` | OWASP ASVS / NIST SP 800-63B & Better Auth `scrypt` upper bound (`128` chars allows long passphrases without hashing DoS). Must include at least **1 uppercase** (`A–Z`), **1 lowercase** (`a–z`), **1 number** (`0–9`), and **1 special character** (`[^A-Za-z0-9]`). Never trim passwords. |
| **Password** (sign-in) | `1` | `128` | Non-empty and bounded at `128` chars; complexity rules are enforced at creation/reset time. |
| **Full Name** | `2` | `100` | Trimmed string; bounded at `100` chars. |
| **Email** | valid email | `254` | Trimmed, lowercased, and capped at `254` characters per **RFC 5321 / RFC 5322**. |
| **Setup Token** | `32` | `256` | Trimmed secret compared with `SUPERADMIN_SETUP_TOKEN` via SHA-256 `timingSafeEqual`. |
| **Product Slug / Name / Brand** | `1–2` | `120–160` | Trimmed strings; `description` `4–2000` chars; `allergens` max `30` tags (`<= 60` chars each); `shippingZones` max `50` ISO codes (`2–3` chars). |
| **Pharmacist License ID** | `3` | `120` | Trimmed string (nullable). |

## 4. Base URL & `/setup` Route Rules

- Always set `BETTER_AUTH_URL`, `APP_URL`, and `VITE_APP_URL` with an explicit `https://` scheme in production (e.g., `https://enjap.vercel.app`). [`src/lib/url.ts`](../src/lib/url.ts) normalizes host-only values (`VERCEL_URL` / bare hostnames) as a safety net.
- `/admin/setup` MUST redirect away (`beforeLoad` → `/admin/login`) whenever a `superadmin` already exists in the database, and `bootstrapSuperadminFn` enforces the same lock server-side.
- `/admin/login` is the dedicated portal login for staff/admin/superadmin accounts; `/admin/users` is exclusive to `superadmin`.
