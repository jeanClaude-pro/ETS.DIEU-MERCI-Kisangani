import test from "node:test";
import assert from "node:assert/strict";
import { isDefinitiveRefusal, readUnconfirmedSale, storeUnconfirmedSale, type UnconfirmedSale } from "./unconfirmedSale.ts";

const memory = new Map<string, string>();
globalThis.localStorage = {
  getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); }, removeItem: (key: string) => { memory.delete(key); },
} as unknown as Storage;

const sale: UnconfirmedSale = { userId: "u1", sentAt: "2026-12-23T10:00:00.000Z", body: { clientSaleId: "c1", barcodeToken: "ABCDEFGHJKMN", total: 24, items: [{ name: "Chemise", quantity: 2 }] } };

test("an unanswered sale survives a reload, for its own cashier only", () => {
  storeUnconfirmedSale("u1", sale);
  assert.deepEqual(readUnconfirmedSale("u1"), sale);
  assert.equal(readUnconfirmedSale("u2"), null);
  assert.equal(readUnconfirmedSale(undefined), null);
  storeUnconfirmedSale("u1", null);
  assert.equal(readUnconfirmedSale("u1"), null);
  memory.set("unconfirmed-sale:u1", "{broken");
  assert.equal(readUnconfirmedSale("u1"), null);
});

test("only a clear refusal releases the sale; server failures keep it to be checked", () => {
  for (const status of [400, 401, 403, 409]) assert.equal(isDefinitiveRefusal(status), true);
  for (const status of [408, 429, 500, 502, 503]) assert.equal(isDefinitiveRefusal(status), false);
});
