import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getAuth } from "@/lib/auth";
import { getSessionSubject } from "@/server/authz/session";

export const getCurrentSubjectFn = createServerFn({ method: "GET" }).handler(async () => {
  const headers = getRequestHeaders();
  return await getSessionSubject(headers);
});

export interface AdminProfileSummary {
  name: string;
  email: string;
  image: string | null;
}

export const getAdminSessionFn = createServerFn({ method: "GET" }).handler(async () => {
  const headers = getRequestHeaders();
  const [subject, session] = await Promise.all([
    getSessionSubject(headers),
    getAuth().api.getSession({ headers }),
  ]);

  if (!subject || !session?.user) {
    return null;
  }

  return {
    subject,
    profile: {
      name: session.user.name || session.user.email,
      email: session.user.email,
      image: session.user.image ?? null,
    } satisfies AdminProfileSummary,
  };
});

export interface SocialAuthProviderState {
  facebookEnabled: boolean;
  googleEnabled: boolean;
}

export const getSocialAuthProvidersFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<SocialAuthProviderState> => {
    const env = process.env;
    return {
      facebookEnabled: Boolean(
        env.FACEBOOK_CLIENT_ID?.trim() && env.FACEBOOK_CLIENT_SECRET?.trim(),
      ),
      googleEnabled: Boolean(
        env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim(),
      ),
    };
  },
);
