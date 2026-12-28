import * as I from "./icons";
import type { Tone } from "./data";

/** Each kind of thing keeps its own colour everywhere. The colours are in theme.css. */
const colours = new Map<I.LucideIcon, string>([
  [I.Zap, "yellow"],
  [I.Pill, "pink"],
  [I.Television, "violet"],
  [I.Heartbeat, "green"],
  [I.Fuel, "blue"],
  [I.Car, "blue"],
  [I.Flame, "orange"],
  [I.Drop, "aqua"],
  [I.Wifi, "indigo"],
  [I.CircleCheckBig, "green"],
  [I.CircleAlert, "orange"],
  [I.Trash2, "red"],
  [I.ReceiptText, "cream"],
  [I.ChartColumn, "indigo"],
  [I.Camera, "blue"],
  [I.FileText, "violet"],
  [I.FileUp, "violet"],
  [I.MessageCircle, "green"],
  [I.Lock, "yellow"],
  [I.Bell, "pink"],
  [I.ListTodo, "green"],
]);

export function Dot({ icon: Icon, tone }: { icon: I.LucideIcon; tone?: Tone }) {
  const colour = tone === "bad" ? "red" : tone === "warn" ? "orange" : (colours.get(Icon) ?? "grey");
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full text-on-icon" style={{ background: `var(--icon-${colour})` }}>
      <Icon weight="fill" className="size-[22px]" />
    </span>
  );
}

/** The picture that fits something that is due. */
export function iconFor(kind: string, text: string): I.LucideIcon {
  if (kind === "medication") return I.Pill;
  if (/netflix|spotify|youtube|cable|subscription/i.test(text)) return I.Television;
  if (/doctor|physician|hospital|clinic|lab\b|follow.?up/i.test(text)) return I.Heartbeat;
  if (/sngpl|sui gas|\bgas\b/i.test(text)) return I.Flame;
  if (/water|wasa/i.test(text)) return I.Drop;
  if (/ptcl|internet|broadband|phone|mobile/i.test(text)) return I.Wifi;
  if (kind === "bill" || /electric|iesco|lesco|fesco/i.test(text)) return I.Zap;
  return kind === "alert" ? I.CircleAlert : I.CircleCheckBig;
}
