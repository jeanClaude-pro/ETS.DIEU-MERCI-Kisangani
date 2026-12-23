import test from "node:test";
import assert from "node:assert/strict";
import { effectiveModulesForUser, defaultModulesForRole, ALL_MODULE_IDS, permittedNavigationItems } from "./navigationConfig.ts";

test("admin always gets every module regardless of stored modulePermissions", () => {
  assert.deepEqual(effectiveModulesForUser({ role: "admin", modulePermissions: ["pos"] }), ALL_MODULE_IDS);
  assert.deepEqual(effectiveModulesForUser({ role: "admin" }), ALL_MODULE_IDS);
});

test("a user without stored modulePermissions keeps exactly today's role-based access", () => {
  const staff = effectiveModulesForUser({ role: "staff" });
  assert.deepEqual(staff, defaultModulesForRole("staff"));
  assert.ok(staff.includes("sales"));
  assert.ok(!staff.includes("pos"));
  assert.ok(!staff.includes("management"));
});

test("explicit POS access also exposes its synchronization safety companion", () => {
  assert.deepEqual(effectiveModulesForUser({ role: "staff", modulePermissions: ["pos"] }), ["pos", "sync"]);
});

test("the receipt configuration belongs to the admin role only, whatever is stored", () => {
  assert.ok(effectiveModulesForUser({ role: "admin" }).includes("receipt-settings"));
  for (const role of ["manager", "inventory_manager", "cashier_supervisor", "staff", "shareholder"] as const) {
    assert.ok(!effectiveModulesForUser({ role }).includes("receipt-settings"), role);
    assert.ok(!effectiveModulesForUser({ role, modulePermissions: ["sales", "receipt-settings"] }).includes("receipt-settings"), role);
  }
});

test("no user returns no modules", () => {
  assert.deepEqual(effectiveModulesForUser(null), []);
  assert.deepEqual(effectiveModulesForUser(undefined), []);
});

test("permission-aware navigation always exposes Home but never leaks restricted modules", () => {
  const items = permittedNavigationItems({ role: "staff", modulePermissions: ["sales"] });
  assert.deepEqual(items.map((item) => item.id), ["home", "sales"]);
  assert.equal(items.find((item) => item.id === "home")?.path, "/");
  assert.equal(items.find((item) => item.id === "sales")?.path, "/sales");
});

test("the point-of-sale module has its own route", () => {
  const items = permittedNavigationItems({ role: "cashier_supervisor", modulePermissions: ["pos"] });
  assert.equal(items.find((item) => item.id === "pos")?.path, "/new-sale");
});

test("default frontend roles mirror the server module registry", () => {
  assert.deepEqual(defaultModulesForRole("manager"), [
    "dashboard", "rate", "pos", "entry", "sortie", "products",
    "sales", "sync", "scanner", "entryhistory", "sortiehistory", "customers",
  ]);
  assert.deepEqual(defaultModulesForRole("inventory_manager"), [
    "pos", "entry", "sortie", "products", "sales", "sync", "scanner",
    "entryhistory", "sortiehistory",
  ]);
  assert.deepEqual(defaultModulesForRole("cashier_supervisor"), [
    "pos", "entry", "sortie", "sales", "sync", "scanner",
    "entryhistory", "sortiehistory", "customers",
  ]);
  assert.deepEqual(defaultModulesForRole("staff"), ["sales", "scanner"]);
});

test("a shareholder consults one region's history and reports, never operations", () => {
  assert.deepEqual(defaultModulesForRole("shareholder"), ["dashboard", "products", "sales", "entryhistory", "sortiehistory", "reports"]);
  assert.deepEqual(effectiveModulesForUser({ role: "shareholder", modulePermissions: ["pos", "sales", "management"] }), ["sales"]);
});
