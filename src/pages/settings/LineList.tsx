import { useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, Trash2 } from "lucide-react";
import { cx } from "../../components/ui";
import { FOOTER_EXAMPLES, FOOTER_FIELDS, HEADER_FIELDS, LIMITS, fieldInfo, lineTitle, type FieldErrors, type LineAlign, type LineSize, type ReceiptLine, type SectionName } from "../../services/receiptConfig/model";
import { Choice, Switch } from "./parts";

const ALIGN_OPTIONS: { value: LineAlign; label: React.ReactNode; title: string }[] = [
  { value: "left", label: <AlignLeft className="h-4 w-4" />, title: "Aligné à gauche" },
  { value: "center", label: <AlignCenter className="h-4 w-4" />, title: "Centré" },
  { value: "right", label: <AlignRight className="h-4 w-4" />, title: "Aligné à droite" },
];
const SIZE_OPTIONS: { value: LineSize; label: string }[] = [
  { value: "small", label: "Petite" }, { value: "normal", label: "Normale" }, { value: "large", label: "Grande" }, { value: "xlarge", label: "Très grande" },
];

export type LineChange = (id: string, patch: Partial<ReceiptLine>) => void;

export function AlignSize({ line, onChange, sizeLabel = "Taille" }: { line: ReceiptLine; onChange: LineChange; sizeLabel?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
      <Choice label="Alignement" value={line.align} options={ALIGN_OPTIONS} onChange={(align) => onChange(line.id, { align })} />
      <Choice label={sizeLabel} value={line.size} options={SIZE_OPTIONS} onChange={(size) => onChange(line.id, { size })} />
    </div>
  );
}

/** Content of a line: optional leading text + value. Shared with regions. */
export function ContentFields({ id, type, section, label, value, errors, errorKey, onChange }: {
  id: string; type: string; section: SectionName; label: string; value: string; errors: FieldErrors; errorKey: string;
  onChange: (patch: { label?: string; value?: string }) => void;
}) {
  const info = fieldInfo(type);
  const max = LIMITS[section];
  const valueError = errors[`${errorKey}.value`];
  const labelError = errors[`${errorKey}.label`];
  const shared = {
    id: `${id}-value`, value, maxLength: max, placeholder: info.placeholder ?? "", "aria-invalid": Boolean(valueError), "aria-describedby": `${id}-help`,
    className: cx("ui-input", valueError && "ui-input-error"),
  };
  return (
    <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
      <div>
        <label className="ui-label" htmlFor={`${id}-label`}>Texte avant</label>
        <input id={`${id}-label`} className={cx("ui-input", labelError && "ui-input-error")} value={label} maxLength={LIMITS.label} placeholder="Facultatif" onChange={(event) => onChange({ label: event.target.value })} />
        {labelError && <p className="ui-error-text">{labelError}</p>}
      </div>
      <div>
        <label className="ui-label" htmlFor={`${id}-value`}>Contenu</label>
        {section === "footer"
          ? <textarea {...shared} rows={2} style={{ minHeight: "4.25rem" }} onChange={(event) => onChange({ value: event.target.value })} />
          : <input {...shared} onChange={(event) => onChange({ value: event.target.value })} />}
        <div id={`${id}-help`} className="flex justify-between gap-3">
          {valueError ? <p className="ui-error-text">{valueError}</p> : <p className="ui-help">{info.description}</p>}
          {value.length > max * .7 && <p className="ui-help tabular-nums">{value.length}/{max}</p>}
        </div>
        {FOOTER_EXAMPLES[type] && !value.trim() && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {FOOTER_EXAMPLES[type].map((example) => (
              <button key={example} type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onChange({ value: example })}>{example}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface RowProps {
  line: ReceiptLine; section: SectionName; index: number; count: number; open: boolean; errors: FieldErrors; regionOnly: boolean;
  onOpen: (id: string | null) => void; onChange: LineChange; onMove: (id: string, delta: number) => void; onRemove: (line: ReceiptLine) => void; onPlace: (line: ReceiptLine) => void;
}

function LineRow({ line, section, index, count, open, errors, regionOnly, onOpen, onChange, onMove, onRemove, onPlace }: RowProps) {
  const controls = useDragControls();
  const title = lineTitle(line);
  const isLogo = line.type === "logo";
  const invalid = Object.keys(errors).some((path) => path === line.id || path.startsWith(`${line.id}.`));
  const excerpt = isLogo ? "Réglages dans « Logo et apparence »" : regionOnly ? "Affiché dans une région seulement" : line.value ? `${line.label ? `${line.label} ` : ""}${line.value.replace(/\n/g, " / ")}` : "Vide";
  return (
    <Reorder.Item as="li" value={line.id} dragListener={false} dragControls={controls} layout="position" transition={{ duration: .15 }} id={`line-${line.id}`}
      className={cx("rounded-lg border bg-white", invalid ? "border-red-300" : open ? "border-blue-300" : "border-slate-200")}>
      <div className="flex min-w-0 items-center gap-1 p-1.5">
        <span onPointerDown={(event) => controls.start(event)} className="grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center text-slate-400 hover:text-slate-600 active:cursor-grabbing" title="Glisser pour déplacer" aria-hidden="true">
          <GripVertical className="h-4 w-4" />
        </span>
        <button type="button" onClick={() => onOpen(open ? null : line.id)} aria-expanded={open} className="min-w-0 flex-1 rounded-md px-1.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
          <span className="flex items-center gap-1.5">
            <span className={cx("truncate text-sm font-medium", line.visible ? "text-slate-900" : "text-slate-500")}>{title}</span>
            {!line.visible && !regionOnly && <span className="ui-tag">Masqué</span>}
            {line.onStub && line.visible && <span className="ui-tag" title="Aussi sur la souche">Souche</span>}
          </span>
          <span className="block truncate text-xs text-slate-500">{excerpt}</span>
        </button>
        <span className="hidden shrink-0 sm:flex">
          <button type="button" className="ui-icon-btn" disabled={index === 0} onClick={() => onMove(line.id, -1)} aria-label={`Monter ${title}`} title="Monter"><ArrowUp /></button>
          <button type="button" className="ui-icon-btn" disabled={index === count - 1} onClick={() => onMove(line.id, 1)} aria-label={`Descendre ${title}`} title="Descendre"><ArrowDown /></button>
        </span>
        <Switch labelHidden checked={line.visible} onChange={(visible) => { onChange(line.id, { visible }); if (visible && !line.value.trim() && !isLogo) onOpen(line.id); }} label={`Afficher ${title}`} />
        <button type="button" className="ui-icon-btn" onClick={() => onOpen(open ? null : line.id)} aria-label={`${open ? "Fermer" : "Modifier"} ${title}`}><ChevronDown className={cx("transition-transform", open && "rotate-180")} /></button>
      </div>
      {open && (
        <div className="space-y-4 border-t border-slate-100 p-3 sm:p-4">
          {isLogo ? <p className="text-sm text-slate-600">Importez l'image et choisissez sa taille dans la section « Logo et apparence ». Sa position se règle ici.</p> : (
            <>
              <ContentFields id={line.id} type={line.type} section={section} label={line.label} value={line.value} errors={errors} errorKey={line.id} onChange={(patch) => onChange(line.id, patch)} />
              <AlignSize line={line} onChange={onChange} />
              <div className="grid gap-2 sm:grid-cols-2">
                <Switch checked={line.bold} onChange={(bold) => onChange(line.id, { bold })} label="Gras" />
                <Switch checked={line.uppercase} onChange={(uppercase) => onChange(line.id, { uppercase })} label="Majuscules" />
                <Switch checked={line.onStub} onChange={(onStub) => onChange(line.id, { onStub })} label="Aussi sur la souche" hint="En petit format" />
                {index > 0 && <Switch checked={line.joinPrevious} onChange={(joinPrevious) => onChange(line.id, { joinPrevious })} label="Sur la ligne précédente" hint="Séparé par un point : A · B" />}
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            <span className="flex gap-2 sm:hidden">
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={index === 0} onClick={() => onMove(line.id, -1)}><ArrowUp /> Monter</button>
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" disabled={index === count - 1} onClick={() => onMove(line.id, 1)}><ArrowDown /> Descendre</button>
            </span>
            {line.type === "custom" && (
              <button type="button" className="ui-btn ui-btn-secondary ui-btn-sm" onClick={() => onPlace(line)}>
                {section === "header" ? "Déplacer vers le pied de page" : "Déplacer vers l'en-tête"}
              </button>
            )}
            <button type="button" className="ui-btn ui-btn-danger-outline ui-btn-sm" onClick={() => onRemove(line)}><Trash2 /> Retirer</button>
          </div>
        </div>
      )}
    </Reorder.Item>
  );
}

export function LineList({ section, lines, openId, errors, customCount, regionOnlyIds, onReorder, onAdd, ...rowProps }: {
  section: SectionName; lines: ReceiptLine[]; openId: string | null; errors: FieldErrors; customCount: number; regionOnlyIds: Set<string>;
  onReorder: (ids: string[]) => void; onAdd: (type: string, section: SectionName) => void;
} & Pick<RowProps, "onOpen" | "onChange" | "onMove" | "onRemove" | "onPlace">) {
  const [adding, setAdding] = useState(false);
  const present = new Set(lines.map((line) => line.type));
  const missing = (section === "header" ? HEADER_FIELDS : FOOTER_FIELDS).filter((field) => !present.has(field.type));
  const add = (type: string) => { setAdding(false); onAdd(type, section); };
  return (
    <div>
      {lines.length === 0 && <p className="mb-3 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">Aucune ligne. Rien ne sera imprimé à cet endroit.</p>}
      <Reorder.Group as="ul" axis="y" values={lines.map((line) => line.id)} onReorder={onReorder} className="space-y-2">
        {lines.map((line, index) => (
          <LineRow key={line.id} line={line} section={section} index={index} count={lines.length} open={openId === line.id} errors={errors} regionOnly={regionOnlyIds.has(line.id)} {...rowProps} />
        ))}
      </Reorder.Group>
      <div className="mt-3">
        <button type="button" className="ui-btn ui-btn-secondary" aria-expanded={adding} onClick={() => setAdding((open) => !open)}><Plus /> Ajouter une ligne</button>
        {adding && (
          <div className="mt-2 grid gap-1 rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
            {missing.map((field) => (
              <button key={field.type} type="button" onClick={() => add(field.type)} className="rounded-md px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                <span className="block text-sm font-medium text-slate-900">{field.name}</span><span className="block text-xs text-slate-500">{field.description}</span>
              </button>
            ))}
            <button type="button" disabled={customCount >= LIMITS.customFields} onClick={() => add("custom")} className="rounded-md px-3 py-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <span className="block text-sm font-medium text-slate-900">Information personnalisée</span><span className="block text-xs text-slate-500">Texte libre ({customCount}/{LIMITS.customFields})</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
