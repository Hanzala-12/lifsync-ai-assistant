import { useState } from "react";
import { Check, Droplets, ExternalLink, FileDown, Flame, Pencil, Plus, RefreshCw, Trash2, Wifi, Zap } from "lucide-react";
import { toast } from "sonner";
import { deleteUtilityAccount, downloadUtilityBillPdf, fetchUtilityNow, listUtilityAccounts, markUtilityBillPaid, updateUtilityAccount, UtilityAccount } from "@/lib/services";
import { saveFile } from "@/lib/saveFile";
import { dueTone, run, rupees, shortDate, useData, when } from "../ui/data";
import { Button, Confirm, Empty, Form, Group, IconButton, Loading, Row, Screen, Sheet } from "../ui/kit";
import { AddAccount } from "../ui/forms";

const icons: Record<string, typeof Zap> = { Electricity: Zap, Gas: Flame, Internet: Wifi, Water: Droplets };
const title = (a: UtilityAccount) => a.nickname || a.provider_name;

export function Bills() {
  const { data } = useData(() => listUtilityAccounts(1, 100), "", "bills");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"add" | "edit" | "remove" | null>(null);
  const [checking, setChecking] = useState(false);
  const accounts = data?.items ?? [];
  const open = accounts.find((a) => a.id === openId);
  const bill = open?.latest_bill;

  async function check(id: string) {
    setChecking(true);
    await run(async () => {
      const result = await fetchUtilityNow(id);
      toast.success(result.new_bill ? "New bill found." : "Your bill is up to date.");
    });
    setChecking(false);
  }

  return (
    <Screen title="Bills" action={<IconButton icon={Plus} label="Add a bill" onClick={() => setSheet("add")} />}>
      {!data ? (
        <Loading />
      ) : !accounts.length ? (
        <Empty icon={Zap} title="No bills yet" hint="Add your electricity, gas, internet or water reference number once.">
          <Button onClick={() => setSheet("add")}><Plus className="size-5" /> Add a bill</Button>
        </Empty>
      ) : (
        <Group>
          {accounts.map((a) => {
            const latest = a.latest_bill;
            const paid = latest?.bill_status === "paid";
            return (
              <Row
                key={a.id}
                icon={icons[a.category] ?? Zap}
                title={title(a)}
                detail={`${a.provider_name}, ${a.reference_number}`}
                value={latest ? rupees(latest.payable_amount) : undefined}
                note={!latest ? "No bill yet" : paid ? "Paid" : when(latest.due_date)}
                noteTone={paid ? "brand" : latest ? dueTone(latest.due_date) : "plain"}
                onClick={() => setOpenId(a.id)}
              />
            );
          })}
        </Group>
      )}

      {open && !sheet ? (
        <Sheet title={title(open)} onClose={() => setOpenId(null)}>
          {bill ? (
            <>
              <p className="text-4xl font-bold tabular-nums">{rupees(bill.payable_amount)}</p>
              <p className="pt-1 text-dim">
                {bill.billing_month}{bill.due_date ? `, due ${shortDate(bill.due_date)}` : ""}{bill.bill_status === "paid" ? ", paid" : ""}
              </p>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {[["After due date", rupees(bill.after_due_amount)], ["Your share", rupees(bill.split_share)], ["Units", bill.units_consumed], ["Reference", open.reference_number]].map(([k, v]) =>
                  v ? <div key={String(k)} className="contents"><dt className="text-dim">{k}</dt><dd className="text-right font-medium">{v}</dd></div> : null,
                )}
              </dl>
              {bill.anomaly_explanation ? <p className="mt-3 rounded-xl bg-warn-tint p-3 text-sm text-warn">{bill.anomaly_explanation}</p> : null}
            </>
          ) : (
            <p className="text-dim">No bill saved yet for reference {open.reference_number}.</p>
          )}
          <div className="mt-4 space-y-2">
            {bill && bill.bill_status !== "paid" ? <Button onClick={() => void run(() => markUtilityBillPaid(bill.id), "Marked as paid.")}><Check className="size-5" /> Mark as paid</Button> : null}
            <Button kind={bill && bill.bill_status !== "paid" ? "soft" : "main"} disabled={checking} onClick={() => void check(open.id)}>
              <RefreshCw className={`size-5 ${checking ? "animate-spin" : ""}`} /> {checking ? "Checking…" : "Check for new bill"}
            </Button>
          </div>
          <Group>
            {bill?.bill_source_url ? <Row icon={ExternalLink} title="Open official bill" onClick={() => window.open(bill.bill_source_url!, "_blank", "noopener")} /> : null}
            {bill ? <Row icon={FileDown} title="Save as PDF" onClick={() => void run(async () => saveFile(await downloadUtilityBillPdf(bill.id), `${open.provider_id}_${bill.billing_month_key}.pdf`))} /> : null}
            <Row icon={Pencil} title="Edit name and budget" onClick={() => setSheet("edit")} />
            <Row icon={Trash2} tone="bad" title="Remove this bill" onClick={() => setSheet("remove")} />
          </Group>
        </Sheet>
      ) : null}

      {sheet === "add" ? <AddAccount onClose={() => setSheet(null)} /> : null}
      {sheet === "edit" && open ? (
        <Form
          title="Edit bill"
          submit="Save"
          onClose={() => setSheet(null)}
          fields={[
            { name: "nickname", label: "Name", value: open.nickname ?? "", optional: true },
            { name: "budget", label: "Warn me above (Rs)", type: "number", value: String(open.budget_limit ?? ""), optional: true },
            { name: "split", label: "Split between (people)", type: "number", value: String(open.split_count) },
          ]}
          onSubmit={(v) => run(() => updateUtilityAccount(open.id, { nickname: v.nickname || null, budget_limit: v.budget ? Number(v.budget) : null, split_count: Number(v.split) }), "Saved.")}
        />
      ) : null}
      {sheet === "remove" && open ? (
        <Confirm title="Remove this bill?" text={`${title(open)} will no longer be tracked.`} action="Remove" onClose={() => setSheet(null)} onYes={() => { setOpenId(null); void run(() => deleteUtilityAccount(open.id), "Removed."); }} />
      ) : null}
    </Screen>
  );
}
