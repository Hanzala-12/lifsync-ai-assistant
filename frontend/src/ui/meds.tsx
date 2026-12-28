/** Today's doses: tick each one when it is taken. */
import { getMedications, Medication } from "@/api/medication";
import { apiRequest } from "@/lib/api";
import { run, useData } from "./data";
import { Check, Pill } from "./icons";
import { Group, Row } from "./kit";

export const clock = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

export const useMedicines = () => useData(() => getMedications(1, 100, true), "", "medicines").data?.data ?? [];

const doses = (medicines: Medication[]) =>
  medicines
    .filter((m) => m.is_active)
    .flatMap((m) => m.times.map((time) => ({ m, time, done: m.taken_today.includes(time) })))
    .sort((a, b) => a.time.localeCompare(b.time));

export function DosesToday({ medicines }: { medicines: Medication[] }) {
  const list = doses(medicines);
  if (!list.length) return null;
  return (
    <Group title="Medicines today">
      {list.map(({ m, time, done }) => (
        <Row
          key={`${m.id}-${time}`}
          lead={
            <button type="button" aria-pressed={done} aria-label={`Taken: ${m.name} ${clock(time)}`} className="grid size-14 shrink-0 place-items-center" onClick={() => void run(() => apiRequest(`/api/medications/${m.id}/taken`, { method: "POST", body: { time, taken: !done } }))}>
              <span className={`grid size-7 place-items-center rounded-full border-2 ${done ? "border-brand bg-brand text-on-brand" : "border-dim"}`}>{done ? <Check className="size-4" /> : null}</span>
            </button>
          }
          title={m.name}
          detail={[m.person, m.dosage].filter(Boolean).join(", ")}
          value={clock(time)}
          note={done ? "Taken" : undefined}
          noteTone="brand"
        />
      ))}
    </Group>
  );
}

export const RefillsDue = ({ medicines, onOpen }: { medicines: Medication[]; onOpen: () => void }) => {
  const due = medicines.filter((m) => m.refill_status === "overdue" || m.refill_status === "due_soon");
  if (!due.length) return null;
  return (
    <Group title="Buy medicine">
      {due.map((m) => <Row key={m.id} icon={Pill} tone="warn" title={m.name} detail="Almost finished" chevron onClick={onOpen} />)}
    </Group>
  );
};
