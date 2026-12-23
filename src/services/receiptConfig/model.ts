// Receipt configuration: structure, field catalogue, validation, region
// rules. Pure code. Mirrors server/utils/receiptConfigModel.js, which stays
// the authority: this copy only gives immediate feedback while typing and
// lets a device print from its own copy.

export type RegionCode = "Bbbb" | "Cnnn";
export type ReceiptScope = "general" | RegionCode;
export type LineAlign = "left" | "center" | "right";
export type LineSize = "small" | "normal" | "large" | "xlarge";
export type SectionName = "header" | "footer";

export interface ReceiptLine {
  id: string;
  type: string;
  label: string;
  value: string;
  visible: boolean;
  /** Also printed on the cashier stub, in its compact style. */
  onStub: boolean;
  align: LineAlign;
  bold: boolean;
  uppercase: boolean;
  size: LineSize;
  /** Printed after the previous line, separated by "·", instead of below it. */
  joinPrevious: boolean;
}

export interface RegionOverride { lineId: string; label: string; value: string; visible: boolean }

export interface ReceiptContent {
  schemaVersion: 1;
  header: ReceiptLine[];
  footer: ReceiptLine[];
  regions: Record<RegionCode, RegionOverride[]>;
}

/** Stored on each sale: immutable version number + the part that applied. */
export interface ReceiptConfigRef { version: number; scope: ReceiptScope }

export const REGION_CODES: readonly RegionCode[] = ["Bbbb", "Cnnn"];
export const SCOPE_LABELS: Record<ReceiptScope, string> = {
  general: "Configuration générale",
  Bbbb: "Configuration Butembo",
  Cnnn: "Configuration Chine",
};
export const LIMITS = { label: 40, header: 120, footer: 300, footerLineBreaks: 5, customFields: 10 } as const;

export interface FieldInfo { type: string; name: string; description: string; placeholder?: string; label?: string; preset?: Partial<ReceiptLine> }

export const HEADER_FIELDS: FieldInfo[] = [
  { type: "logo", name: "Logo de l'entreprise", description: "Image imprimée en noir et blanc." },
  { type: "businessName", name: "Nom de l'entreprise", description: "Raison sociale, en général le texte le plus grand.", preset: { bold: true, uppercase: true, size: "xlarge", onStub: true } },
  { type: "tradeName", name: "Nom commercial", description: "Nom connu des clients, s'il est différent.", preset: { bold: true, size: "large" } },
  { type: "slogan", name: "Slogan", description: "Courte phrase sous le nom." },
  { type: "addressPrimary", name: "Adresse principale", description: "Avenue, numéro, commune." },
  { type: "addressSecondary", name: "Adresse secondaire", description: "Complément ou second point de vente." },
  { type: "cityCountry", name: "Ville et pays", description: "Ville et pays de la boutique." },
  { type: "phone", name: "Numéro de téléphone", description: "Un ou plusieurs numéros.", placeholder: "+243 …", label: "Tél." },
  { type: "whatsapp", name: "Numéro WhatsApp", description: "Numéro joignable sur WhatsApp.", placeholder: "+243 …", label: "WhatsApp :" },
  { type: "email", name: "Adresse e-mail", description: "Adresse de contact.", placeholder: "nom@domaine.com" },
  { type: "website", name: "Site web", description: "Adresse du site ou de la page.", placeholder: "www.domaine.com" },
  { type: "rccm", name: "RCCM", description: "Numéro au registre du commerce." },
  { type: "idNat", name: "Identification nationale", description: "Numéro d'identification nationale.", label: "Id. Nat. :" },
  { type: "taxNumber", name: "Numéro d'impôt", description: "Numéro d'identification fiscale.", label: "N° impôt :" },
  { type: "branchName", name: "Nom de la succursale", description: "Point de vente concerné.", label: "Succursale :" },
];

export const FOOTER_FIELDS: FieldInfo[] = [
  { type: "thankYou", name: "Message de remerciement", description: "Première phrase du pied de page.", preset: { bold: true, uppercase: true, size: "large" } },
  { type: "appreciation", name: "Message d'appréciation", description: "Mot aimable pour le client." },
  { type: "keepReceipt", name: "Conservation du reçu", description: "Demande au client de garder son reçu." },
  { type: "returnPolicy", name: "Politique de retour", description: "Règle appliquée aux retours." },
  { type: "exchangePolicy", name: "Politique d'échange", description: "Règle appliquée aux échanges." },
  { type: "warranty", name: "Garantie", description: "Durée et conditions de garantie." },
  { type: "contact", name: "Informations de contact", description: "Où s'adresser après l'achat." },
  { type: "openingHours", name: "Horaires d'ouverture", description: "Jours et heures d'ouverture." },
  { type: "promotion", name: "Message promotionnel", description: "Offre ou annonce du moment." },
  { type: "instructions", name: "Instructions supplémentaires", description: "Consigne utile au client." },
];
const CUSTOM_FIELD: FieldInfo = { type: "custom", name: "Information personnalisée", description: "Texte libre." };

/** Wording offered in the editor. Never added to a receipt on its own. */
export const FOOTER_EXAMPLES: Record<string, string[]> = {
  thankYou: ["Merci pour votre confiance !", "Merci pour votre achat."],
  appreciation: ["Au plaisir de vous revoir."],
  keepReceipt: ["Veuillez conserver votre reçu."],
  contact: ["Pour toute réclamation, contactez-nous."],
  returnPolicy: ["Les conditions de retour sont disponibles en magasin."],
};

export const fieldInfo = (type: string): FieldInfo =>
  [...HEADER_FIELDS, ...FOOTER_FIELDS].find((field) => field.type === type) ?? CUSTOM_FIELD;

export const lineTitle = (line: ReceiptLine): string =>
  line.type === "custom" ? line.label.replace(/\s*:\s*$/, "") || (line.value ? line.value.split("\n")[0].slice(0, 40) : CUSTOM_FIELD.name) : fieldInfo(line.type).name;

const line = (type: string, value: string, extra: Partial<ReceiptLine> = {}): ReceiptLine => ({
  id: type, type, label: "", value, visible: true, onStub: false,
  align: "center", bold: false, uppercase: false, size: "normal", joinPrevious: false, ...extra,
});

// The receipt as it was hard-coded before this module: version 1 on the
// server, the reference for every older sale, and what a device prints with
// if it has never received a configuration. Never edit.
export const DEFAULT_RECEIPT_CONTENT: ReceiptContent = {
  schemaVersion: 1,
  header: [
    line("businessName", "Boutique C'EST DIEU QUI PARTAGE", { onStub: true, bold: true, uppercase: true, size: "xlarge" }),
    line("addressPrimary", "Av du 1er Janvier N°13, C. Makiso, Kisangani"),
    line("phone", "+243 839 336 794", { label: "Tél." }),
    line("rccm", "RCCM/KIS : 22-A-267", { joinPrevious: true }),
  ],
  footer: [
    line("thankYou", "Merci pour votre confiance.", { bold: true, uppercase: true, size: "large" }),
    line("keepReceipt", "Conservez ce reçu comme preuve d'achat."),
    line("returnPolicy", "Marchandises vendues non reprises, non échangées."),
  ],
  regions: { Bbbb: [], Cnnn: [] },
};
export const INITIAL_VERSION = 1;

export function createLine(type: string, extra: Partial<ReceiptLine> = {}): ReceiptLine {
  const info = fieldInfo(type);
  const id = type === "custom"
    ? `custom-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => (byte % 36).toString(36)).join("")}`
    : type;
  return line(type, "", { id, label: info.label ?? "", ...info.preset, ...extra });
}

/** One region → its configuration; mixed or unknown → the general one. */
export function scopeForItems(items: readonly { regionCode?: string | null }[]): ReceiptScope {
  const codes = new Set(items.map((item) => item.regionCode || null));
  const [only] = codes;
  return codes.size === 1 && REGION_CODES.includes(only as RegionCode) ? only as RegionCode : "general";
}

export const scopeForRegionName = (region?: string | null): ReceiptScope =>
  region === "Butembo" || region === "Bbbb" ? "Bbbb" : region === "China" || region === "Cnnn" ? "Cnnn" : "general";

const isPrinted = (row: ReceiptLine): boolean => row.visible && Boolean(row.value.trim());

export function resolveLines(content: ReceiptContent, scope: ReceiptScope): { header: ReceiptLine[]; footer: ReceiptLine[] } {
  const overrides = new Map((scope === "general" ? [] : content.regions[scope]).map((entry) => [entry.lineId, entry]));
  const apply = (rows: ReceiptLine[]) => rows
    .map((row) => {
      const own = overrides.get(row.id);
      return own ? { ...row, label: own.label, value: own.value, visible: own.visible } : row;
    })
    // A line joined to one that isn't printed takes that line's place
    // instead of being attached to whatever happens to come before it.
    .map((row, index, all) => {
      let joinPrevious = row.joinPrevious;
      for (let i = index - 1; joinPrevious && i >= 0 && !isPrinted(all[i]); i -= 1) joinPrevious = all[i].joinPrevious;
      return joinPrevious === row.joinPrevious ? row : { ...row, joinPrevious };
    })
    .filter(isPrinted);
  return { header: apply(content.header), footer: apply(content.footer) };
}

export type FieldErrors = Record<string, string>;
const HTML_LIKE = /<\s*[a-z!/?]|javascript\s*:|&#?\w+;/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const WEBSITE = /^(https?:\/\/)?[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+([/?#]\S*)?$/iu;
const PHONE = /^[+\d][\d\s().+/·,-]{5,}$/;

function textProblem(type: string, value: string, max: number): string | null {
  const text = value.trim();
  if (HTML_LIKE.test(text)) return "Le HTML et le code ne sont pas autorisés.";
  if (text.length > max) return `${max} caractères au maximum.`;
  if (text.split("\n").filter(Boolean).length > LIMITS.footerLineBreaks) return `${LIMITS.footerLineBreaks} lignes au maximum.`;
  if (!text) return null;
  if (type === "email" && !EMAIL.test(text)) return "Adresse e-mail invalide.";
  if (type === "website" && !WEBSITE.test(text)) return "Adresse de site web invalide.";
  if ((type === "phone" || type === "whatsapp") && !PHONE.test(text)) return "Numéro invalide : chiffres, espaces et + uniquement.";
  return null;
}

/** Problems keyed like the server's: "phone.value", "Cnnn.phone.value"… */
export function validateContent(content: ReceiptContent): FieldErrors {
  const errors: FieldErrors = {};
  const add = (path: string, message: string | null) => { if (message && !errors[path]) errors[path] = message; };
  const types = new Map<string, { type: string; max: number }>();
  for (const section of ["header", "footer"] as const) {
    for (const row of content[section]) {
      const max = LIMITS[section];
      types.set(row.id, { type: row.type, max });
      add(`${row.id}.label`, textProblem("", row.label, LIMITS.label));
      add(`${row.id}.value`, textProblem(row.type, row.value, max));
      if (row.visible && !row.value.trim()) add(`${row.id}.value`, row.type === "logo" ? "Ajoutez une image ou masquez le logo." : "Saisissez un texte ou masquez cette ligne.");
    }
  }
  for (const code of REGION_CODES) {
    for (const own of content.regions[code]) {
      const target = types.get(own.lineId);
      if (!target) continue;
      const at = `${code}.${own.lineId}`;
      add(`${at}.label`, textProblem("", own.label, LIMITS.label));
      add(`${at}.value`, textProblem(target.type, own.value, target.max));
      if (own.visible && !own.value.trim()) add(`${at}.value`, "Saisissez un texte ou masquez cette ligne pour la région.");
    }
  }
  for (const scope of ["general", ...REGION_CODES] as ReceiptScope[]) {
    if (!resolveLines(content, scope).header.some((row) => row.type === "businessName" || row.type === "tradeName")) {
      add(scope === "general" ? "businessName" : `${scope}.businessName`, "Un reçu doit afficher le nom de l'entreprise ou le nom commercial.");
    }
  }
  if ([...content.header, ...content.footer].filter((row) => row.type === "custom").length > LIMITS.customFields) {
    add("custom", `${LIMITS.customFields} informations personnalisées au maximum.`);
  }
  return errors;
}

export interface Suggestion { type: string; section: SectionName; text: string; reason: "missing" | "hidden" }

const SUGGESTED: [string, SectionName, string, string][] = [
  ["logo", "header", "Ajouter un logo", "Afficher le logo"],
  ["phone", "header", "Ajouter un numéro de téléphone", "Afficher le numéro de téléphone"],
  ["whatsapp", "header", "Ajouter un numéro WhatsApp", "Afficher le numéro WhatsApp"],
  ["email", "header", "Ajouter une adresse e-mail", "Afficher l'adresse e-mail"],
  ["rccm", "header", "Ajouter le numéro RCCM", "Afficher le numéro RCCM"],
  ["idNat", "header", "Ajouter l'identification nationale", "Afficher l'identification nationale"],
  ["taxNumber", "header", "Ajouter le numéro d'impôt", "Afficher le numéro d'impôt"],
  ["thankYou", "footer", "Ajouter un message de remerciement", "Afficher le message de remerciement"],
  ["openingHours", "footer", "Ajouter les horaires d'ouverture", "Afficher les horaires d'ouverture"],
  ["returnPolicy", "footer", "Ajouter une politique de retour", "Afficher la politique de retour"],
];

/** Useful information that is absent or switched off. Rules only, no guesses. */
export function suggestionsFor(content: ReceiptContent): Suggestion[] {
  const rows = new Map([...content.header, ...content.footer].map((row) => [row.type, row]));
  const result: Suggestion[] = [];
  for (const [type, section, add, show] of SUGGESTED) {
    const row = rows.get(type);
    if (row?.visible && row.value.trim()) continue;
    const hidden = Boolean(row?.value.trim());
    result.push({ type, section, text: hidden ? show : add, reason: hidden ? "hidden" : "missing" });
  }
  if (!rows.has("custom")) result.push({ type: "custom", section: "footer", text: "Ajouter une information personnalisée", reason: "missing" });
  return result;
}

/** Trims what the server would trim, so saving doesn't look like a change. */
export function tidyContent(content: ReceiptContent): ReceiptContent {
  const single = (value: string) => value.replace(/\s+/g, " ").trim();
  const multi = (value: string) => value.split(/\r?\n/).map((part) => part.trim()).filter(Boolean).join("\n");
  const footerIds = new Set(content.footer.map((row) => row.id));
  const order = [...content.header, ...content.footer].map((row) => row.id);
  const regions = Object.fromEntries(REGION_CODES.map((code) => [code, content.regions[code]
    .filter((own) => order.includes(own.lineId))
    .map((own) => ({ lineId: own.lineId, label: single(own.label), value: footerIds.has(own.lineId) ? multi(own.value) : single(own.value), visible: own.visible }))
    .sort((a, b) => order.indexOf(a.lineId) - order.indexOf(b.lineId))])) as Record<RegionCode, RegionOverride[]>;
  return {
    schemaVersion: 1,
    header: content.header.map((row) => ({ ...row, label: single(row.label), value: single(row.value) })),
    footer: content.footer.map((row) => ({ ...row, label: single(row.label), value: multi(row.value) })),
    regions,
  };
}

const LINE_KEYS = ["id", "type", "label", "value", "visible", "onStub", "align", "bold", "uppercase", "size", "joinPrevious"] as const;
const OVERRIDE_KEYS = ["lineId", "label", "value", "visible"] as const;
const fingerprint = (content: ReceiptContent) => {
  const rows = (list: ReceiptLine[]) => list.map((row) => LINE_KEYS.map((key) => row[key]));
  return JSON.stringify([rows(content.header), rows(content.footer), REGION_CODES.map((code) => content.regions[code].map((own) => OVERRIDE_KEYS.map((key) => own[key])))]);
};
export const sameContent = (a: ReceiptContent, b: ReceiptContent): boolean =>
  fingerprint(tidyContent(a)) === fingerprint(tidyContent(b));
