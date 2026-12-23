import "fake-indexeddb/auto";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import Dexie from "dexie";
import { localDb, countLeftoverSales, getUnsentSales, incrementAttempts, markSyncState, type LeftoverSale } from "./localDb.ts";

beforeEach(() => localDb.offlineSales.clear());

function makeSale(clientSaleId: string, overrides: Partial<LeftoverSale> = {}): LeftoverSale {
  return {
    clientSaleId,
    barcodeToken: "ABCDEFGHJKMN",
    receiptNumber: "ABCD-EFGH-JKMN",
    occurredAt: "2026-09-19T10:00:00.000Z",
    payload: {
      customer: { name: "Walk-in Customer", phone: "WALK-IN", email: "", isWalkIn: true },
      items: [{ productId: "prod-1", name: "Chemise", quantity: 2, price: 10, region: "Butembo", regionCode: "Bbbb" }],
      subtotal: 20,
      total: 20,
      paymentMethod: "cash",
      salesPerson: "Jean",
      exchangeRateSnapshot: null,
      clientSaleId,
      barcodeToken: "ABCDEFGHJKMN",
      receiptNumber: "ABCD-EFGH-JKMN",
      clientOccurredAt: "2026-09-19T10:00:00.000Z",
      origin: "offline",
    },
    receiptSnapshot: { reference: "ABCD-EFGH-JKMN" },
    syncState: "PENDING",
    attempts: 0,
    lastError: null,
    lastAttemptAt: null,
    syncedSaleId: null,
    syncedAt: null,
    createdAt: "2026-09-19T10:00:00.100Z",
    ...overrides,
  };
}

test("getUnsentSales: recovers confirmation and interrupted syncing rows after restart", async () => {
  await localDb.offlineSales.bulkAdd([
    makeSale("pending-1", { syncState: "PENDING" }),
    makeSale("confirmation-1", { syncState: "PENDING_CONFIRMATION" }),
    makeSale("retryable-1", { syncState: "FAILED_RETRYABLE" }),
    makeSale("synced-1", { syncState: "SYNCED" }),
    makeSale("conflict-1", { syncState: "CONFLICT" }),
    makeSale("syncing-1", { syncState: "SYNCING" }),
  ]);

  const pending = await getUnsentSales();
  const ids = pending.map((sale) => sale.clientSaleId).sort();
  assert.deepEqual(ids, ["confirmation-1", "pending-1", "retryable-1", "syncing-1"]);
});

test("countLeftoverSales: tallies every state, including zero counts", async () => {
  await localDb.offlineSales.bulkAdd([
    makeSale("a", { syncState: "PENDING" }),
    makeSale("b", { syncState: "PENDING" }),
    makeSale("c", { syncState: "CONFLICT" }),
  ]);
  const counts = await countLeftoverSales();
  assert.equal(counts.PENDING, 2);
  assert.equal(counts.CONFLICT, 1);
  assert.equal(counts.SYNCED, 0);
  assert.equal(counts.FAILED_PERMANENT, 0);
});

test("markSyncState: transitions state and records the reason without deleting the record (Part I)", async () => {
  await localDb.offlineSales.add(makeSale("sale-1"));
  await markSyncState("sale-1", "CONFLICT", { lastError: "Stock changed for an item." });

  const sale = await localDb.offlineSales.get("sale-1");
  assert.equal(sale?.syncState, "CONFLICT");
  assert.equal(sale?.lastError, "Stock changed for an item.");
  assert.equal(await localDb.offlineSales.count(), 1); // never deleted
});

test("incrementAttempts: counts retries so backoff/telemetry can use it", async () => {
  await localDb.offlineSales.add(makeSale("sale-1"));
  assert.equal(await incrementAttempts("sale-1"), 1);
  assert.equal(await incrementAttempts("sale-1"), 2);
  const sale = await localDb.offlineSales.get("sale-1");
  assert.equal(sale?.attempts, 2);
});

test("upgrading a till erases cached data and PINs but keeps every unconfirmed sale", async () => {
  localDb.close();
  await Dexie.delete("cdp-pos-offline");
  const old = new Dexie("cdp-pos-offline");
  old.version(4).stores({
    products: "productId", exchangeRateCache: "id", offlineSales: "clientSaleId, syncState, occurredAt, barcodeToken", stockMovements: "++id",
    syncMeta: "key", categories: "id", offlineUsers: "userId", offlineAuthState: "userId", cachedSales: "cacheKey", cachedReports: "key",
    cachedCustomers: "id", receiptConfigs: "version", receiptLogos: "id",
  });
  await old.table("offlineSales").bulkAdd([makeSale("unsent"), makeSale("refused", { syncState: "CONFLICT" })]);
  await old.table("offlineUsers").add({ userId: "u1", verifier: "secret" });
  await old.table("cachedCustomers").add({ id: "c1", phone: "+243" });
  old.close();

  await localDb.open();
  assert.deepEqual((await localDb.offlineSales.toArray()).map((sale) => sale.clientSaleId).sort(), ["refused", "unsent"]);
  assert.deepEqual(localDb.tables.map((table) => table.name).sort(), ["offlineSales", "receiptConfigs", "receiptLogos", "syncMeta"]);
  assert.deepEqual([...localDb.backendDB().objectStoreNames].sort(), ["offlineSales", "receiptConfigs", "receiptLogos", "syncMeta"]);
});
