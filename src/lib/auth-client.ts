import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { AuthInstance } from "./auth";

export const authClient = createAuthClient({
  baseURL:
    typeof window !== "undefined"
      ? window.location.origin
      : (import.meta.env.VITE_APP_URL ?? "http://localhost:3000"),
  plugins: [inferAdditionalFields<AuthInstance>()],
});
