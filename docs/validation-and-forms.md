# Forms, UI Controls & Input Validation Standards

All AI coding agents and contributors working on Enjap MUST follow these form, password UI, and validation rules so client UX and server enforcement stay consistent.

## 1. Form & Validation Stack

- **Form Library**: **`@tanstack/react-form`** (`useForm`) paired with **`zod`** schemas via Standard Schema (`validators: { onSubmit: schema }`).
- **Single Source of Truth**: Define shared schemas in `src/lib/validation/` (e.g., [`src/lib/validation/auth.ts`](../src/lib/validation/auth.ts)) and reuse the exact same schema in both `@tanstack/react-form` and `createServerFn().validator(...)`.
- **Inline Validation Over Counter Clutter**: Do **not** render `0/max` character counter badges next to labels, and do **not** silently block typing with HTML `maxLength` on user-facing forms; instead, bind live `onChange` / `onBlur` / `onSubmit` Zod validators in `@tanstack/react-form` so users see an explicit validation error message whenever they exceed a field's maximum character limit or enter invalid characters.
- **Clean, Normal User-Facing Copy**: Keep labels, placeholders, headers, and footers normal and concise. Never expose internal environment variable names (`SUPERADMIN_SETUP_TOKEN`, `.env`), database/auth library names, or implementation details in public UI placeholders or helper text.

## 2. Password & Secret Input UI Rule (Mandatory)

- **Always use [`<PasswordInput />`](../src/components/ui/password-input.tsx)** for every password, passphrase, or secret token input (login, registration, superadmin setup, password reset/change).
- Never render a raw `<input type="password">` without an accessible show/hide eye toggle button (`aria-label`, `aria-pressed`).
- On account creation and superadmin setup forms, pair `<PasswordInput />` with [`<PasswordRequirements />`](../src/components/ui/password-requirements.tsx) so users see live validation progress.

## 3. Canonical Field Limits & Rules

| Field | Min | Max | Rules / Rationale |
| --- | --- | --- | --- |
| **Password** (sign-up / setup) | `8` | `128` | OWASP ASVS / NIST SP 800-63B & Better Auth `scrypt` upper bound (`128` chars allows long passphrases without hashing DoS). Must include at least **1 uppercase** (`A–Z`), **1 lowercase** (`a–z`), **1 number** (`0–9`), and **1 special character** (`[^A-Za-z0-9]`). Never trim passwords. |
| **Password** (sign-in) | `1` | `128` | Non-empty and bounded at `128` chars; complexity rules are enforced at creation/reset time. |
| **Full Name** | `2` | `100` | Trimmed string; bounded at `100` chars; Unicode letters, spaces, hyphens, apostrophes, and periods only (**no digits/numbers**). |
| **Email** | valid email | `254` | Trimmed, lowercased, and capped at `254` characters per **RFC 5321 / RFC 5322**. |
| **Setup Token** | `32` | `256` | Trimmed secret compared with `SUPERADMIN_SETUP_TOKEN` via SHA-256 `timingSafeEqual`. |
| **Product Slug / Name / Brand** | `1–2` | `120–160` | Trimmed strings; `description` `4–2000` chars; `allergens` max `30` tags (`<= 60` chars each); `shippingZones` max `50` ISO codes (`2–3` chars). |
| **Pharmacist License ID** | `3` | `120` | Trimmed string (nullable). |

## 4. Base URL & `/setup` Route Rules

- Always set `BETTER_AUTH_URL`, `APP_URL`, and `VITE_APP_URL` with an explicit `https://` scheme in production (e.g., `https://enjap.vercel.app`). [`src/lib/url.ts`](../src/lib/url.ts) normalizes host-only values (`VERCEL_URL` / bare hostnames) as a safety net.
- `/admin/setup` MUST redirect away (`beforeLoad` → `/admin/login`) whenever a `superadmin` already exists in the database, and `bootstrapSuperadminFn` enforces the same lock server-side.
- `/admin/login` is the dedicated portal login for staff/admin/superadmin accounts; `/admin/users` is exclusive to `superadmin`.

## 5. Mobile Responsiveness & Accessibility Standards

- **No Horizontal Overflow**: Use responsive grids (`grid-cols-1 sm:grid-cols-2 ...`), `min-w-0` on flex children, and responsive card lists (`sm:hidden`) for multi-column admin tables on narrow mobile viewports.
- **Touch Targets & Popovers**: Interactive buttons and nav links use at least `40px` (`min-h-[40px]` / `h-10`) height on mobile. Dropdowns/popovers bound width with `max-w-[calc(100vw-1.5rem)]` and close on `Escape` and outside click.
- **Responsive Admin Branding**: Desktop (`md+`) displays the logo in the `#028187` sidebar header without duplicating it in the topnav; mobile (`< md`) moves the logo into the topnav alongside the hamburger drawer toggle.
