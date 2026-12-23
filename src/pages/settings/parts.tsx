import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { cx } from "../../components/ui";

/** Accessible on/off switch with its label. */
export function Switch({ checked, onChange, label, hint, disabled, labelHidden }: {
  checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string; disabled?: boolean; labelHidden?: boolean;
}) {
  const id = useId();
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <button
        type="button" role="switch" id={id} aria-checked={checked} aria-label={labelHidden ? label : undefined} aria-labelledby={labelHidden ? undefined : `${id}-label`}
        disabled={disabled} onClick={() => onChange(!checked)} title={labelHidden ? label : undefined}
        className="ui-segment grid min-h-9 w-11 shrink-0 flex-none place-items-center bg-transparent p-0 hover:bg-transparent"
      >
        <span className={cx("relative block h-5 w-9 rounded-full transition-colors duration-150", checked ? "bg-blue-700" : "bg-slate-300")} aria-hidden="true">
          <span className={cx("absolute left-0.5 top-0.5 h-4 w-4 rounded-full always-white bg-white shadow transition-transform duration-150", checked && "translate-x-4")} />
        </span>
      </button>
      {!labelHidden && (
        <span className="min-w-0">
          <label id={`${id}-label`} htmlFor={id} className="block cursor-pointer text-sm text-slate-700">{label}</label>
          {hint && <span className="block text-xs text-slate-500">{hint}</span>}
        </span>
      )}
    </span>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: React.ReactNode; title?: string }[]; onChange: (value: T) => void;
}) {
  return (
    <div>
      <span className="ui-label">{label}</span>
      <div className="ui-segmented w-full" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option.value} type="button" className="ui-segment" aria-pressed={value === option.value} title={option.title} aria-label={option.title} onClick={() => onChange(option.value)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Section({ id, title, description, badge, open, onToggle, children }: {
  id: string; title: string; description: string; badge?: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <section className="ui-card" id={`section-${id}`} aria-labelledby={`section-${id}-title`}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`section-${id}-body`} className="flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 sm:px-5">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2"><span id={`section-${id}-title`} role="heading" aria-level={2} className="ui-section-title">{title}</span>{badge}</span>
          <span className="mt-0.5 block text-sm text-slate-500">{description}</span>
        </span>
        <ChevronDown className={cx("h-4 w-4 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <div id={`section-${id}-body`} className="border-t border-slate-200 p-4 sm:p-5">{children}</div>}
    </section>
  );
}

export interface ConfirmRequest { title: string; text: React.ReactNode; action: string; danger?: boolean; run: () => void | Promise<void> }

export function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => previous?.focus?.();
  }, []);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape" && !busy) onClose();
    if (event.key !== "Tab") return;
    const buttons = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? []);
    const [first, last] = [buttons[0], buttons.at(-1)];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  return (
    <div className="ui-dialog-overlay" onClick={() => { if (!busy) onClose(); }} onKeyDown={onKeyDown}>
      <div ref={dialog} className="ui-dialog max-w-md" role="alertdialog" aria-modal="true" aria-labelledby="receipt-confirm-title" aria-describedby="receipt-confirm-text" onClick={(event) => event.stopPropagation()}>
        <div className="ui-dialog-header">
          <h2 id="receipt-confirm-title" className="ui-dialog-title">{request.title}</h2>
          <button type="button" onClick={onClose} disabled={busy} className="ui-icon-btn -mr-2 -mt-1" aria-label="Fermer"><X /></button>
        </div>
        <div id="receipt-confirm-text" className="ui-dialog-body space-y-2 text-sm text-slate-600">{request.text}</div>
        <div className="ui-dialog-footer">
          <button ref={cancel} type="button" onClick={onClose} disabled={busy} className="ui-btn ui-btn-secondary">Annuler</button>
          <button type="button" disabled={busy} className={cx("ui-btn", request.danger ? "ui-btn-danger" : "ui-btn-primary")}
            onClick={async () => { setBusy(true); try { await request.run(); } finally { onClose(); } }}>
            {busy ? "Patientez…" : request.action}
          </button>
        </div>
      </div>
    </div>
  );
}
