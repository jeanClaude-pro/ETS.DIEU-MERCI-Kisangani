import type { AuthenticationStatus, AuthState } from "../types/auth.ts";

export function authenticationStatus(state: Pick<AuthState, "loading" | "authRequired" | "token" | "user">): AuthenticationStatus {
  if (state.loading) return "INITIALIZING";
  if (state.authRequired) return "AUTH_REQUIRED";
  return state.token && state.user ? "ONLINE_AUTHENTICATED" : "UNAUTHENTICATED";
}
