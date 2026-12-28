import * as I from "./icons";
import type { Tone } from "./data";

/** Calm category colours, so that red and amber stand out. */
const colours = new Map<I.LucideIcon, string>([
  [I.Zap, "blue"], [I.ReceiptText, "blue"], [I.Flame, "blue"], [I.Drop, "blue"], [I.Wifi, "blue"],
  [I.Pill, "mauve"], [I.Heartbeat, "mauve"],
  [I.Fuel, "teal"], [I.Car, "teal"], [I.CircleCheckBig, "teal"], [I.ListTodo, "teal"],
  [I.FileText, "violet"], [I.FileUp, "violet"], [I.Image, "violet"], [I.Camera, "violet"], [I.Television, "violet"],
]);

export function Dot({ icon: Icon, tone }: { icon: I.LucideIcon; tone?: Tone }) {
  const color = tone === "bad" || tone === "warn" ? `var(--${tone})` : `var(--cat-${colours.get(Icon) ?? "grey"})`;
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-fill" style={{ color }}>
      <Icon weight="fill" className="size-6" />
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
