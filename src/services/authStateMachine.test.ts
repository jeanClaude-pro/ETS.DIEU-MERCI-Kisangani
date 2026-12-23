import test from "node:test";
import assert from "node:assert/strict";
import { authenticationStatus } from "./authStateMachine.ts";
import type { User } from "../types/auth.ts";

const user: User = { id: "u1", username: "Jean", email: "j@example.com", role: "manager" };
test("authentication lifecycle remains coherent through repeated login/logout/login", () => {
  const status = (token: string | null, currentUser: User | null) => authenticationStatus({
    loading: false, authRequired: false, token, user: currentUser,
  });
  assert.equal(status("token-1", user), "ONLINE_AUTHENTICATED");
  assert.equal(status(null, null), "UNAUTHENTICATED");
  assert.equal(status("token-2", user), "ONLINE_AUTHENTICATED");
  assert.equal(status(null, null), "UNAUTHENTICATED");
  assert.equal(status("token-3", user), "ONLINE_AUTHENTICATED");
});

test("a rejected online session enters AUTH_REQUIRED without a stale principal", () => {
  assert.equal(authenticationStatus({ loading: false, authRequired: true, token: null, user: null }), "AUTH_REQUIRED");
});
