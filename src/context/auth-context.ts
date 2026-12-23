import * as React from "react";
import type { AuthenticationStatus, AuthState, User } from "../types/auth";

export type AuthContextValue = AuthState & {
  status: AuthenticationStatus;
  activeUser: User | null;
  isAuthenticated: boolean;
  setAuth: (v: { token: string | null; user: User | null; refreshToken?: string | null; accessExpiresAt?: string | null }) => void;
  clearAuth: () => void;
};

export const AuthContext = React.createContext<AuthContextValue | undefined>(
  undefined
);
