import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, Copy, Download, ExternalLink, FileDown, Pencil, RefreshCw, Share2, Trash2, Plus, Wallet } from "../ui/icons";
import { toast } from "sonner";
import { deleteUtilityAccount, downloadUtilityBillPdf, fetchUtilityNow, listUtilityAccounts, updateUtilityAccount, UtilityBill } from "@/lib/services";
import { saveFile, shareText } from "@/lib/saveFile";
import { canReadWebsites, WEB_ONLY_MESSAGE } from "@/local/http";
import { t } from "@/lib/i18n";
import { familyLine } from "@/lib/family";
import { MeterPanel } from "../ui/meter";
import { markPaid, unpay } from "../ui/paid";
import { PaySheet } from "../ui/pay";
import { daysFromNow, run, rupees, shortDate, useData } from "../ui/data";
import { Button, Confirm, Empty, Form, Group, IconButton, Loading, Row, Screen } from "../ui/kit";
import { accountName, GetBill, monthName, spaced, UsageChart, usageNote, openOfficial, AddBill } from "../ui/bill";

function countdown(bill: UtilityBill) {
  if (bill.bill_status === "paid") return "Paid";
  if (!bill.due_date) return "No due date";
  const days = daysFromNow(bill.due_date);
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} late`;
  return days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `${days} days left`;
}

/** What you pay depending on when you pay, with today's price marked. */
function PayBy({ bill }: { bill: UtilityBill }) {
  if (!bill.due_date || bill.after_due_amount == null) return null;
  const steps: Array<[string, string | null, number | null]> = [
    [`By ${shortDate(bill.due_date)}`, bill.due_date, bill.payable_amount],
    [bill.late_until ? `By ${shortDate(bill.late_until)}` : `After ${shortDate(bill.due_date)}`, bill.late_until ?? null, bill.after_due_amount],
  ];
  if (bill.after_late_amount && bill.late_until) steps.push([`After ${shortDate(bill.late_until)}`, null, bill.after_late_amount]);
  const now = steps.findIndex(([, until]) => !until || daysFromNow(until) >= 0);
  return (
    <Group title={t("What you pay")}>
      {steps.map(([label, , amount], i) => (
        <div key={label} className={`flex min-h-14 items-center justify-between gap-3 px-4 ${i === now && bill.bill_status !== "paid" ? "bg-tint" : ""}`}>
          <span className="font-semibold">{label}{i === now && bill.bill_status !== "paid" ? <span className="block text-[0.875rem] font-bold text-brand">{t("If you pay today")}</span> : null}</span>
          <span className="font-bold">{rupees(amount)}</span>
        </div>
      ))}
    </Group>
  );
}

export function BillDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data } = useData(() => listUtilityAccounts(1, 100), "", "bills");
  const [sheet, setSheet] = useState<"edit" | "remove" | "bill" | "pay" | null>(params.get("pay") ? "pay" : null);
  const [checking, setChecking] = useState(false);
  const account = data?.items.find((a) => a.id === id);
  const bill = account?.latest_bill;
  const canGet = canReadWebsites();
  const getting = canGet && params.get("get") === "1";

  if (!account) {
    return <Screen title="Bill" back>{!data ? <Loading /> : <Empty icon={Trash2} title="This bill was removed" hint="Go back to see your other bills." />}</Screen>;
  }

  async function get() {
    if (account!.needs_code) return setParams({ get: "1" }, { replace: true });
    setChecking(true);
    await run(async () => {
      const result = await fetchUtilityNow(account!.id);
      toast.success(result.new_bill ? "Your new bill is here." : "Your bill is up to date.");
    });
    setChecking(false);
  }

  const paid = bill?.bill_status === "paid";
  const getButton = account.sample ? (
    <p className="px-1 text-sm text-dim">This is a sample bill. To get real ones, add your own meter from the Bills tab.</p>
  ) : account.can_fetch ? (
    canGet ? (
      <Button kind={bill && !paid ? "soft" : "main"} disabled={checking} onClick={() => void get()}>
        <RefreshCw className={`size-5 ${checking ? "animate-spin" : ""}`} /> {checking ? "Getting your bill…" : t(bill ? "Get latest bill" : "Get bill")}
      </Button>
    ) : (
      <>
        <p className="rounded-xl bg-fill p-3 text-sm text-dim">{WEB_ONLY_MESSAGE} Here, open their website below, then add the bill.</p>
        <Button kind={bill ? "soft" : "main"} onClick={() => setSheet("bill")}><Plus className="size-5" /> {t(bill ? "Add a newer bill" : "Add this bill")}</Button>
      </>
    )
  ) : (
    <>
      <p className="px-1 text-sm text-dim">LifeSync cannot fetch {account.provider_name} bills by itself. Check the bill on their website below, then add it here.</p>
      <Button kind={bill ? "soft" : "main"} onClick={() => setSheet("bill")}><Plus className="size-5" /> {t(bill ? "Add a newer bill" : "Add this bill")}</Button>
    </>
  );

  return (
    <Screen title={accountName(account)} back action={<IconButton icon={Pencil} label="Edit" onClick={() => setSheet("edit")} />}>
      <section className="border-b border-line pb-3">
        <p className="text-sm font-medium text-dim">{bill ? `${monthName(bill.billing_month_key, "long")} bill` : account.provider_name}</p>
        <p className="mt-1 break-words text-[2.75rem] font-bold leading-none tracking-tight">{bill ? rupees(bill.payable_amount) : t("No bill yet")}</p>
        {bill ? (
          <p className="mt-3 flex flex-wrap gap-2 text-[0.875rem] font-bold">
            <span className="rounded-sm bg-ink px-2 py-1 text-bg">{countdown(bill)}</span>
            {bill.units_consumed != null ? <span className="rounded-sm bg-fill px-2 py-1">{bill.units_consumed} units</span> : null}
            {bill.split_share ? <span className="rounded-sm bg-fill px-2 py-1">Your share {rupees(bill.split_share)}</span> : null}
          </p>
        ) : null}
        <button
          type="button"
          aria-label="Copy reference number"
          onClick={() => void navigator.clipboard.writeText(account.reference_number).then(() => toast.success("Reference number copied."), () => toast.error("Could not copy."))}
          className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 border-t border-line pt-2 text-left text-sm"
        >
          <span className="min-w-0 truncate">{account.provider_name} {spaced(account.reference_number)}</span>
          <Copy aria-hidden className="size-4 shrink-0" />
        </button>
      </section>

      <div className="mt-3 space-y-2">
        {bill && !paid ? <Button onClick={() => setSheet("pay")}><Wallet className="size-5" /> {t("Pay")}</Button> : null}
        {bill && !paid ? <Button kind="soft" onClick={() => void markPaid(bill.id)}><Check className="size-5" /> {t("Mark as paid")}</Button> : null}
        {bill && paid ? <Button kind="soft" onClick={() => void unpay(bill.id)}>Not paid yet? Undo</Button> : null}
        {getButton}
      </div>

      {bill?.anomaly_explanation ? <p className="mt-4 rounded-xl bg-warn-tint p-3 text-sm text-warn">{bill.anomaly_explanation}</p> : null}
      {bill ? <PayBy bill={bill} /> : null}
      {bill && account.history && usageNote(account.history, bill.billing_month_key) ? <p className="mt-5 px-1 text-[1rem] font-semibold">{usageNote(account.history, bill.billing_month_key)}</p> : null}
      {account.history && account.history.length > 1 ? <UsageChart history={account.history} /> : null}
      {account.category === "Electricity" ? <div className="mt-5"><MeterPanel account={account} history /></div> : null}

      <Group>
        {account.can_fetch && canGet ? <Row icon={Plus} title="Enter a bill yourself" detail="If their website is not working" onClick={() => setSheet("bill")} /> : null}
        {bill ? <Row icon={Share2} title={t("Send to family")} detail="Amount, due date and reference" onClick={() => void run(() => shareText(`${accountName(account)} bill, ${monthName(bill.billing_month_key, "long")}: ${rupees(bill.payable_amount)}${bill.due_date ? `, due ${shortDate(bill.due_date)}` : ""}. Reference ${account.reference_number}.\nAdd it in LifeSync: ${familyLine(account.provider_id, account.reference_number)}`))} /> : null}
        {account.official_url ? <Row icon={ExternalLink} title={t("Open official website")} detail="Copies your number, then opens their bill page" onClick={() => openOfficial(account)} /> : null}
        {bill ? <Row icon={canGet ? FileDown : Download} title="Save summary as PDF" onClick={() => void run(async () => saveFile(await downloadUtilityBillPdf(bill.id), `${account.provider_id}_${bill.billing_month_key}.pdf`))} /> : null}
        <Row icon={Trash2} tone="bad" title={t("Remove this bill")} onClick={() => setSheet("remove")} />
      </Group>

      {sheet === "pay" ? <PaySheet account={account} onClose={() => setSheet(null)} /> : null}
      {sheet === "bill" ? <AddBill account={account} onClose={() => setSheet(null)} /> : null}
      {getting ? <GetBill account={account} onClose={() => setParams({}, { replace: true })} /> : null}
      {sheet === "edit" ? (
        <Form
          title="Edit bill"
          submit="Save"
          onClose={() => setSheet(null)}
          fields={[
            { name: "nickname", label: "Name", value: account.nickname ?? "", optional: true },
            ...(account.sample ? [] : [{ name: "reference", label: "Reference number", value: account.reference_number, numeric: true }]),
            { name: "budget", label: "Warn me above (Rs)", type: "number", value: String(account.budget_limit ?? ""), optional: true },
            { name: "split", label: "Split between (people)", type: "number", value: String(account.split_count) },
          ]}
          onSubmit={(v) => run(() => updateUtilityAccount(account.id, { ...(v.reference ? { reference_number: v.reference } : {}), nickname: v.nickname || null, budget_limit: v.budget ? Number(v.budget) : null, split_count: Number(v.split) }), "Saved.")}
        />
      ) : null}
      {sheet === "remove" ? (
        <Confirm title="Remove this bill?" text={`${accountName(account)} will no longer be tracked.`} action="Remove" onClose={() => setSheet(null)} onYes={() => void run(() => deleteUtilityAccount(account.id), "Removed.").then((ok) => { if (ok) navigate("/bills", { replace: true }); })} />
      ) : null}
    </Screen>
  );
}
