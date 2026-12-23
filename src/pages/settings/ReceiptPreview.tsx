import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Eye, X } from "lucide-react";
import { testDocumentHtml } from "../../services/receiptConfig/demo";
import { SCOPE_LABELS, type ReceiptContent, type ReceiptScope } from "../../services/receiptConfig/model";
import type { PrintDocumentKind } from "../../services/printService";

const PAPER_PX = 302.4; // 80 mm
export default function ReceiptPreview({ content, logos, scope, onScope, kind, onKind, createdAt, versionPreview, onCloseVersion }: {
  content: ReceiptContent; logos: Record<string, string>; scope: ReceiptScope; onScope: (scope: ReceiptScope) => void;
  kind: PrintDocumentKind; onKind: (kind: PrintDocumentKind) => void; createdAt: string; versionPreview: number | null; onCloseVersion: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(600);
  const shown = useDeferredValue(content);
  const html = useMemo(() => testDocumentHtml(kind, shown, scope, logos, createdAt), [kind, shown, scope, logos, createdAt]);

  // Written into the frame in place: no reload, no flicker while typing.
  useEffect(() => {
    const target = frame.current?.contentDocument;
    if (!target) return;
    target.open(); target.write(html); target.close();
    const measure = () => {
      const paper = target.querySelector<HTMLElement>(".cut-line");
      if (paper) setHeight(Math.ceil(paper.getBoundingClientRect().bottom + 6));
    };
    measure();
    target.querySelectorAll("img").forEach((image) => image.addEventListener("load", measure, { once: true }));
    const timer = window.setTimeout(measure, 120);
    return () => window.clearTimeout(timer);
  }, [html]);

  return (
    <section className="ui-card overflow-hidden" aria-label="Aperçu en direct">
      <div className="space-y-3 border-b border-slate-200 p-3.5">
        <div className="ui-segmented w-full" role="group" aria-label="Document affiché">
          <button type="button" className="ui-segment" aria-pressed={kind === "receipt"} title="Aperçu du reçu" onClick={() => onKind("receipt")}>Reçu client</button>
          <button type="button" className="ui-segment" aria-pressed={kind === "stub"} title="Aperçu de la souche" onClick={() => onKind("stub")}>Souche</button>
        </div>
        <div>
          <label className="sr-only" htmlFor="preview-scope">Configuration affichée</label>
          <select id="preview-scope" className="ui-input" value={scope} onChange={(event) => onScope(event.target.value as ReceiptScope)}>
            <option value="general">{SCOPE_LABELS.general} (et ventes mixtes)</option>
            <option value="Bbbb">Vente à Butembo</option>
            <option value="Cnnn">Vente en Chine</option>
          </select>
        </div>
        {versionPreview !== null && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-blue-50 px-3 py-1.5 text-sm text-blue-900">
            <span className="flex items-center gap-2"><Eye className="h-4 w-4" aria-hidden="true" />Aperçu de la version {versionPreview}</span>
            <button type="button" className="ui-icon-btn" onClick={onCloseVersion} aria-label="Revenir à mes modifications"><X /></button>
          </div>
        )}
      </div>
      <div className="max-h-[calc(100dvh-17rem)] min-h-64 overflow-auto bg-slate-200/70 p-4">
        <div className="always-white mx-auto w-fit bg-white shadow-md">
          <iframe ref={frame} title={kind === "receipt" ? "Aperçu du reçu client" : "Aperçu de la souche"} sandbox="allow-same-origin" scrolling="no" tabIndex={-1} style={{ width: PAPER_PX, height, border: 0, display: "block" }} />
        </div>
      </div>
      <p className="border-t border-slate-200 px-3.5 py-2.5 text-xs text-slate-500">Papier 80 mm. Vente fictive : aucun stock, client ou montant n'est modifié.</p>
    </section>
  );
}
