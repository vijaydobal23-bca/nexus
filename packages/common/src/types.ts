export const UserRole = {
  USER: "user",
  EMPLOYEE: "employee",
  /** Shown as "Admin" in the UI. */
  MANAGER: "manager",
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

/** The authenticated principal, as carried in the access token. */
export interface AuthUser {
  id: string;
  role: UserRole;
  /** Fine-grained staff permissions (plan D8). Absent on tokens issued before they existed. */
  permissions?: string[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by authenticate(). */
      user?: AuthUser;
      /** The verified bearer token, for forwarding on service-to-service calls. */
      accessToken?: string;
      /** Set by the correlation middleware on every request. */
      correlationId?: string;
    }
  }
}
