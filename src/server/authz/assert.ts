import { evaluatePolicy, type Action, type Environment, type Resource, type Subject } from "./policy";

export class AuthorizationError extends Error {
  readonly statusCode: 401 | 403;

  constructor(statusCode: 401 | 403, message: string) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
  }
}

/**
 * Enforces ABAC authorization and fails closed with 401 (unauthenticated) or 403 (forbidden).
 */
export function assertAuthorized(
  subject: Subject | null,
  action: Action,
  resource: Resource,
  environment: Environment = {},
): void {
  if (!subject) {
    const publicDecision = evaluatePolicy(null, action, resource, environment);
    if (publicDecision.allowed) {
      return;
    }
    throw new AuthorizationError(401, publicDecision.reason);
  }

  const decision = evaluatePolicy(subject, action, resource, environment);
  if (!decision.allowed) {
    throw new AuthorizationError(403, decision.reason);
  }
}
