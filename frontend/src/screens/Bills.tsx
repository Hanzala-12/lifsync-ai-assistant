import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "../ui/icons";
import { listUtilityAccounts, UtilityAccount } from "@/lib/services";
import { daysFromNow, tap, useData } from "../ui/data";
import { Button, Empty, IconButton, Loading, Screen } from "../ui/kit";
import { AddAccount } from "../ui/forms";
import { BillExample } from "../ui/examples";
import { markPaid } from "../ui/paid";
import { PaySheet } from "../ui/pay";
import { BillPaper } from "../ui/paper";
import { billIsOld } from "../ui/bill";

const groups = ["Overdue", "Due soon", "Later", "No bill yet", "Paid"] as const;

function groupOf(a: UtilityAccount): (typeof groups)[number] {
  const bill = a.latest_bill;
  if (!bill) return "No bill yet";
  if (bill.bill_status === "paid") return "Paid";
  const days = bill.due_date ? daysFromNow(bill.due_date) : 99;
  return days < 0 ? "Overdue" : days <= 7 ? "Due soon" : "Later";
}

export function Bills() {
  const navigate = useNavigate();
  const { data } = useData(() => listUtilityAccounts(1, 100), "", "bills");
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<UtilityAccount | null>(null);
  const [justPaid, setJustPaid] = useState("");
  const accounts = [...(data?.items ?? [])].sort((a, b) => (a.latest_bill?.due_date ?? "9999").localeCompare(b.latest_bill?.due_date ?? "9999"));
  const unpaid = accounts.filter((a) => a.latest_bill && a.latest_bill.bill_status !== "paid");

  return (
    <Screen title="Bills" action={accounts.length ? <IconButton icon={Plus} label="Add a bill" onClick={() => setAdding(true)} /> : null}>
      {!data ? (
        <Loading />
      ) : !accounts.length ? (
        <Empty title="No bills yet" hint="Type the number from any old bill once. The amount and due date then stay here." example={<BillExample />}>
          <Button onClick={() => setAdding(true)}>Add a bill</Button>
        </Empty>
      ) : (
        groups.map((group) => {
          const list = accounts.filter((a) => groupOf(a) === group);
          return list.length ? (
            <section key={group} className="mt-6 first:mt-1">
              <h2 className="pb-2 font-bold">{group}</h2>
              <ul className="space-y-4">
                {list.map((a) => {
                  const bill = a.latest_bill;
                  const open = bill && bill.bill_status !== "paid";
                  return (
                    <li key={a.id}>
                      <BillPaper account={a} landing={justPaid === bill?.id} onOpen={() => { tap(); navigate(`/bills/${a.id}`); }}>
                        {open ? (
                          <div className="mt-3 flex gap-2">
                            <Button kind={a === unpaid[0] ? "main" : "soft"} onClick={() => { tap(); setPaying(a); }}>Pay</Button>
                            <Button kind="soft" onClick={() => { setJustPaid(bill.id); void markPaid(bill.id); }}>Mark as paid</Button>
                          </div>
                        ) : billIsOld(a) && bill ? (
                          <button type="button" className="min-h-12 text-start font-semibold underline" onClick={() => navigate(`/bills/${a.id}`)}>A newer bill may be out. Open to get it.</button>
                        ) : null}
                      </BillPaper>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null;
        })
      )}
      {paying ? <PaySheet account={paying} onClose={() => setPaying(null)} /> : null}
      {adding ? <AddAccount onClose={() => setAdding(false)} onAdded={(path) => navigate(path)} /> : null}
    </Screen>
  );
}
