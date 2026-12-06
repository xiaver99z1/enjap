import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { AuthInstance } from "./auth";
import { resolveClientBaseUrl } from "./url";

export const authClient = createAuthClient({
  baseURL: resolveClientBaseUrl(),
  plugins: [inferAdditionalFields<AuthInstance>()],
});
