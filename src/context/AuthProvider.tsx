"use client";
import * as React from "react";
import type { AuthState, User } from "../types/auth";
import { AuthContext } from "./auth-context";
import { fetchMe, HttpError, NetworkError } from "../services/authService";
import { authenticationStatus } from "../services/authStateMachine";
import { clearSessionTokens, revokeSession, storeSessionTokens } from "../services/session";
import { LAST_ACTIVITY_STORAGE_KEY } from "../services/idleTimer";

// A new session starts its inactivity clock now (IdleLogout resumes from
// this value, so it must never be left over from an earlier session).
function startActivityClock() {
  try { localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(Date.now())); } catch { /* storage unavailable */ }
}

export const AuthProvider: React.FC<React.PropsWithChildren> = ({
  children,
}) => {
  const [state, setState] = React.useState<AuthState>({
    token: null,
    user: null,
    loading: true,
    authRequired: false,
    verified: false,
  });

  // Boot from the stored session; the server re-checks it just below.
  React.useEffect(() => {
    const token = localStorage.getItem("token");
    const userRaw = localStorage.getItem("user");

    if (!token) {
      setState({ token: null, user: null, loading: false, authRequired: false, verified: false });
      return;
    }

    let user: User | null = null;
    try { user = userRaw ? JSON.parse(userRaw) as User : null; } catch { localStorage.removeItem("user"); }
    if (!user) {
      clearSessionTokens();
      setState({ token: null, user: null, loading: false, authRequired: false, verified: false });
      return;
    }
    setState({ token, user, loading: false, authRequired: false, verified: false });

    // The cached user is only a fast first paint. Refresh role/status/module
    // permissions from the server so a change an admin made elsewhere (or an
    // expired/invalid token) takes effect instead of trusting stale storage.
    const revalidate = () => fetchMe()
      .then((fresh) => {
        localStorage.setItem("user", JSON.stringify(fresh));
        setState((s) => ({ ...s, user: fresh, verified: true }));
      })
      .catch((error) => {
        // A genuine 401/invalid-token response means this session really is
        // no longer valid — clear it, exactly as before. A NetworkError
        // means the app simply couldn't reach the server right now: the
        // session is kept and checked again when the connection returns.
        if (error instanceof NetworkError || !(error instanceof HttpError) || ![401, 403].includes(error.status)) {
          setState((s) => ({ ...s, verified: false }));
          return;
        }
        clearSessionTokens();
        localStorage.removeItem("user");
        setState({ token: null, user: null, loading: false, authRequired: true, verified: false });
      });
    void revalidate();
    const handleBackendOnline = () => { void revalidate(); };
    window.addEventListener("backend-online", handleBackendOnline);
    return () => window.removeEventListener("backend-online", handleBackendOnline);
  }, []);

  const setAuth = React.useCallback(
    ({ token, user, refreshToken, accessExpiresAt }: { token: string | null; user: User | null; refreshToken?: string | null; accessExpiresAt?: string | null }) => {
      if (token) {
        storeSessionTokens({ token, refreshToken: refreshToken ?? null, accessExpiresAt: accessExpiresAt ?? null });
        startActivityClock();
      } else {
        clearSessionTokens();
      }

      if (user) localStorage.setItem("user", JSON.stringify(user));
      else localStorage.removeItem("user");

      setState((s) => ({ ...s, token, user, loading: false, authRequired: false, verified: true }));
    },
    []
  );

  const clearAuth = React.useCallback(() => {
    // Revokes the refresh token on the server so this session can't be
    // renewed from a copy, then forgets every local credential.
    revokeSession();
    localStorage.removeItem("user");
    setState({ token: null, user: null, loading: false, authRequired: false, verified: false });
  }, []);

  React.useEffect(() => {
    const requireAuthentication = () => {
      clearSessionTokens();
      localStorage.removeItem("user");
        setState({ token: null, user: null, loading: false, authRequired: true, verified: false });
    };
    // A silent renewal brings the user's current role, status and
    // permissions. The new token itself is NOT pushed into React state:
    // that would re-run every effect keyed on it (refetching each page every
    // renewal). Requests always go out with the current stored token — the
    // session keeper substitutes it for any older one a component captured.
    const renewed = (event: Event) => {
      const fresh = (event as CustomEvent<{ token: string; user?: User }>).detail?.user;
      if (!fresh) return;
      setState((s) => (s.token && JSON.stringify(s.user) !== JSON.stringify(fresh) ? { ...s, user: fresh, verified: true } : s));
    };
    window.addEventListener("auth-required", requireAuthentication);
    window.addEventListener("session-renewed", renewed);
    return () => {
      window.removeEventListener("auth-required", requireAuthentication);
      window.removeEventListener("session-renewed", renewed);
    };
  }, []);

  const activeUser = state.token ? state.user : null;
  const status = authenticationStatus(state);
  const value = {
    ...state,
    status,
    activeUser,
    isAuthenticated: status === "ONLINE_AUTHENTICATED",
    setAuth,
    clearAuth,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider;
