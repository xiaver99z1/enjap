const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Normalizes an application base URL so host-only values (e.g. `enjap.vercel.app`
 * or Vercel's `VERCEL_URL`) receive an explicit `https://` (or `http://` for localhost)
 * scheme and never trigger Better Auth's `Invalid base URL` error.
 */
export function normalizeAppBaseUrl(rawUrl?: string | null): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return "http://localhost:3000";
  }

  let candidate = trimmed.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(candidate)) {
    const hostPart = candidate.split("/")[0]?.split(":")[0]?.toLowerCase() ?? "";
    const protocol = LOCAL_HOSTS.has(hostPart) ? "http://" : "https://";
    candidate = `${protocol}${candidate}`;
  }

  const parsed = new URL(candidate);
  return parsed.origin;
}

export function resolveServerBaseUrl(): string {
  const raw =
    process.env.BETTER_AUTH_URL ??
    process.env.APP_URL ??
    process.env.VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.VERCEL_URL ??
    "http://localhost:3000";

  return normalizeAppBaseUrl(raw);
}

export function resolveTrustedOrigins(): string[] {
  const candidates = [
    process.env.BETTER_AUTH_URL,
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
  ];

  const origins = new Set<string>();
  for (const raw of candidates) {
    if (raw && raw.trim().length > 0) {
      origins.add(normalizeAppBaseUrl(raw));
    }
  }
  return [...origins];
}

export function resolveClientBaseUrl(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return normalizeAppBaseUrl(import.meta.env.VITE_APP_URL);
}
