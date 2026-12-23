export type Role = "admin" | "manager" | "inventory_manager" | "cashier_supervisor" | "staff" | "shareholder";
/** "all" = both regions; Bbbb = Butembo only; Cnnn = China only. */
export type RegionScope = "all" | "Bbbb" | "Cnnn";
export type AccountStatus = "pending" | "active" | "suspended" | "rejected";

export interface User {
  id: string;
  username: string;
  email: string;
  role: Role;
  regionScope?: RegionScope;
  status?: AccountStatus;
  isActive?: boolean;
  modulePermissions?: string[];
  approvedBy?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthState {
  token: string | null;
  user: User | null;
  loading: boolean;
  authRequired: boolean;
  // True once this session's role/status/permissions have been confirmed
  // against the server (not just read from localStorage). False while
  // a stored session the server has not checked yet.
  verified: boolean;
}

// Kept for the device-local PIN compatibility path. The current UI is
// online-first, but existing authorized tills may still hold this shape.
export interface OfflineSession {
  userId: string;
  username: string;
  role: Role;
  modules: string[];
  issuedAt: string;
  expiresAt: string;
}

export type AuthenticationStatus =
  | "INITIALIZING"
  | "ONLINE_AUTHENTICATED"
  | "UNAUTHENTICATED"
  | "AUTH_REQUIRED";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface LoginResponse {
  user: User;
  /** Access token, valid 15 minutes and renewed silently. */
  token: string;
  /** Single-use token that renews the access token while the user is active. */
  refreshToken?: string;
  accessExpiresAt?: string;
}
