import "fake-indexeddb/auto";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { localDb } from "../../lib/localDb.ts";
import { DEFAULT_RECEIPT_CONTENT, resolveLines, type ReceiptContent } from "./model.ts";
import { cacheReceiptConfig, currentBranding, currentReceiptVersion, refreshReceiptConfig, type ReceiptBranding } from "./store.ts";

const requests: string[] = [];
let answer: (url: string) => unknown = () => null;
globalThis.localStorage = { getItem: () => "jeton" } as unknown as Storage;
globalThis.fetch = (async (url: string) => {
  requests.push(url);
  const body = answer(url);
  if (!body) throw new TypeError("offline");
  return { ok: true, status: 200, json: async () => structuredClone(body) };
}) as unknown as typeof fetch;

const LOGO = { id: "a".repeat(24), dataUrl: "data:image/png;base64,iVBORw0KGgo=" };
function payload(version: number, phone: string, extra: Record<string, unknown> = {}) {
  const content: ReceiptContent = structuredClone(DEFAULT_RECEIPT_CONTENT);
  content.header.find((row) => row.id === "phone")!.value = phone;
  return { version, effectiveFrom: `2026-0${version}-01T00:00:00.000Z`, audience: "all", content, logos: [LOGO], ...extra };
}
const phoneOf = (branding: ReceiptBranding) => resolveLines(branding.content, branding.scope).header.find((row) => row.id === "phone")!.value;

beforeEach(async () => {
  requests.length = 0;
  answer = () => null;
  await Promise.all([localDb.receiptConfigs.clear(), localDb.receiptLogos.clear(), localDb.syncMeta.clear()]);
});

test("a device that never received a configuration prints the original receipt", async () => {
  assert.equal(await currentReceiptVersion(), 1);
  const branding = await currentBranding("Bbbb");
  assert.equal(phoneOf(branding), "+243 839 336 794");
  assert.equal(branding.scope, "Bbbb");
});

test("refresh downloads once, then only asks whether something changed", async () => {
  answer = () => payload(2, "+243 222 222 222");
  await Promise.all([refreshReceiptConfig(), refreshReceiptConfig()]);
  assert.equal(requests.length, 1);
  assert.equal(await currentReceiptVersion(), 2);
  answer = () => ({ version: 2, unchanged: true });
  await refreshReceiptConfig();
  assert.match(requests[1], /\/current\?known=2&audience=all$/);
  answer = () => payload(3, "+243 333 333 333");
  await refreshReceiptConfig();
  assert.equal(await currentReceiptVersion(), 3);
});

test("without an answer the last configuration stays available, with its logo", async () => {
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  await assert.rejects(() => refreshReceiptConfig());
  const branding = await currentBranding("general");
  assert.equal(phoneOf(branding), "+243 222 222 222");
  assert.equal(branding.logos[LOGO.id], LOGO.dataUrl);
});

test("a version published on another till is used for the very next print", async () => {
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  answer = () => payload(3, "+243 333 333 333");
  assert.equal(phoneOf(await currentBranding("general")), "+243 333 333 333");
  assert.match(requests[0], /\/current\?known=2/);
});

test("a server that hangs delays a print by three seconds at most", async () => {
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  const original = globalThis.fetch;
  let release = () => {};
  globalThis.fetch = (() => new Promise((_, reject) => { release = () => reject(new Error("late")); })) as unknown as typeof fetch;
  const started = Date.now();
  assert.equal(phoneOf(await currentBranding("general")), "+243 222 222 222");
  assert.ok(Date.now() - started < 4_000);
  release();
  globalThis.fetch = original;
  await new Promise((resolve) => setTimeout(resolve, 0));
});

test("regional lines apply to that region only", async () => {
  const regional = payload(2, "+243 222 222 222");
  regional.content.regions.Cnnn = [{ lineId: "phone", label: "Tél.", value: "+86 111 111 111", visible: true }] as ReceiptContent["regions"]["Cnnn"];
  await cacheReceiptConfig(regional, { current: true });
  assert.equal(phoneOf(await currentBranding("Cnnn")), "+86 111 111 111");
  assert.equal(phoneOf(await currentBranding("Bbbb")), "+243 222 222 222");
});

test("late answers never step back, and malformed ones are refused", async () => {
  await cacheReceiptConfig(payload(3, "+243 333 333 333"), { current: true });
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  assert.equal(await currentReceiptVersion(), 3);
  await assert.rejects(() => cacheReceiptConfig({ version: "4" }, { current: true }), /invalide/);
  await cacheReceiptConfig({ ...payload(4, "+243 444 444 444"), logos: [{ id: "x", dataUrl: "javascript:alert(1)" }] });
  assert.equal(await localDb.receiptLogos.get("x"), undefined);
});
