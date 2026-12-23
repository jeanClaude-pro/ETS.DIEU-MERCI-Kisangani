import test from "node:test";
import assert from "node:assert/strict";
import { nextThemeChoice, resolveTheme, themeFrom } from "./theme.ts";

test("the device decides unless the person chose a theme", () => {
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("an unknown stored value follows the device", () => {
  for (const value of [null, "", "blue", 3]) assert.equal(themeFrom(value), "system");
});

test("the button goes through the three choices", () => {
  assert.deepEqual([nextThemeChoice("system"), nextThemeChoice("light"), nextThemeChoice("dark")], ["light", "dark", "system"]);
});
