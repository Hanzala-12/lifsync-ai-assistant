import * as I from "./icons";
import type { Tone } from "./data";

/** Each kind of thing keeps its own colour everywhere. */
const colours = new Map<I.LucideIcon, string>([
  [I.Zap, "#ffe27a"], [I.Pill, "#ffc0cc"], [I.Television, "#d5c6ff"], [I.Heartbeat, "#b8ecc6"], [I.Fuel, "#c3e0ff"], [I.Car, "#c3e0ff"],
  [I.Flame, "#ffc9a3"], [I.Drop, "#aee6f2"], [I.Wifi, "#c9d2ff"], [I.CircleCheckBig, "#b8ecc6"], [I.CircleAlert, "#ffc9a3"], [I.Trash2, "#ffb3ab"],
  [I.ReceiptText, "#ffe9b8"], [I.ChartColumn, "#c9d2ff"], [I.Camera, "#c3e0ff"], [I.FileText, "#d5c6ff"], [I.FileUp, "#d5c6ff"], [I.MessageCircle, "#b8ecc6"], [I.Lock, "#ffe27a"], [I.Bell, "#ffc0cc"],
]);

export function Dot({ icon: Icon, tone }: { icon: I.LucideIcon; tone?: Tone }) {
  const background = tone === "bad" ? "#ffb3ab" : tone === "warn" ? "#ffc9a3" : (colours.get(Icon) ?? "#e4e2ee");
  return (
    <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full text-[#17161d]" style={{ background }}>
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
