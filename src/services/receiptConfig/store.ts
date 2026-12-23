// Device side of the published receipt configuration: kept in IndexedDB so
// every receipt, online or offline, prints from local data. Versions are
// immutable, so a cached one never needs to be checked again.
import { offlineDb, type CachedReceiptConfig } from "../../lib/offlineDb.ts";
import { serverUrl } from "../../utils/constants/index.ts";
import { DEFAULT_RECEIPT_CONTENT, INITIAL_VERSION, type ReceiptConfigRef, type ReceiptContent, type ReceiptScope } from "./model.ts";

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
  await offlineDb.transaction("rw", offlineDb.receiptConfigs, offlineDb.receiptLogos, offlineDb.syncMeta, async () => {
    await offlineDb.receiptConfigs.put(row);
    await offlineDb.receiptLogos.bulkPut(value.logos.filter((logo) => /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo.dataUrl))
      .map(({ id, dataUrl }) => ({ id, dataUrl })));
    if (!current) return;
    // Answers may arrive out of order: never step back to an older version.
    const known = Number((await offlineDb.syncMeta.get(CURRENT_KEY))?.value ?? 0);
    if (value.version >= known) await offlineDb.syncMeta.put({ key: CURRENT_KEY, value: String(value.version) });
  });
}

/** The live version on this device; the original receipt if none was received. */
export async function currentReceiptVersion(): Promise<number> {
  const version = Number((await offlineDb.syncMeta.get(CURRENT_KEY))?.value ?? 0);
  return version && await offlineDb.receiptConfigs.get(version) ? version : INITIAL_VERSION;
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
    const version = Number((await offlineDb.syncMeta.get(CURRENT_KEY))?.value ?? 0);
    const row = version ? await offlineDb.receiptConfigs.get(version) : undefined;
    const answer = await request(`/current${row ? `?known=${row.version}&audience=${encodeURIComponent(row.audience)}` : ""}`);
    if (!answer.unchanged) await cacheReceiptConfig(answer, { current: true });
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function brandingFrom(row: CachedReceiptConfig, scope: ReceiptScope): Promise<ReceiptBranding> {
  const logos = await offlineDb.receiptLogos.toArray();
  return { content: row.content, scope, logos: Object.fromEntries(logos.map((logo) => [logo.id, logo.dataUrl])) };
}

// A version cached for a region-limited account lacks the other region's part.
const covers = (row: CachedReceiptConfig, scope: ReceiptScope): boolean =>
  row.audience === "all" || scope === "general" || row.audience === scope;

/**
 * The exact configuration a sale was issued with. A sale without reference
 * predates this module and uses the original receipt (version 1).
 */
export async function brandingForSale(ref: ReceiptConfigRef | undefined): Promise<ReceiptBranding> {
  const version = ref?.version ?? INITIAL_VERSION;
  if (version === INITIAL_VERSION) return DEFAULT_BRANDING;
  const scope = ref!.scope;
  const cached = await offlineDb.receiptConfigs.get(version);
  if (cached && covers(cached, scope)) return brandingFrom(cached, scope);
  let payload: ReceiptConfigPayload;
  try {
    payload = await request(`/versions/${version}`);
  } catch (cause) {
    // Printing today's header on an old receipt would misstate it.
    throw new Error("La présentation d'origine de ce reçu n'est pas encore sur cet appareil. Connectez-vous à Internet puis réimprimez.", { cause });
  }
  await cacheReceiptConfig(payload);
  return brandingFrom((await offlineDb.receiptConfigs.get(version))!, scope);
}

/**
 * Cash entries and vouchers carry no reference: they use the version that
 * was in service on their date. Offline, the closest one on this device.
 */
export async function brandingForDate(at: string | Date | undefined, scope: ReceiptScope): Promise<ReceiptBranding> {
  const moment = at ? new Date(at) : new Date();
  const iso = Number.isNaN(moment.getTime()) ? new Date().toISOString() : moment.toISOString();
  const currentVersion = await currentReceiptVersion();
  const current = await offlineDb.receiptConfigs.get(currentVersion);
  if (current && covers(current, scope) && current.effectiveFrom <= iso) return brandingFrom(current, scope);
  try {
    const payload = await request(`/effective?at=${encodeURIComponent(iso)}`);
    await cacheReceiptConfig(payload);
    const row = await offlineDb.receiptConfigs.get(payload.version);
    if (row) return brandingFrom(row, scope);
  } catch { /* offline: use what this device knows */ }
  const known = (await offlineDb.receiptConfigs.toArray()).filter((row) => covers(row, scope) && row.effectiveFrom <= iso).sort((a, b) => b.version - a.version)[0];
  return known ? brandingFrom(known, scope) : { ...DEFAULT_BRANDING, scope };
}
