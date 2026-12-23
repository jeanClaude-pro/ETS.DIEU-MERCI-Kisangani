// The one sale whose server answer was lost. Its exact request is kept until
// the server says whether it exists: resending it can't create a second sale
// (same clientSaleId), and it is neither printed nor announced meanwhile.
const KEY = "unconfirmed-sale";

export interface UnconfirmedSale {
  userId: string;
  sentAt: string;
  body: { barcodeToken: string; total: number; items: { name: string; quantity: number }[] } & Record<string, unknown>;
}

export function readUnconfirmedSale(userId: string | undefined): UnconfirmedSale | null {
  if (!userId) return null;
  try {
    const stored = JSON.parse(localStorage.getItem(`${KEY}:${userId}`) || "null") as UnconfirmedSale | null;
    return stored?.userId === userId && stored.body?.barcodeToken && Array.isArray(stored.body.items) ? stored : null;
  } catch { return null; }
}

export function storeUnconfirmedSale(userId: string, sale: UnconfirmedSale | null): void {
  try {
    if (sale) localStorage.setItem(`${KEY}:${userId}`, JSON.stringify(sale));
    else localStorage.removeItem(`${KEY}:${userId}`);
  } catch { /* storage unavailable: the sale screen still holds it */ }
}

/** Only a 4xx answer proves the server refused the sale; 5xx proves nothing. */
export const isDefinitiveRefusal = (status: number): boolean => status >= 400 && status < 500 && status !== 408 && status !== 429;
