import { useState } from "react";
import type { UtilityAccount } from "@/lib/services";
import { t } from "@/lib/i18n";
import { Field, Group } from "./kit";

/** Home meters lose the protected rate after any month above this, for the next six months. */
export const PROTECTED_LIMIT = 200;

/** What the last six billed months say, and how much room is left in this one. */
export function UnitsCard({ account }: { account: UtilityAccount }) {
  const key = `lifesync_units_${account.id}`;
  const month = account.latest_bill?.billing_month_key ?? "";
  const [saved, setSaved] = useState<{ month: string; base: string; now: string }>(() => {
    const old = JSON.parse(localStorage.getItem(key) ?? "null") as { month: string; base: string; now: string } | null;
    // A new bill starts a new count.
    return old?.month === month ? old : { month, base: "", now: "" };
  });
  const change = (part: "base" | "now") => (value: string) => {
    const next = { ...saved, [part]: value };
    setSaved(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  const recent = (account.history ?? []).slice(-6);
  const over = recent.filter((m) => m.units > PROTECTED_LIMIT).length;
  const used = saved.base && saved.now ? Number(saved.now) - Number(saved.base) : null;
  const left = used == null ? null : PROTECTED_LIMIT - used;
  return (
    <Group title={t("200-unit check")}>
      <div className="space-y-3 p-4">
        {recent.length ? (
          <p className="text-sm text-dim">
            {over ? `${over} of your last ${recent.length} billed months went over ${PROTECTED_LIMIT} units.` : recent.length >= 6 ? `Your last 6 billed months were all ${PROTECTED_LIMIT} units or less.` : `The ${recent.length} billed months saved here were all ${PROTECTED_LIMIT} units or less.`}
          </p>
        ) : null}
        <Field spec={{ name: "base", label: t("Reading on your last bill"), numeric: true }} value={saved.base} onChange={change("base")} />
        <Field spec={{ name: "now", label: t("Meter reading today"), numeric: true }} value={saved.now} onChange={change("now")} />
        {left == null || used == null ? null : used < 0 ? (
          <p role="status" className="rounded-xl bg-warn-tint p-3 text-sm text-warn">Today's reading is lower than the last one. Check both numbers.</p>
        ) : (
          <p role="status" className={`rounded-xl p-3 text-[15px] font-bold ${left < 0 ? "bg-bad-tint text-bad" : left <= 40 ? "bg-warn-tint text-warn" : "bg-tint text-brand"}`}>
            {left < 0 ? `${used} units used: ${-left} over ${PROTECTED_LIMIT}.` : `${used} units used, ${left} left before you go over ${PROTECTED_LIMIT}.`}
          </p>
        )}
        <p className="text-xs text-dim">For home meters. The tariff printed on your bill is what counts.</p>
      </div>
    </Group>
  );
}
