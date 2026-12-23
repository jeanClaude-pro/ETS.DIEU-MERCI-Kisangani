import test from "node:test";
import assert from "node:assert/strict";
import { mayReload } from "./lazyPage.ts";

test("a missing screen file reloads the page once, never in a loop", () => {
  assert.equal(mayReload(null, 1_000_000), true);
  assert.equal(mayReload("990000", 1_000_000), false);
  assert.equal(mayReload("900000", 1_000_000), true);
  assert.equal(mayReload("abc", 1_000_000), true);
});
