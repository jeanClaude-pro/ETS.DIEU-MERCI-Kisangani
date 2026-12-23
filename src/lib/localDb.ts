import Dexie, { type Table } from "dexie";
import type { ReceiptContent } from "../services/receiptConfig/model.ts";

// Small browser database. The application works online only: every action is
// recorded by the server first. What remains here is
//  - the published receipt configurations (immutable, so never re-downloaded);
//  - sales made with the former offline mode that the server has not
//    confirmed yet. Nothing adds to that list any more; it is only emptied.

export type SyncState =
  | "PENDING"
  | "PENDING_CONFIRMATION"
  | "SYNCING"
  | "SYNCED"
  | "CONFLICT"
  | "FAILED_RETRYABLE"
  | "FAILED_PERMANENT";

// Request body for `POST /api/sales/sync`, fixed when the sale was made: its
// identity and receipt number are permanent.
export interface LeftoverSalePayload {
  customer: { name: string; phone: string; email: string; isWalkIn?: boolean };
  items: Array<{
    productId: string;
    name: string;
    quantity: number;
    price: number;
    region: "Butembo" | "China";
    regionCode: "Bbbb" | "Cnnn";
    unit?: string;
    unitCost?: number;
  }>;
  subtotal: number;
  total: number;
  paymentMethod: string;
  salesPerson: string;
  exchangeRateSnapshot: { rateId: string | null; rate: number; effectiveFrom: string | null } | null;
  clientSaleId: string;
  barcodeToken: string;
  receiptNumber: string;
  clientOccurredAt: string;
  origin: "offline" | "online";
  receiptConfigVersion?: number;
}

export interface LeftoverSale {
  clientSaleId: string; // primary key
  barcodeToken: string;
  receiptNumber: string;
  occurredAt: string; // true transaction time
  payload: LeftoverSalePayload;
  receiptSnapshot: unknown; // the receipt exactly as issued
  syncState: SyncState;
  attempts: number;
  lastError: string | null;
  lastAttemptAt: string | null;
  syncedSaleId: string | null;
  syncedAt: string | null;
  createdAt: string;
}

export interface SyncMetaRow { key: string; value: string }

/** A published, immutable receipt configuration (never deleted: reprints need it). */
export interface CachedReceiptConfig {
  version: number; // PK
  effectiveFrom: string;
  /** Region limit of the account it was sent to ("all", "Bbbb", "Cnnn"). */
  audience: string;
  content: ReceiptContent;
  cachedAt: string;
}

export interface CachedReceiptLogo { id: string; dataUrl: string }

class LocalDatabase extends Dexie {
  offlineSales!: Table<LeftoverSale, string>;
  syncMeta!: Table<SyncMetaRow, string>;
  receiptConfigs!: Table<CachedReceiptConfig, number>;
  receiptLogos!: Table<CachedReceiptLogo, string>;

  constructor() {
    // Same database name and history as before, so existing tills upgrade in
    // place and keep their unconfirmed sales.
    super("cdp-pos-offline");
    this.version(1).stores({
      products: "productId, category, region, regionCode, status",
      exchangeRateCache: "id",
      offlineSales: "clientSaleId, syncState, occurredAt, barcodeToken",
      stockMovements: "++id, productId, clientSaleId, occurredAt",
      syncMeta: "key",
    });
    this.version(2).stores({ categories: "id, name", offlineUsers: "userId, deviceId", offlineAuthState: "userId" });
    this.version(3).stores({
      cachedSales: "cacheKey, serverId, clientSaleId, createdAt, type, status",
      cachedReports: "key, cachedAt, start, end",
      cachedCustomers: "id, phone, name, cachedAt",
    });
    this.version(4).stores({ receiptConfigs: "version", receiptLogos: "id" });
    // End of the offline mode: cached business data and PIN verifiers are
    // erased from the device. `offlineSales` is deliberately kept.
    this.version(5).stores({
      products: null, exchangeRateCache: null, stockMovements: null, categories: null,
      offlineUsers: null, offlineAuthState: null, cachedSales: null, cachedReports: null, cachedCustomers: null,
    });
  }
}

export const localDb = new LocalDatabase();

export async function getUnsentSales(): Promise<LeftoverSale[]> {
  // SYNCING is included deliberately: a request interrupted by closing the
  // browser is retried; the server recognises a sale it already has.
  return localDb.offlineSales
    .where("syncState")
    .anyOf(["PENDING", "PENDING_CONFIRMATION", "FAILED_RETRYABLE", "SYNCING"])
    .sortBy("createdAt");
}

export async function countLeftoverSales(): Promise<Record<SyncState, number>> {
  const counts: Record<SyncState, number> = {
    PENDING: 0, PENDING_CONFIRMATION: 0, SYNCING: 0, SYNCED: 0, CONFLICT: 0, FAILED_RETRYABLE: 0, FAILED_PERMANENT: 0,
  };
  await localDb.offlineSales.each((sale) => { counts[sale.syncState] += 1; });
  return counts;
}

export async function markSyncState(
  clientSaleId: string,
  syncState: SyncState,
  patch: Partial<Pick<LeftoverSale, "lastError" | "syncedSaleId" | "syncedAt">> = {}
): Promise<void> {
  await localDb.offlineSales.update(clientSaleId, { syncState, lastAttemptAt: new Date().toISOString(), ...patch });
}

export async function incrementAttempts(clientSaleId: string): Promise<number> {
  const attempts = ((await localDb.offlineSales.get(clientSaleId))?.attempts ?? 0) + 1;
  await localDb.offlineSales.update(clientSaleId, { attempts });
  return attempts;
}

const SYNCED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

/** Removes old sales the server confirmed. Unconfirmed ones are never eligible. */
export async function cleanupConfirmedSales(now = Date.now()): Promise<number> {
  const expired = (await localDb.offlineSales.where("syncState").equals("SYNCED").toArray())
    .filter((sale) => new Date(sale.syncedAt || sale.createdAt).getTime() < now - SYNCED_RETENTION_MS)
    .map((sale) => sale.clientSaleId);
  await localDb.offlineSales.bulkDelete(expired);
  return expired.length;
}
