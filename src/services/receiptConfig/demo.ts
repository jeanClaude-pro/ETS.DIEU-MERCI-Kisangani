import { buildSaleReceiptHtml, buildSaleStubHtml, normalizeSaleReceipt, type PrintDocumentKind } from "../printService";
import { scopeForItems, type ReceiptContent, type ReceiptScope } from "./model";

const REGION_ITEMS = {
  Bbbb: ["Bbbb", "Bbbb", "Bbbb"], Cnnn: ["Cnnn", "Cnnn", "Cnnn"], general: ["Bbbb", "Cnnn", "Bbbb"],
} as const;

/** Demonstration sale: exists in this screen only, never sent anywhere. */
export function demoReceipt(scope: ReceiptScope, createdAt: string) {
  const items = [
    { name: "Article de démonstration A", quantity: 2, price: 12.5 },
    { name: "Article de démonstration B avec une désignation plus longue", quantity: 1, price: 30 },
    { name: "Article de démonstration C", quantity: 3, price: 4 },
  ].map((item, index) => ({ ...item, total: item.quantity * item.price, regionCode: REGION_ITEMS[scope][index] }));
  return normalizeSaleReceipt({
    _id: "demo", saleCode: "V-000000-TEST", createdAt, items, subtotal: 67, discount: 7, total: 60, paymentMethod: "cash",
    customer: { name: "Client de démonstration", phone: "+243 000 000 000" }, salesPerson: "Démonstration", status: "completed",
    exchangeRateSnapshot: { rate: 2800 }, receiptConfig: { version: 1, scope: scopeForItems(items) },
  });
}

/** The same builders the till uses, so preview and paper cannot differ. */
export function testDocumentHtml(kind: PrintDocumentKind, content: ReceiptContent, scope: ReceiptScope, logos: Record<string, string>, createdAt: string): string {
  const receipt = demoReceipt(scope, createdAt);
  const branding = { content, scope, logos };
  return kind === "receipt" ? buildSaleReceiptHtml(receipt, branding, { test: true }) : buildSaleStubHtml(receipt, branding, { test: true });
}
