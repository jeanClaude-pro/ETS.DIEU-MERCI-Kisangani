import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { CircleCheck, EyeOff, Lightbulb, Lock, Printer, RefreshCw, RotateCcw, Save, ScanEye, Send, Undo2 } from "lucide-react";
import { Alert, EmptyState, PageHeader, cx } from "../../components/ui";
import { useConnectivity } from "../../context/ConnectivityContext";
import { useAuth } from "../../hooks/useAuth";
import { SALE_SYSTEM_PROMO, formatReceiptDate, printHtmlDocumentsSequentially, type PrintDocumentKind } from "../../services/printService";
import {
  ReceiptConfigApiError, discardReceiptDraft, loadReceiptConfig, loadReceiptVersion, publishReceiptDraft, restoreReceiptVersion, saveReceiptDraft, type AdminReceiptConfig,
} from "../../services/receiptConfig/adminApi";
import {
  INITIAL_VERSION, LIMITS, REGION_CODES, createLine, lineTitle, resolveLines, sameContent, suggestionsFor, tidyContent, validateContent,
  type FieldErrors, type ReceiptContent, type ReceiptLine, type ReceiptScope, type RegionCode, type RegionOverride, type SectionName, type Suggestion,
} from "../../services/receiptConfig/model";
import { testDocumentHtml } from "../../services/receiptConfig/demo";
import { refreshReceiptConfig, type ReceiptLogo } from "../../services/receiptConfig/store";
import { LineList } from "./LineList";
import ReceiptPreview from "./ReceiptPreview";
import { HistoryPanel, LogoPanel, RegionPanel } from "./panels";
import { ConfirmDialog, Section, type ConfirmRequest } from "./parts";

type SectionId = "general" | "header" | "footer" | "logo" | "custom" | "regions" | "history";
interface Unsaved { revision: number; content: ReceiptContent }

const readUnsaved = (key: string): Unsaved | null => {
  try { return JSON.parse(sessionStorage.getItem(key) || "null") as Unsaved | null; } catch { return null; }
};
const writeUnsaved = (key: string, value: Unsaved | null) => {
  try { if (value) sessionStorage.setItem(key, JSON.stringify(value)); else sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
};
const savedContentOf = (config: AdminReceiptConfig) => config.draft?.content ?? config.published.content;
const failureText = (cause: unknown) => (cause instanceof Error ? cause.message : "Opération impossible.");

export default function ReceiptSettings() {
  const { activeUser } = useAuth();
  const online = useConnectivity().status === "online";
  const navigate = useNavigate();
  const storageKey = `receipt-settings:${activeUser?.id ?? ""}`;

  const [config, setConfig] = useState<AdminReceiptConfig | null>(null);
  const [content, setContent] = useState<ReceiptContent | null>(null);
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const [sections, setSections] = useState<Set<SectionId>>(() => new Set(["general", "header", "footer"]));
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionCode>("Bbbb");
  const [scope, setScope] = useState<ReceiptScope>("general");
  const [kind, setKind] = useState<PrintDocumentKind>("receipt");
  const [mobileView, setMobileView] = useState<"edit" | "preview">("edit");
  const [versionPreview, setVersionPreview] = useState<{ version: number; content: ReceiptContent } | null>(null);
  const [demoDate] = useState(() => new Date().toISOString());

  const addLogos = useCallback((list: readonly ReceiptLogo[]) => {
    if (list.length) setLogos((known) => ({ ...known, ...Object.fromEntries(list.map((logo) => [logo.id, logo.dataUrl])) }));
  }, []);
  /** Shows what the server holds, replacing whatever was being edited. */
  const accept = useCallback((next: AdminReceiptConfig) => {
    setConfig(next); setContent(savedContentOf(next)); addLogos(next.logos);
    setServerErrors({}); setFailure(null); setConflict(false); setVersionPreview(null);
  }, [addLogos]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await loadReceiptConfig();
      accept(next);
      const unsaved = readUnsaved(storageKey);
      if (!unsaved?.content?.header || sameContent(unsaved.content, savedContentOf(next))) return;
      setContent(unsaved.content);
      if (unsaved.revision === next.revision) toast.info("Vos modifications non enregistrées ont été retrouvées.");
      else setConflict(true);
    } catch (cause) { setLoadError(failureText(cause)); }
  }, [accept, storageKey]);
  useEffect(() => { void load(); }, [load]);

  const dirty = Boolean(config && content && !sameContent(content, savedContentOf(config)));
  const unpublished = Boolean(config && content && !sameContent(content, config.published.content));

  // Survives the inactivity sign-out, the back button and a reload.
  useEffect(() => {
    if (config && content) writeUnsaved(storageKey, dirty ? { revision: config.revision, content } : null);
  }, [config, content, dirty, storageKey]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onLink = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.origin !== location.origin || link.pathname === location.pathname || event.ctrlKey || event.metaKey || event.button !== 0) return;
      event.preventDefault(); event.stopPropagation();
      setConfirm({
        title: "Quitter sans enregistrer ?", action: "Quitter", danger: true,
        text: <p>Vos dernières modifications ne sont pas enregistrées dans le brouillon. Elles seront perdues.</p>,
        run: () => { writeUnsaved(storageKey, null); navigate(link.pathname + link.search); },
      });
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onLink, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", onLink, true); };
  }, [dirty, navigate, storageKey]);

  const errors = useMemo<FieldErrors>(() => (content ? { ...serverErrors, ...validateContent(content) } : {}), [content, serverErrors]);
  const suggestions = useMemo(() => (content ? suggestionsFor(content) : []), [content]);

  /* ----- Editing ----- */
  const edit = useCallback((change: (current: ReceiptContent) => ReceiptContent) => {
    setServerErrors({}); setVersionPreview(null);
    setContent((current) => (current ? change(current) : current));
  }, []);
  const changeLine = useCallback((id: string, patch: Partial<ReceiptLine>) => edit((current) => {
    const apply = (rows: ReceiptLine[]) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    return { ...current, header: apply(current.header), footer: apply(current.footer) };
  }), [edit]);
  const reorder = (section: SectionName, ids: string[]) => edit((current) => ({ ...current, [section]: ids.map((id) => current[section].find((row) => row.id === id)!) }));
  const move = (id: string, delta: number) => edit((current) => {
    const section: SectionName = current.header.some((row) => row.id === id) ? "header" : "footer";
    const rows = [...current[section]];
    const from = rows.findIndex((row) => row.id === id);
    const to = from + delta;
    if (to < 0 || to >= rows.length) return current;
    [rows[from], rows[to]] = [rows[to], rows[from]];
    return { ...current, [section]: rows };
  });
  const removeLine = (line: ReceiptLine) => edit((current) => ({
    ...current,
    header: current.header.filter((row) => row.id !== line.id),
    footer: current.footer.filter((row) => row.id !== line.id),
    regions: Object.fromEntries(REGION_CODES.map((code) => [code, current.regions[code].filter((own) => own.lineId !== line.id)])) as ReceiptContent["regions"],
  }));
  const placeLine = (line: ReceiptLine) => edit((current) => {
    const inHeader = current.header.some((row) => row.id === line.id);
    const moved = { ...line, joinPrevious: false, value: inHeader ? line.value : line.value.replace(/\n/g, " ") };
    return inHeader
      ? { ...current, header: current.header.filter((row) => row.id !== line.id), footer: [...current.footer, moved] }
      : { ...current, footer: current.footer.filter((row) => row.id !== line.id), header: [...current.header, moved] };
  });

  const reveal = (section: SectionId, lineId?: string) => {
    setSections((open) => new Set(open).add(section));
    setMobileView("edit");
    if (lineId) setOpenLine(lineId);
    window.setTimeout(() => {
      document.getElementById(lineId ? `line-${lineId}` : `section-${section}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (lineId) document.getElementById(`${lineId}-value`)?.focus({ preventScroll: true });
    }, 80);
  };
  const addLine = (type: string, section: SectionName) => {
    if (type === "logo") { reveal("logo"); return; }
    const line = createLine(type);
    edit((current) => ({ ...current, [section]: [...current[section], line] }));
    reveal(section, line.id);
  };
  const followSuggestion = ({ type, section, reason }: Suggestion) => {
    if (type === "logo") {
      const line = content?.header.find((row) => row.type === "logo");
      if (reason === "hidden" && line) changeLine(line.id, { visible: true });
      return reveal("logo");
    }
    const existing = type === "custom" ? undefined : content?.[section].find((row) => row.type === type);
    if (!existing) return addLine(type, section);
    changeLine(existing.id, { visible: true });
    reveal(section, existing.id);
  };
  const applyLogo = (logo: ReceiptLogo) => {
    addLogos([logo]);
    edit((current) => (current.header.some((row) => row.type === "logo")
      ? { ...current, header: current.header.map((row) => (row.type === "logo" ? { ...row, value: logo.id, visible: true } : row)) }
      : { ...current, header: [createLine("logo", { value: logo.id }), ...current.header] }));
  };
  const override = (code: RegionCode, lineId: string, value: RegionOverride | null, logo?: ReceiptLogo) => {
    if (logo) addLogos([logo]);
    setScope(code);
    edit((current) => {
      const others = current.regions[code].filter((own) => own.lineId !== lineId);
      return { ...current, regions: { ...current.regions, [code]: value ? [...others, value] : others } };
    });
  };
  const addRegional = (code: RegionCode, section: SectionName) => {
    const line = createLine("custom", { visible: false });
    setScope(code);
    edit((current) => ({
      ...current, [section]: [...current[section], line],
      regions: { ...current.regions, [code]: [...current.regions[code], { lineId: line.id, label: "", value: "", visible: true }] },
    }));
  };

  /* ----- Server actions ----- */
  const act = async (work: () => Promise<void>) => {
    setBusy(true); setFailure(null);
    try { await work(); }
    catch (cause) {
      if (cause instanceof ReceiptConfigApiError) {
        setServerErrors(cause.fieldErrors);
        if (cause.code === "REVISION_CONFLICT") { setConflict(true); return; }
      }
      setFailure(failureText(cause));
      toast.error(failureText(cause));
    } finally { setBusy(false); }
  };
  const stopOnErrors = (): boolean => {
    const [path] = Object.keys(errors);
    if (!path || !content) return false;
    toast.error("Corrigez les informations signalées en rouge.");
    const [first, second] = path.split(".");
    if (REGION_CODES.includes(first as RegionCode)) { setRegion(first as RegionCode); reveal("regions"); }
    else if (first === "logo") reveal("logo");
    else if (first === "custom" && !second) reveal("custom");
    else reveal(content.footer.some((row) => row.id === first) ? "footer" : "header", first);
    return true;
  };
  const saveDraft = () => {
    if (!config || !content || stopOnErrors()) return;
    void act(async () => { accept(await saveReceiptDraft(tidyContent(content), config.revision)); toast.success("Brouillon enregistré. Les reçus de caisse n'ont pas changé."); });
  };
  const publish = () => {
    if (!config || !content || stopOnErrors()) return;
    setConfirm({
      title: "Publier les modifications ?", action: "Publier les modifications",
      text: <><p>Tous les reçus, souches, bons et PDF utiliseront cet en-tête et ce pied de page, sur toutes les caisses.</p><p>Les anciens reçus réimprimés auront aussi cette présentation. Leurs articles, montants, dates et numéros ne changent pas.</p></>,
      run: () => act(async () => {
        let current = config;
        if (dirty || !config.draft) { current = await saveReceiptDraft(tidyContent(content), config.revision); accept(current); }
        const next = await publishReceiptDraft(current.revision);
        accept(next);
        toast.success(`Version ${next.published.version} en service.`);
        await refreshReceiptConfig().catch(() => undefined);
      }),
    });
  };
  const discard = () => {
    if (!config) return;
    setConfirm({
      title: "Annuler les modifications ?", action: "Annuler les modifications", danger: true,
      text: <p>{config.draft ? `Le brouillon et vos dernières modifications seront supprimés. La version ${config.published.version}, en service, ne change pas.` : `Vous reviendrez à la version ${config.published.version}, en service.`}</p>,
      run: () => act(async () => { accept(config.draft ? await discardReceiptDraft(config.revision) : config); toast.info("Modifications annulées."); }),
    });
  };
  const restore = (version: number) => {
    if (!config) return;
    const reset = version === INITIAL_VERSION;
    setConfirm({
      title: reset ? "Réinitialiser les paramètres ?" : `Restaurer la version ${version} ?`, action: reset ? "Réinitialiser les paramètres" : "Restaurer la configuration",
      text: <><p>{reset ? "Le reçu d'origine" : `La version ${version}`} remplacera votre brouillon. Rien ne change sur les reçus tant que vous n'avez pas publié.</p>{unpublished && <p className="font-medium text-amber-800">Vos modifications en cours seront remplacées.</p>}</>,
      run: () => act(async () => { accept(await restoreReceiptVersion(version, config.revision)); toast.success("Configuration chargée dans le brouillon. Vérifiez l'aperçu puis publiez."); }),
    });
  };
  const previewVersion = (version: number) => void act(async () => {
    const loaded = await loadReceiptVersion(version);
    addLogos(loaded.logos);
    setVersionPreview({ version, content: loaded.content });
    setMobileView("preview");
  });
  const keepMine = () => void act(async () => {
    const next = await loadReceiptConfig();
    setConfig(next); addLogos(next.logos); setConflict(false);
    toast.info("Vos modifications sont conservées. Vérifiez-les avant d'enregistrer.");
  });

  const shownContent = versionPreview?.content ?? content;
  const printTest = () => {
    if (!shownContent) return;
    void printHtmlDocumentsSequentially([testDocumentHtml(kind, shownContent, scope, logos, new Date().toISOString())])
      .catch((cause: unknown) => toast.error(cause instanceof Error && cause.message.includes("bloquée")
        ? "Fenêtre d'impression bloquée. Autorisez les fenêtres pour ce site puis réessayez." : "L'impression du test n'a pas pu démarrer."));
  };

  const header = (
    <PageHeader eyebrow="Administration" title="Configuration des reçus" description="Modifiez ce qui est imprimé en haut et en bas des reçus, puis publiez."
      meta={config && content && (
        <>
          <span className="ui-badge ui-badge-success">Version {config.published.version} en service</span>
          {dirty ? <span className="ui-badge ui-badge-warning">Modifications non enregistrées</span> : config.draft && <span className="ui-badge ui-badge-info">Brouillon enregistré</span>}
          <span className="text-xs text-slate-500">
            {config.draft ? `Brouillon du ${formatReceiptDate(config.draft.updatedAt)}${config.draft.updatedBy ? ` par ${config.draft.updatedBy}` : ""}`
              : config.published.publishedAt ? `Publiée le ${formatReceiptDate(config.published.publishedAt)}${config.published.publishedBy ? ` par ${config.published.publishedBy}` : ""}` : "Reçu d'origine"}
          </span>
        </>
      )}
      actions={config && content && (
        <>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={printTest}><Printer /> Imprimer un test</button>
          <button type="button" className="ui-btn ui-btn-secondary" disabled={!unpublished || busy || !online} onClick={discard}><Undo2 /> Annuler les modifications</button>
        </>
      )} />
  );

  if (loadError) {
    return (
      <div className="ui-page">{header}
        <div className="ui-card"><EmptyState icon={RefreshCw} title="Configuration indisponible" description={loadError} action={<button type="button" className="ui-btn ui-btn-primary" onClick={() => void load()}><RefreshCw /> Réessayer</button>} /></div>
      </div>
    );
  }
  if (!config || !content || !shownContent) {
    return (
      <div className="ui-page">{header}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]" role="status" aria-label="Chargement de la configuration">
          <div className="space-y-4">{[0, 1, 2].map((row) => <div key={row} className="ui-skeleton h-36" />)}</div><div className="ui-skeleton h-96" />
        </div>
      </div>
    );
  }

  const customs = [...content.header, ...content.footer].filter((row) => row.type === "custom");
  const overriddenIds = new Set(REGION_CODES.flatMap((code) => content.regions[code].map((own) => own.lineId)));
  const regionOnlyIds = new Set([...content.header, ...content.footer].filter((row) => !row.visible && !row.value && overriddenIds.has(row.id)).map((row) => row.id));
  const printed = resolveLines(content, "general");
  const hidden = [...content.header, ...content.footer].filter((row) => !row.visible && !regionOnlyIds.has(row.id));
  const toggle = (id: SectionId) => () => setSections((open) => { const next = new Set(open); if (!next.delete(id)) next.add(id); return next; });
  const listProps = {
    openId: openLine, errors, customCount: customs.length, regionOnlyIds, onOpen: setOpenLine, onChange: changeLine, onMove: move, onRemove: removeLine, onPlace: placeLine, onAdd: addLine,
  };
  const saveButtons = (
    <>
      <button type="button" className="ui-btn ui-btn-secondary flex-1" disabled={!dirty || busy || !online || conflict} onClick={saveDraft}><Save /> <span className="sm:hidden">Brouillon</span><span className="hidden sm:inline">Enregistrer le brouillon</span></button>
      <button type="button" className="ui-btn ui-btn-primary flex-1" disabled={!unpublished || busy || !online || conflict} onClick={publish}><Send /> <span className="sm:hidden">Publier</span><span className="hidden sm:inline">Publier les modifications</span></button>
    </>
  );

  return (
    <div className="ui-page pb-28 lg:pb-7">
      {header}
      {!online && <Alert tone="warning" title="Hors connexion">Vous pouvez préparer vos modifications. L'enregistrement et la publication demandent une connexion.</Alert>}
      {conflict && (
        <Alert tone="warning" title="La configuration a changé entre-temps">
          Un autre administrateur a enregistré ou publié pendant vos modifications. Choisissez laquelle garder à l'écran.
          <span className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => { writeUnsaved(storageKey, null); void load(); }}>Charger la version enregistrée</button>
            <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={busy} onClick={keepMine}>Garder mes modifications</button>
          </span>
        </Alert>
      )}
      {failure && <Alert tone="danger" onDismiss={() => setFailure(null)}>{failure}</Alert>}

      <div className="ui-segmented w-full lg:hidden" role="group" aria-label="Affichage">
        <button type="button" className="ui-segment" aria-pressed={mobileView === "edit"} onClick={() => setMobileView("edit")}>Modifier</button>
        <button type="button" className="ui-segment" aria-pressed={mobileView === "preview"} onClick={() => setMobileView("preview")}>Aperçu</button>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22.5rem]">
        <div className={cx("min-w-0 space-y-4", mobileView === "preview" && "hidden lg:block")}>
          <Section id="general" title="Informations générales" description="Ce qui est imprimé aujourd'hui et ce qui peut être ajouté." open={sections.has("general")} onToggle={toggle("general")}>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <h3 className="ui-kicker flex items-center gap-1.5"><CircleCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />Imprimé ({printed.header.length + printed.footer.length})</h3>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {[...printed.header.map((line) => ({ line, section: "header" as const })), ...printed.footer.map((line) => ({ line, section: "footer" as const }))].map(({ line, section }) => (
                    <li key={line.id}><button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => reveal(line.type === "logo" ? "logo" : section, line.type === "logo" ? undefined : line.id)}>{lineTitle(line)}</button></li>
                  ))}
                </ul>
                {hidden.length > 0 && (
                  <><h3 className="ui-kicker mt-4 flex items-center gap-1.5"><EyeOff className="h-3.5 w-3.5" aria-hidden="true" />Masqué ({hidden.length})</h3>
                    <p className="mt-1.5 text-sm text-slate-600">{hidden.map(lineTitle).join(", ")}</p></>
                )}
                <p className="mt-4 flex gap-2 text-xs text-slate-500"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span>Toujours imprimés : numéro de reçu, date, client, vendeur, articles, montants, paiement et taux. La mention du logiciel (« {SALE_SYSTEM_PROMO.split("\n")[0]} ») n'est pas modifiable ici.</span></p>
              </div>
              <div>
                <h3 className="ui-kicker flex items-center gap-1.5"><Lightbulb className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />Suggestions</h3>
                {suggestions.length ? (
                  <ul className="mt-2 space-y-1">
                    {suggestions.slice(0, 6).map((suggestion) => (
                      <li key={suggestion.type}><button type="button" onClick={() => followSuggestion(suggestion)} className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">+ {suggestion.text}</button></li>
                    ))}
                  </ul>
                ) : <p className="mt-2 text-sm text-slate-600">Toutes les informations utiles sont présentes.</p>}
              </div>
            </div>
          </Section>
          <Section id="header" title="En-tête" description="Identité et coordonnées, en haut du reçu." open={sections.has("header")} onToggle={toggle("header")}>
            {errors.businessName && <Alert tone="danger" className="mb-3">{errors.businessName}</Alert>}
            <LineList section="header" lines={content.header} onReorder={(ids) => reorder("header", ids)} {...listProps} />
          </Section>
          <Section id="footer" title="Pied de page" description="Remerciements, conditions et messages, en bas du reçu." open={sections.has("footer")} onToggle={toggle("footer")}>
            <LineList section="footer" lines={content.footer} onReorder={(ids) => reorder("footer", ids)} {...listProps} />
          </Section>
          <Section id="logo" title="Logo et apparence" description="Image imprimée en noir et blanc." open={sections.has("logo")} onToggle={toggle("logo")}>
            <LogoPanel line={content.header.find((row) => row.type === "logo")} logos={logos} disabled={!online} onUploaded={applyLogo} onChange={changeLine} onRemove={removeLine} />
          </Section>
          <Section id="custom" title="Informations personnalisées" description="Vos propres lignes, en en-tête ou en pied de page." badge={customs.length > 0 && <span className="ui-badge ui-badge-neutral">{customs.length}</span>} open={sections.has("custom")} onToggle={toggle("custom")}>
            {errors.custom && <Alert tone="danger" className="mb-3">{errors.custom}</Alert>}
            {customs.length > 0 && (
              <ul className="mb-3 space-y-2">
                {customs.map((line) => {
                  const section: SectionName = content.header.includes(line) ? "header" : "footer";
                  const regional = regionOnlyIds.has(line.id);
                  return (
                    <li key={line.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
                      <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{lineTitle(line)}</span><span className="block text-xs text-slate-500">{section === "header" ? "En-tête" : "Pied de page"}{regional ? " · une région seulement" : line.visible ? "" : " · masqué"}</span></span>
                      <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => (regional ? reveal("regions") : reveal(section, line.id))}>Modifier</button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button type="button" className="ui-btn ui-btn-secondary" disabled={customs.length >= LIMITS.customFields} onClick={() => addLine("custom", "footer")}>+ Ajouter une information personnalisée</button>
            <p className="ui-help">{LIMITS.customFields} au maximum. Exemples : « Service clientèle : … », « Suivez-nous sur Facebook : … ».</p>
          </Section>
          <Section id="regions" title="Configuration régionale" description="Coordonnées propres à Butembo ou à la Chine." badge={overriddenIds.size > 0 && <span className="ui-badge ui-badge-info">Active</span>} open={sections.has("regions")} onToggle={toggle("regions")}>
            <RegionPanel content={content} region={region} onRegion={(code) => { setRegion(code); setScope(code); }} errors={errors} logos={logos} disabled={!online} customCount={customs.length} onOverride={override} onAddRegional={addRegional} />
          </Section>
          <Section id="history" title="Historique des versions" description="Chaque publication est conservée : vous pouvez la consulter ou la reprendre." open={sections.has("history")} onToggle={toggle("history")}>
            <HistoryPanel publishedVersion={config.published.version} disabled={busy || !online} onPreview={previewVersion} onRestore={restore} />
            <div className="mt-4 border-t border-slate-200 pt-4">
              <button type="button" className="ui-btn ui-btn-danger-outline" disabled={busy || !online} onClick={() => restore(INITIAL_VERSION)}><RotateCcw /> Réinitialiser les paramètres</button>
              <p className="ui-help">Recharge le reçu d'origine dans le brouillon.</p>
            </div>
          </Section>
        </div>

        <aside className={cx("min-w-0 space-y-3 lg:sticky lg:top-20", mobileView === "edit" && "hidden lg:block")}>
          <ReceiptPreview content={shownContent} logos={logos} scope={scope} onScope={setScope} kind={kind} onKind={setKind} createdAt={demoDate} versionPreview={versionPreview?.version ?? null} onCloseVersion={() => setVersionPreview(null)} />
          <div className="hidden gap-2 lg:flex lg:flex-col">{saveButtons}</div>
        </aside>
      </div>

      <div className="pos-checkout-bar lg:hidden"><div className="flex items-center gap-2 px-4 py-2.5">
        {mobileView === "edit" && <button type="button" className="ui-icon-btn" onClick={() => setMobileView("preview")} aria-label="Voir l'aperçu"><ScanEye /></button>}
        {saveButtons}
      </div></div>
      {confirm && <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
