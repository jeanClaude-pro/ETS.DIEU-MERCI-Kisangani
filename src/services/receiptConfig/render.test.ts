import test from "node:test";
import assert from "node:assert/strict";
import {
  TEST_RECEIPT_MARK, buildCashEntryReceiptHtml, buildCashEntryStubHtml, buildCashExpenseReceiptHtml, buildSaleReceiptHtml, buildSaleStubHtml, groupReceiptLines, normalizeSaleReceipt,
} from "../printService.ts";
import { DEFAULT_RECEIPT_CONTENT, createLine, type ReceiptContent } from "./model.ts";
import type { ReceiptBranding } from "./store.ts";

const receipt = normalizeSaleReceipt({
  saleCode: "V-260909-ABCDE", createdAt: "2026-09-09T08:30:00.000Z", customer: { name: "Amina", phone: "+243000" },
  items: [{ name: "Chemise", quantity: 2, price: 10, total: 20, regionCode: "Bbbb" }],
  subtotal: 20, discount: 2, total: 18, paymentMethod: "cash", salesPerson: "Jean", exchangeRateSnapshot: { rate: 2800 },
});
const branding = (change: (content: ReceiptContent) => void, extra: Partial<ReceiptBranding> = {}): ReceiptBranding => {
  const content = structuredClone(DEFAULT_RECEIPT_CONTENT);
  change(content);
  return { content, scope: "general", logos: {}, ...extra };
};
const bodyOf = (html: string) => html.slice(html.indexOf("<main"));
const LOGO_ID = "a".repeat(24);
const LOGO = "data:image/png;base64,iVBORw0KGgo=";

test("edited, reordered, hidden and formatted lines are printed as configured", () => {
  const html = bodyOf(buildSaleReceiptHtml(receipt, branding((content) => {
    content.header.find((row) => row.id === "phone")!.visible = false;
    const address = content.header.find((row) => row.id === "addressPrimary")!;
    Object.assign(address, { value: "Avenue Neuve", align: "left", bold: true, size: "large" });
    content.header = [address, ...content.header.filter((row) => row !== address)];
    content.footer.push(createLine("openingHours", { value: "Lun-Sam 8h-17h\nDim fermé", align: "right" }));
  })));
  assert.match(html, /<div class="shop-line to-left size-large is-bold">Avenue Neuve<\/div>/);
  assert.ok(html.indexOf("Avenue Neuve") < html.indexOf("C&#039;EST DIEU"));
  assert.doesNotMatch(html, /839 336 794/);
  assert.match(html, /<div class="shop-line">RCCM\/KIS : 22-A-267<\/div>/, "the joined line stands alone when the previous one is hidden");
  assert.match(html, /to-right">Lun-Sam 8h-17h<br>Dim fermé/);
});

test("empty or hidden lines leave no element behind", () => {
  const html = bodyOf(buildSaleReceiptHtml(receipt, branding((content) => {
    content.header.push(createLine("whatsapp", { visible: true, value: "  " }), createLine("email", { visible: false, value: "a@b.cd" }));
    content.footer.forEach((row) => { row.visible = false; });
  })));
  assert.doesNotMatch(html, /WhatsApp :|a@b\.cd/);
  assert.match(html, /<footer class="footer"><\/footer>/);
  assert.doesNotMatch(html, /<div class="(shop|footer)-line[^"]*">\s*<\/div>/);
});

test("no configuration can remove or alter transaction information", () => {
  const hostile = branding((content) => {
    content.header = [createLine("businessName", { value: "X" })];
    content.footer = [createLine("custom", { value: "TOTAL 0 USD", size: "xlarge", bold: true })];
  });
  for (const build of [buildSaleReceiptHtml, buildSaleStubHtml]) {
    const html = bodyOf(build(receipt, hostile)).replace(/\u202f/g, " ");
    for (const fragment of ["V-260909-ABCDE", "09/09/2026", "Amina", "Jean", "ESPÈCES", "Chemise", "20,00", "Remise", "2,00", "NET À PAYER", "50 400 FC", "18,00 USD", "1 USD = 2 800 FC"]) {
      assert.ok(html.includes(fragment), fragment);
    }
  }
});

test("text that slipped past validation is still printed as text, never as code", () => {
  const html = bodyOf(buildSaleReceiptHtml(receipt, branding((content) => {
    content.header[0].value = `<img src=x onerror="alert(1)">`;
    content.header[1].label = "</div><script>";
  })));
  assert.doesNotMatch(html, /<img|<script/);
});

test("logo: printed on both documents, skipped when absent or not a plain image", () => {
  const withLogo = (source?: string) => branding((content) => {
    content.header.unshift(createLine("logo", { value: LOGO_ID, onStub: true, size: "large" }));
  }, { logos: source ? { [LOGO_ID]: source } : {} });
  assert.match(buildSaleReceiptHtml(receipt, withLogo(LOGO)), /<img src="data:image\/png;base64,iVBORw0KGgo=" alt="" style="width:42mm">/);
  assert.match(buildSaleStubHtml(receipt, withLogo(LOGO)), /<img src="data/);
  for (const bad of [undefined, "https://exemple.com/a.png", `data:image/svg+xml;base64,AAAA`, `data:image/png;base64,AA" onload="x`]) {
    assert.doesNotMatch(bodyOf(buildSaleReceiptHtml(receipt, withLogo(bad))), /<img/);
  }
});

test("the stub prints only its own lines, in the compact style", () => {
  const html = bodyOf(buildSaleStubHtml(receipt, branding((content) => {
    content.header.find((row) => row.id === "phone")!.onStub = true;
    content.footer.push(createLine("custom", { value: "Ticket magasin", onStub: true }));
  })));
  assert.match(html, /C&#039;EST DIEU/); assert.match(html, /839 336 794/); assert.match(html, /Ticket magasin/);
  assert.doesNotMatch(html, /Makiso|non reprises|size-xlarge/);
  assert.match(html, /À conserver par la caisse/);
});

test("regional contact details appear for their region only", () => {
  const change = (content: ReceiptContent) => { content.regions.Cnnn.push({ lineId: "phone", label: "Tel", value: "+86 20 8888", visible: true }); };
  assert.match(buildSaleReceiptHtml(receipt, branding(change, { scope: "Cnnn" })), /\+86 20 8888/);
  for (const scope of ["general", "Bbbb"] as const) assert.doesNotMatch(buildSaleReceiptHtml(receipt, branding(change, { scope })), /\+86/);
});

test("test prints are marked twice; real receipts never are", () => {
  for (const build of [buildSaleReceiptHtml, buildSaleStubHtml]) {
    assert.equal(bodyOf(build(receipt, undefined, { test: true })).split(TEST_RECEIPT_MARK).length - 1, 2);
    assert.doesNotMatch(build(receipt), /NON VALABLE/);
    assert.match(build(receipt, undefined, { test: true }), /<div class="cut-line" aria-hidden="true">✂<\/div><\/main>/);
  }
});

test("every document prints the same configured header and footer", () => {
  const changed = branding((content) => {
    content.header[0].value = "Nouveau nom";
    content.footer = [createLine("custom", { value: "Pied publié", onStub: true }), createLine("custom", { value: "Lun-Sam 8h-17h" })];
  });
  const entry = { entryId: "E1", date: "d", source: "s", category: "c", paymentMethod: "cash", receivedFrom: { name: "P", phone: "1" }, agent: "a", amount: 1 };
  const voucher = { expenseId: "X", date: "d", validatedDate: "d", reason: "r", recipientName: "n", recipientPhone: "1", amount: 1, paymentMethod: "cash", validatedBy: "v" };
  const header = (html: string) => html.match(/<header.*?<\/header>/s)![0];
  const footer = (html: string) => html.match(/<footer.*?<\/footer>/s)![0].match(/<div class="footer-line.*<\/div>/s)![0];
  const full = [buildSaleReceiptHtml(receipt, changed), buildCashEntryReceiptHtml(entry, changed), buildCashExpenseReceiptHtml(voucher, changed)];
  const stubs = [buildSaleStubHtml(receipt, changed), buildCashEntryStubHtml(entry, changed)];
  assert.match(header(full[0]), /Nouveau nom.*839 336 794/s);
  assert.match(footer(full[0]), /Pied publié.*Lun-Sam 8h-17h/s);
  for (const documents of [full, stubs]) {
    assert.equal(new Set(documents.map(header)).size, 1);
    assert.equal(new Set(documents.map(footer)).size, 1);
  }
  assert.doesNotMatch(full.join(), /Merci pour votre confiance|preuve/);
});

test("lines are joined only to a visible text line", () => {
  const joined = { joinPrevious: true, value: "x" };
  assert.equal(groupReceiptLines([createLine("phone", joined), createLine("email", joined)]).length, 1);
  assert.equal(groupReceiptLines([createLine("logo", { value: LOGO_ID }), createLine("email", joined)]).length, 2);
});
