import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { tap, type Tone } from "./data";

const tones: Record<Tone, string> = {
  brand: "bg-tint text-brand",
  bad: "bg-bad-tint text-bad",
  warn: "bg-warn-tint text-warn",
  plain: "bg-fill text-ink",
};
const valueTones: Record<Tone, string> = { brand: "text-brand", bad: "text-bad", warn: "text-warn", plain: "text-dim" };

/** Open sheets, newest last, so Android's back button closes them first. */
const openSheets: Array<() => void> = [];
export const closeTopSheet = () => {
  const close = openSheets.at(-1);
  close?.();
  return Boolean(close);
};

/** Lets the back button (and Escape) close whatever is on top. */
export function useSheetEntry(onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const entry = () => close.current();
    openSheets.push(entry);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && openSheets.at(-1) === entry && entry();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      openSheets.splice(openSheets.indexOf(entry), 1);
      window.removeEventListener("keydown", onKey);
      if (!openSheets.length) document.body.style.overflow = "";
    };
  }, []);
}

export function Screen({ title, back, action, children }: { title: string; back?: boolean; action?: ReactNode; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className={back ? "push-in" : ""}>
      <header className="sticky top-0 z-20 flex min-h-14 items-center gap-1 bg-bg px-2" style={{ paddingTop: "var(--safe-t)" }}>
        {back ? <IconButton icon={ArrowLeft} label="Back" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/dashboard"))} /> : null}
        <h1 className="min-w-0 flex-1 truncate px-2 text-[22px] font-extrabold tracking-tight">{title}</h1>
        {action}
      </header>
      <div className="mx-auto max-w-xl px-3 pb-32">{children}</div>
    </div>
  );
}

export function IconButton({ icon: Icon, label, onClick, badge }: { icon: LucideIcon; label: string; onClick: () => void; badge?: number }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="relative grid size-12 shrink-0 place-items-center rounded-full active:bg-fill">
      <Icon className="size-[22px]" />
      {badge ? <span className="absolute right-1.5 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[11px] font-bold text-bg">{badge > 9 ? "9+" : badge}</span> : null}
    </button>
  );
}

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      {title ? <h2 className="px-2 pb-2 text-sm font-semibold text-dim">{title}</h2> : null}
      <div className="divide-y divide-line overflow-hidden rounded-3xl bg-surface shadow-[0_1px_2px_rgb(16_20_32/0.05)]">{children}</div>
    </section>
  );
}

type RowProps = {
  icon?: LucideIcon;
  tone?: Tone;
  lead?: ReactNode;
  title: string;
  detail?: ReactNode;
  value?: ReactNode;
  note?: ReactNode;
  noteTone?: Tone;
  chevron?: boolean;
  onClick?: () => void;
};

export function Row({ icon: Icon, tone = "plain", lead, title, detail, value, note, noteTone = "plain", chevron, onClick }: RowProps) {
  const body = (
    <>
      {Icon ? <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${tones[tone]}`}><Icon className="size-5" /></span> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium">{title}</span>
        {detail ? <span className="block truncate text-sm text-dim">{detail}</span> : null}
      </span>
      {value || note ? (
        <span className="shrink-0 text-right">
          {value ? <span className="block text-base font-semibold tabular-nums">{value}</span> : null}
          {note ? <span className={`block text-[13px] ${valueTones[noteTone]}`}>{note}</span> : null}
        </span>
      ) : null}
      {chevron ? <ChevronRight className="size-5 shrink-0 text-dim" /> : null}
    </>
  );
  return (
    <div className="flex items-center">
      {lead}
      {onClick ? (
        <button type="button" onClick={onClick} className={`flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pr-3 text-left active:bg-fill ${lead ? "pl-1" : "pl-3"}`}>{body}</button>
      ) : (
        <div className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2">{body}</div>
      )}
    </div>
  );
}

export function Empty({ icon: Icon, title, hint, children }: { icon: LucideIcon; title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      <span className="grid size-20 place-items-center rounded-full bg-tint text-brand"><Icon className="size-9" /></span>
      <p className="mt-4 text-lg font-semibold">{title}</p>
      <p className="mt-1 text-sm text-dim">{hint}</p>
      {children ? <div className="mt-5 flex w-full max-w-60 flex-col gap-2">{children}</div> : null}
    </div>
  );
}

export function Loading() {
  return (
    <div className="mt-4 space-y-2" role="status" aria-label="Loading">
      {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface" />)}
    </div>
  );
}

export function Button({ children, onClick, kind = "main", type = "button", disabled }: { children: ReactNode; onClick?: () => void; kind?: "main" | "soft" | "danger"; type?: "button" | "submit"; disabled?: boolean }) {
  const style = { main: "bg-brand text-on-brand", soft: "bg-fill text-ink", danger: "bg-bad-tint text-bad" }[kind];
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-bold transition-transform active:scale-[0.98] active:brightness-90 ${style}`}>
      {children}
    </button>
  );
}

export function Segments<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="mt-1 flex rounded-full bg-fill p-1">
      {options.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => { tap(); onChange(key); }} className={`min-h-10 flex-1 rounded-full text-sm font-semibold ${value === key ? "bg-surface text-ink shadow-sm" : "text-dim"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const titleId = useId();
  useSheetEntry(onClose);
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="dim-in absolute inset-0 bg-black/45" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="sheet-up relative mx-auto max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-surface px-4" style={{ paddingBottom: "calc(var(--safe-b) + 16px)" }}>
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line" />
        <h2 id={titleId} className="py-3 text-xl font-semibold">{title}</h2>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** A yes/no question before something that cannot be undone. */
export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="pb-4 text-dim">{text}</p>
      <div className="space-y-2">
        <Button kind="danger" onClick={() => { onClose(); onYes(); }}>{action}</Button>
        <Button kind="soft" onClick={onClose}>Cancel</Button>
      </div>
    </Sheet>
  );
}

const inputStyle = "mt-1 block min-h-12 w-full rounded-xl border-0 bg-fill px-3 text-base text-ink placeholder:text-dim";

export type FieldSpec = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "password";
  options?: Array<[string, string]>;
  value?: string;
  placeholder?: string;
  optional?: boolean;
  numeric?: boolean;
  multiline?: boolean;
};

export function Field({ spec, value, onChange }: { spec: FieldSpec; value: string; onChange: (v: string) => void }) {
  const common = { "aria-label": spec.label, value, required: !spec.optional, onChange: (e: { target: { value: string } }) => onChange(e.target.value), className: inputStyle };
  return (
    <label className="block text-sm font-medium text-dim">
      {spec.label}{spec.optional ? " (optional)" : ""}
      {spec.options ? (
        <select {...common}>{spec.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      ) : spec.multiline ? (
        <textarea {...common} rows={6} placeholder={spec.placeholder} className={`${inputStyle} py-3`} />
      ) : (
        <input {...common} type={spec.type ?? "text"} step={spec.type === "number" ? "any" : undefined} min={spec.type === "number" ? 0 : undefined} inputMode={spec.type === "number" || spec.numeric ? "decimal" : undefined} placeholder={spec.placeholder} autoComplete="off" />
      )}
    </label>
  );
}

/** A bottom sheet with fields and one button. */
export function Form({ title, fields, submit, onSubmit, onClose }: { title: string; fields: FieldSpec[]; submit: string; onSubmit: (values: Record<string, string>) => Promise<boolean>; onClose: () => void }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, f.value ?? f.options?.[0]?.[0] ?? ""])));
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title={title} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await onSubmit(values);
          setBusy(false);
          if (ok) onClose();
        }}
      >
        {fields.map((spec) => <Field key={spec.name} spec={spec} value={values[spec.name]} onChange={(v) => setValues((old) => ({ ...old, [spec.name]: v }))} />)}
        <div className="pt-2"><Button type="submit" disabled={busy}>{busy ? "Please wait…" : submit}</Button></div>
      </form>
    </Sheet>
  );
}
