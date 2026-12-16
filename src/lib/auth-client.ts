import {
  inferAdditionalFields,
  phoneNumberClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { AuthInstance } from "./auth";
import { resolveClientBaseUrl } from "./url";

export const authClient = createAuthClient({
  baseURL: resolveClientBaseUrl(),
  plugins: [inferAdditionalFields<AuthInstance>(), phoneNumberClient()],
});

/**
 * Synchronously clears the cached Better Auth client session atom on sign-out
 * so headers and protected layouts do not briefly render a signed-out user.
 */
export function clearClientSession(): void {
  const sessionAtom = authClient.$store.atoms.session;
  if (!sessionAtom) {
    return;
  }
  const current = sessionAtom.get();
  sessionAtom.set({
    ...current,
    data: null,
    error: null,
    isPending: false,
    isRefetching: false,
  });
}
