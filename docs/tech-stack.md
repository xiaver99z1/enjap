# Tech Stack & Deployment Architecture

## Stack Summary

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | **TanStack Start** | Full-stack React + TypeScript (`strict: true`), file-based routing, `createServerFn` RPCs |
| Styling | **Tailwind CSS** | Utility-first styling, accessible design tokens |
| Database | **Neon (PostgreSQL)** | Serverless Postgres with connection pooling + branching |
| Auth | **Better Auth** | Session management, email/password + optional OAuth, custom user attributes |
| AuthZ | **ABAC + Roles** | Centralized policy engine combining roles and domain attributes |
| Hosting | **Vercel** | Serverless / Edge deployment; stateless runtime |

## Neon + Vercel Rules

1. **Connection Strings**:
   - `DATABASE_URL`: Neon **pooled** (`-pooler`) URL for TanStack Start runtime queries on Vercel serverless functions.
   - `DATABASE_URL_UNPOOLED`: Neon **direct** URL for schema migrations and Drizzle/CLI tools only.
   - Always enforce `?sslmode=require`.
2. **Serverless Hygiene**:
   - Never rely on local filesystem state (`/tmp` or project directory) for uploaded files (such as prescription documents), session state, or product images. Use object storage (e.g., Vercel Blob or S3-compatible bucket) with signed URLs.
   - Keep server function bundles small and avoid heavy Node-only native addons that break Vercel serverless builds.
3. **Environment Variables**:
   - Store secrets in `.env` locally (gitignored) and Vercel Project Environment Variables in production/preview.
   - Keep `.env.example` synchronized whenever a new environment variable is introduced.

## Domain Data Modeling (3 Verticals)

Recommended normalized structure in PostgreSQL:
- `products`: shared fields (`id`, `slug`, `name`, `description`, `category` enum `['medicine', 'office_supplies', 'food']`, `priceCents`, `stockQty`, `isActive`, `createdAt`, `updatedAt`).
- Category detail tables (1:1 with `products` or validated JSONB + constraints):
  - `medicine_details`: `productId`, `requiresPrescription`, `ageRestricted`, `minAge`, `activeIngredient`, `dosageForm`, `strength`, `expiryDate`, `controlledSchedule`.
  - `food_details`: `productId`, `perishable`, `expiryDate`, `allergens`, `storageRequirement` (`ambient` | `chilled` | `frozen`), `nutritionFacts`.
  - `office_supply_details`: `productId`, `brand`, `unitPackSize`, `bulkEligible`, `minBulkQty`.
- `prescriptions`: `id`, `userId`, `documentKey`, `status` (`pending` | `approved` | `rejected` | `expired`), `reviewedBy`, `reviewedAt`, `expiresAt`.
- `orders` & `order_items`: immutable snapshot of `unitPriceCents`, `category`, and prescription reference at checkout time.
