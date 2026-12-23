import { serverUrl } from "../../utils/constants";
import type { FieldErrors, ReceiptContent, ReceiptScope } from "./model";
import type { ReceiptLogo } from "./store";

export interface VersionSummary {
  version: number;
  source: "initial" | "published";
  scopes: ReceiptScope[];
  changedFields: string[];
  sameAs: number | null;
  createdAt: string;
  publishedAt: string | null;
  createdBy: string | null;
  publishedBy: string | null;
}

export interface AdminReceiptConfig {
  revision: number;
  published: VersionSummary & { content: ReceiptContent };
  draft: { content: ReceiptContent; basedOn: number; updatedAt: string; updatedBy: string | null } | null;
  logos: ReceiptLogo[];
}

export class ReceiptConfigApiError extends Error {
  code: string;
  fieldErrors: FieldErrors;
  constructor(message: string, code: string, fieldErrors: FieldErrors) {
    super(message);
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

async function send<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${serverUrl}/receipt-config/admin${path}`, {
      ...options,
      cache: "no-store",
      headers: { "Content-Type": "application/json", ...options.headers, Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
    });
  } catch {
    throw new ReceiptConfigApiError("Serveur injoignable. Vos modifications restent sur cet appareil.", "NETWORK", {});
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errors = Array.isArray(body?.errors) ? body.errors as { path: string; message: string }[] : [];
    const message = response.status === 413 ? "Fichier trop volumineux." : response.status === 401 ? "Session expirée. Reconnectez-vous." : body?.message;
    throw new ReceiptConfigApiError(message || `Opération refusée (${response.status}).`, body?.code || "", Object.fromEntries(errors.map((entry) => [entry.path, entry.message])));
  }
  return body as T;
}

const post = <T>(path: string, body: unknown, method = "POST") => send<T>(path, { method, body: JSON.stringify(body) });

export const loadReceiptConfig = () => send<AdminReceiptConfig>("");
export const saveReceiptDraft = (content: ReceiptContent, revision: number) => post<AdminReceiptConfig>("/draft", { content, revision }, "PUT");
export const discardReceiptDraft = (revision: number) => post<AdminReceiptConfig>("/draft/discard", { revision });
export const publishReceiptDraft = (revision: number) => post<AdminReceiptConfig>("/publish", { revision });
export const restoreReceiptVersion = (version: number, revision: number) => post<AdminReceiptConfig>("/restore", { version, revision });
export const listReceiptVersions = (page: number) =>
  send<{ versions: VersionSummary[]; pagination: { totalPages: number; currentPage: number; totalRecords: number } }>(`/versions?page=${page}&limit=8`);
export const loadReceiptVersion = (version: number) => send<VersionSummary & { content: ReceiptContent; logos: ReceiptLogo[] }>(`/versions/${version}`);
export const uploadReceiptLogo = (image: Blob) => send<ReceiptLogo>("/logo", { method: "POST", body: image, headers: { "Content-Type": image.type } });
