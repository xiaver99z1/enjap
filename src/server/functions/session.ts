import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getSessionSubject } from "@/server/authz/session";

export const getCurrentSubjectFn = createServerFn({ method: "GET" }).handler(async () => {
  const headers = getRequestHeaders();
  return await getSessionSubject(headers);
});
