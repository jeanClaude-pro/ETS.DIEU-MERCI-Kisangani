import "fake-indexeddb/auto";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { offlineDb } from "../../lib/offlineDb.ts";
import { offlineSaleToBusinessSale } from "../localBusinessReadModel.ts";
import { normalizeSaleReceipt } from "../printService.ts";
import { DEFAULT_RECEIPT_CONTENT, resolveLines, type ReceiptContent } from "./model.ts";
import { brandingForDate, brandingForSale, cacheReceiptConfig, currentReceiptVersion, refreshReceiptConfig, type ReceiptBranding } from "./store.ts";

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
  await Promise.all([offlineDb.receiptConfigs.clear(), offlineDb.receiptLogos.clear(), offlineDb.syncMeta.clear()]);
});

test("a device that never received a configuration prints the original receipt, offline", async () => {
  assert.equal(await currentReceiptVersion(), 1);
  assert.equal(phoneOf(await brandingForSale({ version: 1, scope: "Bbbb" })), "+243 839 336 794");
  assert.equal(phoneOf(await brandingForSale(undefined)), "+243 839 336 794");
  assert.equal(requests.length, 0);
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

test("without a connection the last configuration stays available, with its logo", async () => {
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  await assert.rejects(() => refreshReceiptConfig());
  const branding = await brandingForSale({ version: await currentReceiptVersion(), scope: "general" });
  assert.equal(phoneOf(branding), "+243 222 222 222");
  assert.equal(branding.logos[LOGO.id], LOGO.dataUrl);
});

test("an offline sale keeps the version it was printed with after a newer one arrives", async () => {
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  const receipt = normalizeSaleReceipt({
    saleCode: "V-1", items: [{ name: "A", quantity: 1, price: 1, total: 1, regionCode: "Bbbb" }], total: 1,
    receiptConfig: { version: await currentReceiptVersion(), scope: "Bbbb" },
  });
  await cacheReceiptConfig(payload(3, "+243 333 333 333"), { current: true });
  assert.equal(await currentReceiptVersion(), 3);
  assert.equal(phoneOf(await brandingForSale(receipt.receiptConfig)), "+243 222 222 222");
  assert.equal(requests.length, 0);
});

test("the version travels with an unsynchronized sale into the sales history", () => {
  const row = {
    clientSaleId: "c", barcodeToken: "ABCDEFGHJKMN", receiptNumber: "R", occurredAt: "2026-09-20T10:00:00.000Z",
    payload: { customer: { name: "", phone: "", email: "" }, items: [{ productId: "p", name: "A", quantity: 1, price: 1, region: "China", regionCode: "Cnnn" }], subtotal: 1, total: 1, paymentMethod: "cash", salesPerson: "J", receiptConfigVersion: 4 },
    syncState: "PENDING", createdAt: "2026-09-20T10:00:00.000Z",
  } as unknown as Parameters<typeof offlineSaleToBusinessSale>[0];
  assert.deepEqual(offlineSaleToBusinessSale(row).receiptConfig, { version: 4, scope: "Cnnn" });
});

test("a version this device lacks is fetched; offline, reprinting stops instead of using another header", async () => {
  await assert.rejects(() => brandingForSale({ version: 5, scope: "general" }), /présentation d'origine/);
  answer = () => payload(5, "+243 555 555 555");
  assert.equal(phoneOf(await brandingForSale({ version: 5, scope: "general" })), "+243 555 555 555");
  answer = () => null;
  assert.equal(phoneOf(await brandingForSale({ version: 5, scope: "general" })), "+243 555 555 555");
  assert.equal(await currentReceiptVersion(), 1, "a historical version never becomes the live one");
});

test("a copy limited to one region is not reused for the other", async () => {
  await cacheReceiptConfig(payload(2, "+243 222 222 222", { audience: "Bbbb" }), { current: true });
  assert.equal(phoneOf(await brandingForSale({ version: 2, scope: "Bbbb" })), "+243 222 222 222");
  await assert.rejects(() => brandingForSale({ version: 2, scope: "Cnnn" }));
});

test("cash documents use the configuration in service on their date", async () => {
  await cacheReceiptConfig(payload(3, "+243 333 333 333"), { current: true });
  assert.equal(phoneOf(await brandingForDate("2026-05-01T00:00:00.000Z", "general")), "+243 333 333 333");
  assert.equal(requests.length, 0);
  answer = () => payload(2, "+243 222 222 222");
  assert.equal(phoneOf(await brandingForDate("2026-02-15T00:00:00.000Z", "general")), "+243 222 222 222");
  assert.match(requests[0], /effective\?at=2026-02-15/);
});

test("late answers never step back, and malformed ones are refused", async () => {
  await cacheReceiptConfig(payload(3, "+243 333 333 333"), { current: true });
  await cacheReceiptConfig(payload(2, "+243 222 222 222"), { current: true });
  assert.equal(await currentReceiptVersion(), 3);
  await assert.rejects(() => cacheReceiptConfig({ version: "4" }, { current: true }), /invalide/);
  await cacheReceiptConfig({ ...payload(4, "+243 444 444 444"), logos: [{ id: "x", dataUrl: "javascript:alert(1)" }] });
  assert.equal(await offlineDb.receiptLogos.get("x"), undefined);
});
