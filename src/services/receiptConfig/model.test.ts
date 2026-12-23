import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  DEFAULT_RECEIPT_CONTENT, createLine, lineTitle, resolveLines, sameContent, scopeForItems, scopeForRegionName, suggestionsFor, tidyContent, validateContent,
  type ReceiptContent,
} from "./model.ts";

const base = (): ReceiptContent => structuredClone(DEFAULT_RECEIPT_CONTENT);
const line = (content: ReceiptContent, id: string) => [...content.header, ...content.footer].find((row) => row.id === id)!;

test("the built-in receipt is byte-for-byte the server's version 1", () => {
  // Same constant as server/utils/receiptConfigModel.test.js.
  assert.equal(createHash("sha256").update(JSON.stringify(DEFAULT_RECEIPT_CONTENT)).digest("hex"),
    "824a5d601326303af31d54dc8eda400be7d31c5c332316802595405d7c501c07");
  assert.deepEqual(validateContent(base()), {});
});

test("suggestions name only what is missing or hidden, and disappear once done", () => {
  const types = (content: ReceiptContent) => suggestionsFor(content).map((entry) => entry.type);
  const initial = types(base());
  assert.ok(initial.includes("whatsapp") && initial.includes("logo") && initial.includes("openingHours") && initial.includes("custom"));
  for (const present of ["phone", "rccm", "thankYou", "returnPolicy"]) assert.ok(!initial.includes(present), present);
  const content = base();
  line(content, "rccm").visible = false;
  const rccm = suggestionsFor(content).find((entry) => entry.type === "rccm")!;
  assert.equal(rccm.reason, "hidden");
  assert.equal(rccm.text, "Afficher le numéro RCCM");
  content.header.push(createLine("whatsapp", { value: "+243 990 000 000" }));
  assert.ok(!types(content).includes("whatsapp"));
});

test("new lines start empty: no business information is invented", () => {
  for (const type of ["whatsapp", "email", "logo", "returnPolicy", "custom"]) assert.equal(createLine(type).value, "", type);
  assert.match(createLine("custom").id, /^custom-[a-z\d]{8}$/);
  assert.equal(lineTitle(createLine("custom", { label: "Service clientèle :" })), "Service clientèle");
});

test("problems are reported next to the right field", () => {
  const content = base();
  line(content, "phone").value = "<b>1</b>";
  line(content, "addressPrimary").value = "";
  content.header.push(createLine("email", { value: "non" }));
  content.regions.Cnnn.push({ lineId: "businessName", label: "", value: "", visible: false });
  assert.deepEqual(Object.keys(validateContent(content)).sort(), ["Cnnn.businessName", "addressPrimary.value", "email.value", "phone.value"]);
});

test("regional values replace the general ones; everything else is inherited", () => {
  const content = base();
  content.regions.Bbbb.push({ lineId: "phone", label: "Tél.", value: "+243 111 111 111", visible: true });
  const phone = (scope: "general" | "Bbbb" | "Cnnn") => resolveLines(content, scope).header.find((row) => row.id === "phone")!.value;
  assert.deepEqual([phone("general"), phone("Bbbb"), phone("Cnnn")], ["+243 839 336 794", "+243 111 111 111", "+243 839 336 794"]);
  assert.equal(resolveLines(content, "Bbbb").header[0].value, resolveLines(content, "general").header[0].value);
});

test("a mixed sale uses the general configuration", () => {
  assert.equal(scopeForItems([{ regionCode: "Bbbb" }, { regionCode: "Bbbb" }]), "Bbbb");
  assert.equal(scopeForItems([{ regionCode: "Bbbb" }, { regionCode: "Cnnn" }]), "general");
  assert.equal(scopeForItems([{ regionCode: "Cnnn" }, {}]), "general");
  assert.equal(scopeForRegionName("China"), "Cnnn");
  assert.equal(scopeForRegionName(undefined), "general");
});

test("extra spaces are not a modification; order and visibility are", () => {
  const content = base();
  line(content, "phone").value = "  +243 839   336 794 ";
  assert.ok(sameContent(content, base()));
  assert.equal(line(tidyContent(content), "phone").value, "+243 839 336 794");
  content.header.reverse();
  assert.ok(!sameContent(content, base()));
});
