import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, type LucideIcon } from "./icons";
import { tap, type Tone } from "./data";
import { Dot } from "./dot";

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
        {back ? <IconButton flip icon={ArrowLeft} label="Back" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/dashboard"))} /> : null}
        <h1 className="min-w-0 flex-1 truncate px-2 text-[1.375rem] font-bold tracking-tight">{title}</h1>
        {action}
      </header>
      <div className="mx-auto max-w-xl px-4 pb-32">{children}</div>
    </div>
  );
}

export function IconButton({ icon: Icon, label, onClick, badge, flip }: { flip?: boolean; icon: LucideIcon; label: string; onClick: () => void; badge?: number }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="relative grid size-12 shrink-0 place-items-center rounded-full active:bg-fill">
      <Icon className={`size-[22px] ${flip ? "flip-rtl" : ""}`} />
      {badge ? <span className="absolute right-1.5 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[0.75rem] font-bold text-bg">{badge > 9 ? "9+" : badge}</span> : null}
    </button>
  );
}

export function Group({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5">
      {title ? (
        <div className="flex items-baseline justify-between gap-3 pb-2">
          <h2 className="text-[1rem] font-bold">{title}</h2>
          {aside ? <span className="text-sm font-medium text-dim">{aside}</span> : null}
        </div>
      ) : null}
      <div className="card divide-y divide-line overflow-hidden">{children}</div>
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
      {Icon ? <Dot icon={Icon} tone={tone} /> : null}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-base font-semibold leading-snug">{title}</span>
        {detail ? <span className={`break-words text-sm text-dim ${typeof detail === "string" ? "line-clamp-2" : "block"}`}>{detail}</span> : null}
      </span>
      {value || note ? (
        <span className="max-w-[45%] shrink-0 break-words text-right">
          {value ? <span className="block text-base font-bold">{value}</span> : null}
          {note ? <span className={`block text-[0.875rem] ${valueTones[noteTone]}`}>{note}</span> : null}
        </span>
      ) : null}
      {chevron ? <ChevronRight className="flip-rtl size-5 shrink-0 text-dim" /> : null}
    </>
  );
  return (
    <div className="flex items-center">
      {lead}
      {onClick ? (
        <button type="button" onClick={onClick} className={`flex min-h-16 min-w-0 flex-1 items-center gap-3.5 py-2.5 pr-4 text-left transition-colors active:bg-fill ${lead ? "pl-1" : "pl-4"}`}>{body}</button>
      ) : (
        <div className="flex min-h-16 min-w-0 flex-1 items-center gap-3.5 px-4 py-2.5">{body}</div>
      )}
    </div>
  );
}

export function Empty({ icon: Icon, title, hint, children }: { icon?: LucideIcon; title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="py-10">
      {Icon ? <span aria-hidden className="mb-5 grid size-20 place-items-center rounded-full bg-tint text-brand"><Icon weight="duotone" className="size-10" /></span> : null}
      <p className="text-[1.5rem] font-extrabold leading-tight tracking-tight">{title}</p>
      <p className="mt-1.5 max-w-80 text-base leading-snug text-dim">{hint}</p>
      {children ? <div className="mt-5 flex w-full flex-col gap-2">{children}</div> : null}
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
    <button type={type} disabled={disabled} onClick={onClick} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-extrabold transition-transform active:scale-[0.98] active:brightness-90 ${style}`}>
      {children}
    </button>
  );
}

export function Segments<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="mt-1 flex rounded-full bg-fill p-1">
      {options.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => { tap(); onChange(key); }} className={`min-h-11 flex-1 rounded-full text-sm font-bold ${value === key ? "bg-ink text-bg" : "text-dim"}`}>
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
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="sheet-up relative mx-auto max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-surface px-5" style={{ paddingBottom: "calc(var(--safe-b) + 16px)" }}>
        <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-line" />
        <h2 id={titleId} className="line-clamp-3 break-words py-3 text-xl font-semibold">{title}</h2>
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
  /** Several can be ticked; the value is a comma-separated list. */
  checks?: Array<[string, string]>;
};

export function Field({ spec, value, onChange }: { spec: FieldSpec; value: string; onChange: (v: string) => void }) {
  const common = { "aria-label": spec.label, value, required: !spec.optional, maxLength: spec.multiline ? 20_000 : 60, onChange: (e: { target: { value: string } }) => onChange(e.target.value), className: inputStyle };
  if (spec.checks) {
    const on = value ? value.split(",") : [];
    return (
      <fieldset>
        <legend className="pb-1 text-sm font-medium text-dim">{spec.label}</legend>
        <div className="grid grid-cols-3 gap-2">
          {spec.checks.map(([v, l]) => (
            <button key={v} type="button" aria-pressed={on.includes(v)} onClick={() => onChange((on.includes(v) ? on.filter((x) => x !== v) : [...on, v]).join(","))} className={`min-h-12 rounded-xl px-1 text-sm font-bold ${on.includes(v) ? "bg-brand text-on-brand" : "bg-fill text-ink"}`}>{l}</button>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <label className="block text-sm font-medium text-dim">
      <span className="flex items-baseline justify-between gap-2"><span>{spec.label}</span>{spec.optional ? <span className="text-xs font-normal">optional</span> : null}</span>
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
