// Device side of the published receipt configuration. The latest published
// version applies to every receipt, including reprints of older documents.
import { localDb, type CachedReceiptConfig } from "../../lib/localDb.ts";
import { serverUrl } from "../../utils/constants/index.ts";
import { DEFAULT_RECEIPT_CONTENT, INITIAL_VERSION, type ReceiptContent, type ReceiptScope } from "./model.ts";

export interface ReceiptLogo { id: string; dataUrl: string; width?: number; height?: number; bytes?: number }

export interface ReceiptConfigPayload {
  version: number;
  effectiveFrom: string;
  audience: string;
  content: ReceiptContent;
  logos: ReceiptLogo[];
}

/** Everything a receipt template needs besides the transaction itself. */
export interface ReceiptBranding { content: ReceiptContent; scope: ReceiptScope; logos: Record<string, string> }

export const DEFAULT_BRANDING: ReceiptBranding = { content: DEFAULT_RECEIPT_CONTENT, scope: "general", logos: {} };

const CURRENT_KEY = "receiptConfigVersion";

function isPayload(value: unknown): value is ReceiptConfigPayload {
  const payload = value as ReceiptConfigPayload | null;
  return Boolean(payload) && Number.isInteger(payload!.version) && payload!.version >= 1 &&
    Array.isArray(payload!.content?.header) && Array.isArray(payload!.content?.footer) &&
    Array.isArray(payload!.content?.regions?.Bbbb) && Array.isArray(payload!.content?.regions?.Cnnn) && Array.isArray(payload!.logos);
}

/** Saves a version and its logos together; `current` also makes it the live one. */
export async function cacheReceiptConfig(value: unknown, { current = false } = {}): Promise<void> {
  if (!isPayload(value)) throw new Error("Configuration de reçu invalide.");
  const row: CachedReceiptConfig = {
    version: value.version, effectiveFrom: value.effectiveFrom, audience: value.audience,
    content: value.content, cachedAt: new Date().toISOString(),
  };
  await localDb.transaction("rw", localDb.receiptConfigs, localDb.receiptLogos, localDb.syncMeta, async () => {
    await localDb.receiptConfigs.put(row);
    await localDb.receiptLogos.bulkPut(value.logos.filter((logo) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo.dataUrl))
      .map(({ id, dataUrl }) => ({ id, dataUrl })));
    if (!current) return;
    // Answers may arrive out of order: never step back to an older version.
    const known = Number((await localDb.syncMeta.get(CURRENT_KEY))?.value ?? 0);
    if (value.version >= known) await localDb.syncMeta.put({ key: CURRENT_KEY, value: String(value.version) });
  });
}

/** The live version on this device; the original receipt if none was received. */
export async function currentReceiptVersion(): Promise<number> {
  const version = Number((await localDb.syncMeta.get(CURRENT_KEY))?.value ?? 0);
  return version && await localDb.receiptConfigs.get(version) ? version : INITIAL_VERSION;
}

async function request(path: string): Promise<ReceiptConfigPayload & { unchanged?: boolean }> {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Session en ligne requise.");
  const response = await fetch(`${serverUrl}/receipt-config${path}`, {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Configuration de reçu indisponible (${response.status})`);
  return response.json();
}

let refreshing: Promise<void> | null = null;

/** Asks whether a newer version was published; a few bytes when nothing changed. */
export function refreshReceiptConfig(): Promise<void> {
  refreshing ??= (async () => {
    const version = Number((await localDb.syncMeta.get(CURRENT_KEY))?.value ?? 0);
    const row = version ? await localDb.receiptConfigs.get(version) : undefined;
    const answer = await request(`/current${row ? `?known=${row.version}&audience=${encodeURIComponent(row.audience)}` : ""}`);
    if (!answer.unchanged) await cacheReceiptConfig(answer, { current: true });
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function brandingFrom(row: CachedReceiptConfig, scope: ReceiptScope): Promise<ReceiptBranding> {
  const logos = await localDb.receiptLogos.toArray();
  return { content: row.content, scope, logos: Object.fromEntries(logos.map((logo) => [logo.id, logo.dataUrl])) };
}

const REFRESH_PATIENCE_MS = 3_000;

/**
 * The published configuration, for every receipt: new sale, reprint, stub,
 * cash entry, voucher or PDF. The server is asked first, so a version
 * published a moment ago on another till is used at once. If it doesn't
 * answer in time, the last version this device received is printed.
 */
export async function currentBranding(scope: ReceiptScope): Promise<ReceiptBranding> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Browsers only allow the print window a few seconds after the click.
  const patience = new Promise<void>((resolve) => { timer = setTimeout(resolve, REFRESH_PATIENCE_MS); });
  await Promise.race([refreshReceiptConfig().catch(() => undefined), patience]);
  clearTimeout(timer);
  const row = await localDb.receiptConfigs.get(await currentReceiptVersion());
  return row ? brandingFrom(row, scope) : { ...DEFAULT_BRANDING, scope };
}
