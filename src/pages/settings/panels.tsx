import { useEffect, useId, useRef, useState } from "react";
import { Eye, History, ImagePlus, MapPin, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Alert, EmptyState, cx } from "../../components/ui";
import { formatReceiptDate } from "../../services/printService";
import { listReceiptVersions, uploadReceiptLogo, type VersionSummary } from "../../services/receiptConfig/adminApi";
import { ACCEPTED_LOGO_TYPES, prepareLogo } from "../../services/receiptConfig/logoImage";
import type { ReceiptLogo } from "../../services/receiptConfig/store";
import { LIMITS, SCOPE_LABELS, fieldInfo, lineTitle, type FieldErrors, type ReceiptContent, type ReceiptLine, type RegionCode, type RegionOverride, type SectionName } from "../../services/receiptConfig/model";
import { AlignSize, ContentFields, type LineChange } from "./LineList";
import { Switch } from "./parts";

function LogoUpload({ hasLogo, disabled, onUploaded }: { hasLogo: boolean; disabled: boolean; onUploaded: (logo: ReceiptLogo) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choose = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError(null);
    try { onUploaded(await uploadReceiptLogo(await prepareLogo(file))); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Import impossible."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <div>
      <input ref={input} type="file" accept={ACCEPTED_LOGO_TYPES.join(",")} className="sr-only" tabIndex={-1} aria-label="Fichier du logo" onChange={(event) => void choose(event.target.files?.[0])} />
      <button type="button" className="ui-btn ui-btn-secondary" disabled={busy || disabled} onClick={() => input.current?.click()}><ImagePlus /> {busy ? "Préparation…" : hasLogo ? "Remplacer le logo" : "Importer un logo"}</button>
      {error && <p className="ui-error-text" role="alert">{error}</p>}
    </div>
  );
}

const LogoImage = ({ source, muted }: { source?: string; muted?: boolean }) => (
  <div className="grid min-h-28 place-items-center rounded-lg border border-slate-200 always-white bg-white p-3">
    {source ? <img src={source} alt="Logo imprimé sur le reçu" className={cx("max-h-28 max-w-full object-contain", muted && "opacity-40")} /> : <span className="text-sm text-slate-500">Aucun logo</span>}
  </div>
);

export function LogoPanel({ line, logos, disabled, onUploaded, onChange, onRemove }: {
  line?: ReceiptLine; logos: Record<string, string>; disabled: boolean; onUploaded: (logo: ReceiptLogo) => void; onChange: LineChange; onRemove: (line: ReceiptLine) => void;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <LogoImage source={line && logos[line.value]} muted={line && !line.visible} />
      <div className="space-y-4">
        <div className="flex flex-wrap items-start gap-2">
          <LogoUpload hasLogo={Boolean(line?.value)} disabled={disabled} onUploaded={onUploaded} />
          {line && <button type="button" className="ui-btn ui-btn-danger-outline" onClick={() => onRemove(line)}><Trash2 /> Supprimer</button>}
        </div>
        <p className="ui-help">PNG, JPEG ou WebP. L'image est recadrée et convertie en noir et blanc pour l'imprimante. Un dessin simple et contrasté s'imprime mieux.</p>
        {line && (
          <>
            <div className="grid gap-2">
              <Switch checked={line.visible} onChange={(visible) => onChange(line.id, { visible })} label="Afficher le logo sur le reçu" />
              <Switch checked={line.onStub} onChange={(onStub) => onChange(line.id, { onStub })} label="Aussi sur la souche" hint="En petit format" />
            </div>
            <AlignSize line={line} onChange={onChange} sizeLabel="Taille imprimée" />
          </>
        )}
      </div>
    </div>
  );
}

function RegionRow({ line, section, region, own, errors, logos, disabled, onOverride }: {
  line: ReceiptLine; section: SectionName; region: RegionCode; own?: RegionOverride; errors: FieldErrors; logos: Record<string, string>; disabled: boolean;
  onOverride: (region: RegionCode, lineId: string, value: RegionOverride | null, logo?: ReceiptLogo) => void;
}) {
  const id = useId();
  const title = lineTitle(own && line.type === "custom" ? { ...line, label: own.label || line.label, value: own.value || line.value } : line);
  const set = (patch: Partial<RegionOverride>) => onOverride(region, line.id, { ...own!, ...patch });
  const generalText = line.type === "logo" ? (line.value && line.visible ? "Logo général" : "Aucun logo") : line.visible && line.value ? `${line.label ? `${line.label} ` : ""}${line.value.replace(/\n/g, " / ")}` : "Non affiché";
  return (
    <li className={cx("rounded-lg border p-3", own ? "border-blue-200 bg-blue-50/40" : "border-slate-200 bg-white")}>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0"><p className="text-sm font-medium text-slate-900">{title}</p>{!own && <p className="truncate text-xs text-slate-500">{generalText}</p>}</div>
        <Switch checked={!own} label="Utiliser la configuration générale"
          onChange={(general) => onOverride(region, line.id, general ? null : { lineId: line.id, label: line.label, value: line.value, visible: line.visible || !line.value })} />
      </div>
      {own && (
        <div className="mt-3 space-y-3 border-t border-blue-100 pt-3">
          {line.type === "logo" ? (
            <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <LogoImage source={logos[own.value]} muted={!own.visible} />
              <LogoUpload hasLogo={Boolean(own.value)} disabled={disabled} onUploaded={(logo) => onOverride(region, line.id, { ...own, value: logo.id, visible: true }, logo)} />
            </div>
          ) : <ContentFields id={id} type={line.type} section={section} label={own.label} value={own.value} errors={errors} errorKey={`${region}.${line.id}`} onChange={set} />}
          <Switch checked={own.visible} onChange={(visible) => set({ visible })} label="Afficher dans cette région" />
          {errors[`${region}.${line.id}`] && <p className="ui-error-text">{errors[`${region}.${line.id}`]}</p>}
        </div>
      )}
    </li>
  );
}

export function RegionPanel({ content, region, onRegion, errors, logos, disabled, customCount, onOverride, onAddRegional }: {
  content: ReceiptContent; region: RegionCode; onRegion: (region: RegionCode) => void; errors: FieldErrors; logos: Record<string, string>; disabled: boolean; customCount: number;
  onOverride: (region: RegionCode, lineId: string, value: RegionOverride | null, logo?: ReceiptLogo) => void; onAddRegional: (region: RegionCode, section: SectionName) => void;
}) {
  const overrides = new Map(content.regions[region].map((own) => [own.lineId, own]));
  return (
    <div className="space-y-4">
      <div className="ui-segmented w-full" role="group" aria-label="Région">
        {(["Bbbb", "Cnnn"] as const).map((code) => (
          <button key={code} type="button" className="ui-segment" aria-pressed={region === code} onClick={() => onRegion(code)}>
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />{SCOPE_LABELS[code]}{content.regions[code].length > 0 && ` (${content.regions[code].length})`}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600">Une vente dont tous les articles viennent de cette région utilise ces valeurs. Une vente mixte garde la configuration générale.</p>
      {(["header", "footer"] as const).map((section) => (
        <div key={section}>
          <h3 className="ui-kicker mb-2">{section === "header" ? "En-tête" : "Pied de page"}</h3>
          <ul className="space-y-2">
            {content[section].filter((line) => overrides.has(line.id) || line.value).map((line) => (
              <RegionRow key={`${region}-${line.id}`} line={line} section={section} region={region} own={overrides.get(line.id)} errors={errors} logos={logos} disabled={disabled} onOverride={onOverride} />
            ))}
          </ul>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm mt-2" disabled={customCount >= LIMITS.customFields} onClick={() => onAddRegional(region, section)}><Plus /> Ajouter pour cette région seulement</button>
        </div>
      ))}
    </div>
  );
}

const describeField = (path: string): string => {
  if (path === "header.order") return "ordre de l'en-tête";
  if (path === "footer.order") return "ordre du pied de page";
  const [region, id] = path.includes(".") ? path.split(".") : ["", path];
  const name = fieldInfo(id.startsWith("custom-") ? "custom" : id).name;
  return region ? `${name} (${region === "Bbbb" ? "Butembo" : "Chine"})` : name;
};

export function HistoryPanel({ publishedVersion, disabled, onPreview, onRestore }: {
  publishedVersion: number; disabled: boolean; onPreview: (version: number) => void; onRestore: (version: number) => void;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ versions: VersionSummary[]; totalPages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Also reloads when a new version goes live.
  useEffect(() => {
    let cancelled = false;
    listReceiptVersions(page).then((result) => {
      if (cancelled) return;
      setData({ versions: result.versions, totalPages: result.pagination.totalPages });
      setError(null);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Historique indisponible.");
    });
    return () => { cancelled = true; };
  }, [page, publishedVersion]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!data) return <div className="space-y-2" role="status" aria-label="Chargement de l'historique">{[0, 1, 2].map((row) => <div key={row} className="ui-skeleton h-16" />)}</div>;
  if (!data.versions.length) return <EmptyState icon={History} title="Aucune version" />;
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {data.versions.map((version) => {
          const changed = [...new Set((version.changedFields ?? []).map(describeField))];
          return (
            <li key={version.version} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">Version {version.version}
                  {version.version === publishedVersion && <span className="ui-badge ui-badge-success">En service</span>}
                  {version.source === "initial" && <span className="ui-badge ui-badge-neutral">Reçu d'origine</span>}
                </p>
                <p className="text-xs text-slate-500">
                  {version.publishedAt ? `Publiée le ${formatReceiptDate(version.publishedAt)} par ${version.publishedBy ?? "un administrateur"}` : "Présentation utilisée avant ce module"}
                  {version.sameAs && ` · reprise de la version ${version.sameAs}`}
                </p>
                {changed.length > 0 && <p className="mt-0.5 text-xs text-slate-600">Modifié : {changed.slice(0, 5).join(", ")}{changed.length > 5 && ` et ${changed.length - 5} autres`}</p>}
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onPreview(version.version)}><Eye /> Aperçu</button>
                {version.version !== publishedVersion && <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={disabled} onClick={() => onRestore(version.version)}><RotateCcw /> Restaurer</button>}
              </div>
            </li>
          );
        })}
      </ul>
      {data.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</button>
          <span className="text-sm tabular-nums text-slate-600">Page {page} / {data.totalPages}</span>
          <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Suivant</button>
        </div>
      )}
    </div>
  );
}
