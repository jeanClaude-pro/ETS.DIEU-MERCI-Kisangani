// What the sale screen needs from the server: active products, today's
// exchange rate and the walk-in customer. Kept in memory only.
import { serverUrl } from "../utils/constants/index.ts";

export interface PosProduct {
  _id: string;
  name: string;
  sku?: string;
  price?: number;
  stock: number;
  region?: "Butembo" | "China";
  regionCode?: "Bbbb" | "Cnnn";
}
export interface PosData {
  products: PosProduct[];
  exchangeRate: { _id: string; rate: number; effectiveFrom: string; lastUpdated: string };
  walkInCustomer: { _id: string; name: string; phone: string };
}

export async function fetchPosData(token: string): Promise<PosData> {
  const get = async (path: string) => {
    const response = await fetch(`${serverUrl}/${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!response.ok) throw new Error(`Chargement impossible (${response.status}). Réessayez.`);
    return response.json();
  };
  const [catalog, rate, walkInCustomer] = await Promise.all([
    get("products/offline-snapshot"), get("exchange-rates/current"), get("customers/walkin"),
  ]);
  // Never sell with an invented rate or an incomplete catalogue.
  if (!Array.isArray(catalog?.products) || catalog.products.some((item: PosProduct) => !item?._id || !item.name || !Number.isFinite(item.stock))) {
    throw new Error("Le serveur a renvoyé une liste d'articles invalide.");
  }
  if (!Number.isFinite(rate?.rate) || rate.rate <= 0) throw new Error("Aucun taux de change valide. Définissez le taux du jour.");
  if (!walkInCustomer?._id) throw new Error("Client de passage introuvable sur le serveur.");
  return { products: catalog.products, exchangeRate: { ...rate, lastUpdated: new Date().toISOString() }, walkInCustomer };
}
