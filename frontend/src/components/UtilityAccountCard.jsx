import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  Download,
  Droplets,
  Flame,
  History,
  Pencil,
  RefreshCw,
  Trash2,
  Wifi,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";
import { format } from "date-fns";
import {
  Bar,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
} from "recharts";

import { deleteAccount, exportBills, fetchBillNow, getBillHistory, markPaid, updateAccount } from "../api/utility";

const categoryIcon = {
  Electricity: Zap,
  Gas: Flame,
  Internet: Wifi,
  Water: Droplets,
};

const categoryPillStyle = {
  Electricity: "bg-[rgba(255,185,77,0.15)] text-[var(--color-high)]",
  Gas: "bg-[rgba(255,120,86,0.18)] text-[#ff9b74]",
  Internet: "bg-[rgba(79,182,255,0.15)] text-[#86d4ff]",
  Water: "bg-[rgba(78,212,177,0.16)] text-[#84f0cf]",
};

function getBorderColor(status) {
  if (status === "overdue") return "var(--color-overdue)";
  if (status === "new") return "var(--color-high)";
  if (status === "paid") return "var(--color-low)";
  return "var(--color-border)";
}

function getUnitsLabel(category) {
  if (category === "Electricity") return "kWh";
  if (category === "Gas" || category === "Water") return "m3";
  return "-";
}

function toCurrency(value) {
  if (value == null) return "PKR 0";
  return `PKR ${Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export default function UtilityAccountCard({ account, onAccountUpdated, onAccountRemoved }) {
  const [localAccount, setLocalAccount] = useState(account);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRows, setHistoryRows] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState({
    nickname: account.nickname || "",
    property_label: account.property_label || "",
    budget_limit: account.budget_limit ?? "",
    split_count: account.split_count || 1,
  });

  useEffect(() => {
    setLocalAccount(account);
    setForm({
      nickname: account.nickname || "",
      property_label: account.property_label || "",
      budget_limit: account.budget_limit ?? "",
      split_count: account.split_count || 1,
    });
  }, [account]);

  const Icon = categoryIcon[localAccount.category] || Zap;
  const bill = localAccount.latest_bill;
  const payable = bill?.payable_amount ?? null;
  const dueDate = bill?.due_date ? new Date(bill.due_date) : null;
  const now = new Date();
  const daysLeft = dueDate ? Math.ceil((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null;
  const isOverdue = typeof daysLeft === "number" && daysLeft < 0 && bill?.bill_status !== "paid";
  const dueSoon = typeof daysLeft === "number" && daysLeft >= 0 && daysLeft <= 3 && bill?.bill_status !== "paid";

  const splitShare = useMemo(() => {
    if (!payable || !localAccount.split_count || localAccount.split_count <= 1) return null;
    return payable / localAccount.split_count;
  }, [payable, localAccount.split_count]);

  const overBudget = useMemo(() => {
    if (!localAccount.budget_limit || !payable) return null;
    const overBy = payable - localAccount.budget_limit;
    return overBy > 0 ? overBy : null;
  }, [localAccount.budget_limit, payable]);

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      const result = await fetchBillNow(localAccount.id);
      if (result?.bill) {
        const next = {
          ...localAccount,
          latest_bill: result.bill,
        };
        setLocalAccount(next);
        onAccountUpdated?.(next);
      }
      toast.success(result?.new_bill ? "New bill fetched" : "Bill checked (no change)");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to refresh bill");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleMarkPaid = async () => {
    if (!bill?.id) return;
    const previous = localAccount.latest_bill;
    const optimistic = {
      ...localAccount,
      latest_bill: {
        ...localAccount.latest_bill,
        bill_status: "paid",
      },
    };

    try {
      setIsMarkingPaid(true);
      setLocalAccount(optimistic);
      onAccountUpdated?.(optimistic);
      await markPaid(bill.id);
      toast.success("Marked as paid");
    } catch (error) {
      const rollback = { ...localAccount, latest_bill: previous };
      setLocalAccount(rollback);
      onAccountUpdated?.(rollback);
      toast.error(error?.response?.data?.detail || "Failed to mark paid");
    } finally {
      setIsMarkingPaid(false);
    }
  };

  const handleToggleHistory = async () => {
    const willOpen = !historyOpen;
    setHistoryOpen(willOpen);

    if (willOpen && historyRows.length === 0) {
      try {
        setHistoryLoading(true);
        const rows = await getBillHistory(localAccount.id, 6);
        setHistoryRows(rows);
      } catch (error) {
        toast.error(error?.response?.data?.detail || "Failed to load history");
      } finally {
        setHistoryLoading(false);
      }
    }
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      const payload = {
        nickname: form.nickname || null,
        property_label: form.property_label || null,
        split_count: Number(form.split_count || 1),
      };
      if (form.budget_limit === "" || form.budget_limit == null) {
        payload.budget_limit = null;
      } else {
        payload.budget_limit = Number(form.budget_limit);
      }

      const updated = await updateAccount(localAccount.id, payload);
      setLocalAccount(updated);
      setIsEditing(false);
      onAccountUpdated?.(updated);
      toast.success("Account updated");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to update account");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async () => {
    const confirmed = window.confirm("Remove this utility account?");
    if (!confirmed) return;

    try {
      await deleteAccount(localAccount.id);
      onAccountRemoved?.(localAccount.id);
      toast.success("Account removed");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to remove account");
    }
  };

  return (
    <article className="surface-card p-4" style={{ borderLeft: `3px solid ${getBorderColor(bill?.bill_status)}` }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-[var(--color-text)]" />
            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${categoryPillStyle[localAccount.category] || ""}`}>
              {localAccount.provider_name}
            </span>
          </div>
          <h3 className="text-[15px] font-bold text-[var(--color-text)]">{localAccount.nickname || localAccount.provider_name}</h3>
          {localAccount.property_label && <p className="text-xs muted">{localAccount.property_label}</p>}
          <p className="font-mono text-xs text-[var(--color-text-muted)]">{localAccount.reference_number}</p>
        </div>

        <div className="text-right">
          <p className="text-[22px] font-bold text-[var(--color-text)]">{toCurrency(payable)}</p>
          {splitShare && <p className="text-[13px] font-semibold text-[var(--color-accent)]">(Your share: {toCurrency(splitShare)})</p>}
          {dueDate && (
            <p
              className={`text-sm font-medium ${
                isOverdue ? "text-[var(--color-overdue)]" : dueSoon ? "text-[var(--color-high)]" : "text-[var(--color-text-muted)]"
              }`}
            >
              Due {format(dueDate, "dd MMM yyyy")}
            </p>
          )}
          {typeof daysLeft === "number" && (
            <span
              className={`mt-1 inline-flex rounded-full px-2 py-1 text-xs font-semibold ${
                isOverdue
                  ? "bg-[rgba(255,77,77,0.2)] text-[var(--color-overdue)]"
                  : "bg-[rgba(255,255,255,0.08)] text-[var(--color-text-muted)]"
              }`}
            >
              {isOverdue ? `${Math.abs(daysLeft)} days overdue` : `${daysLeft} days left`}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 text-sm text-[var(--color-text-muted)] md:grid-cols-3">
        <p>Billing month: <span className="text-[var(--color-text)]">{bill?.billing_month || "-"}</span></p>
        <p>
          Units consumed: <span className="text-[var(--color-text)]">{bill?.units_consumed ?? "-"}</span> {getUnitsLabel(localAccount.category)}
        </p>
        <p>
          {bill?.after_due_amount
            ? `After due: ${toCurrency(bill.after_due_amount)}${bill?.due_date ? ` after ${format(new Date(bill.due_date), "dd MMM")}` : ""}`
            : "After due: -"}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[rgba(255,255,255,0.08)] px-2 py-1 text-xs font-semibold uppercase tracking-wide text-[var(--color-text)]">
          {bill?.bill_status || "no bill"}
        </span>
        {overBudget && (
          <span className="rounded-full bg-[rgba(255,77,77,0.2)] px-2 py-1 text-xs font-semibold text-[var(--color-overdue)]">
            Over budget by {toCurrency(overBudget)}
          </span>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary px-3 py-2 text-sm" onClick={handleRefresh} disabled={isRefreshing} type="button">
          <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing" : "Refresh"}
        </button>
        <button
          className="rounded-xl border border-[var(--color-border)] px-3 py-2 text-sm font-semibold text-[var(--color-text)] disabled:cursor-not-allowed disabled:opacity-50"
          onClick={handleMarkPaid}
          disabled={!bill?.id || isMarkingPaid || bill?.bill_status === "paid"}
          type="button"
        >
          <CheckCircle2 className="mr-1 inline h-4 w-4" />
          {isMarkingPaid ? "Saving" : "Mark Paid"}
        </button>
        <button
          className="rounded-xl border border-[var(--color-border)] px-3 py-2 text-sm font-semibold text-[var(--color-text)]"
          onClick={handleToggleHistory}
          type="button"
        >
          <History className="mr-1 inline h-4 w-4" />
          History
        </button>
        <button
          className="rounded-xl border border-[var(--color-border)] px-3 py-2 text-sm font-semibold text-[var(--color-text)]"
          onClick={() => setIsEditing((prev) => !prev)}
          type="button"
        >
          <Pencil className="mr-1 inline h-4 w-4" />
          Edit
        </button>
        <button
          className="rounded-xl border border-[rgba(255,77,77,0.35)] px-3 py-2 text-sm font-semibold text-[var(--color-overdue)]"
          onClick={handleRemove}
          type="button"
        >
          <Trash2 className="mr-1 inline h-4 w-4" />
          Remove
        </button>
      </div>

      {isEditing && (
        <div className="surface-raised mt-4 grid grid-cols-1 gap-2 p-3 md:grid-cols-2">
          <input
            className="w-full"
            value={form.nickname}
            onChange={(event) => setForm((prev) => ({ ...prev, nickname: event.target.value }))}
            placeholder="Nickname"
          />
          <input
            className="w-full"
            value={form.property_label}
            onChange={(event) => setForm((prev) => ({ ...prev, property_label: event.target.value }))}
            placeholder="Property Label"
          />
          <input
            className="w-full"
            value={form.budget_limit}
            onChange={(event) => setForm((prev) => ({ ...prev, budget_limit: event.target.value }))}
            placeholder="Budget Limit"
            type="number"
            min="0"
          />
          <input
            className="w-full"
            value={form.split_count}
            onChange={(event) => setForm((prev) => ({ ...prev, split_count: event.target.value }))}
            type="number"
            min="1"
            max="20"
          />
          <div className="md:col-span-2 flex gap-2">
            <button className="btn-primary px-3 py-2 text-sm" onClick={handleSave} disabled={isSaving} type="button">
              {isSaving ? "Saving" : "Save"}
            </button>
            <button
              className="rounded-xl border border-[var(--color-border)] px-3 py-2 text-sm font-semibold text-[var(--color-text)]"
              onClick={() => setIsEditing(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {historyOpen && (
        <div className="surface-raised mt-4 p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[var(--color-text)]">6-Month Comparison</h4>
            <div className="flex gap-2">
              <button
                className="rounded-lg border border-[var(--color-border)] px-2 py-1 text-xs font-semibold text-[var(--color-text)]"
                onClick={() => exportBills(localAccount.id, "csv")}
                type="button"
              >
                <Download className="mr-1 inline h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                className="rounded-lg border border-[var(--color-border)] px-2 py-1 text-xs font-semibold text-[var(--color-text)]"
                onClick={() => exportBills(localAccount.id, "pdf")}
                type="button"
              >
                <BarChart3 className="mr-1 inline h-3.5 w-3.5" />
                Export PDF
              </button>
            </div>
          </div>

          {historyLoading ? (
            <p className="text-sm muted">Loading history...</p>
          ) : historyRows.length === 0 ? (
            <p className="text-sm muted">No history available yet.</p>
          ) : (
            <>
              <div className="h-64 w-full">
                <ResponsiveContainer>
                  <BarChart data={historyRows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                    <XAxis dataKey="billing_month_key" stroke="var(--color-text-muted)" />
                    <YAxis yAxisId="amount" stroke="var(--color-text-muted)" />
                    <YAxis yAxisId="units" orientation="right" stroke="var(--color-text-muted)" />
                    <Tooltip
                      contentStyle={{
                        background: "#0f1728",
                        border: "1px solid rgba(255,255,255,0.16)",
                        borderRadius: "10px",
                      }}
                    />
                    <Legend />
                    <Bar yAxisId="amount" dataKey="payable_amount" name="Amount" fill="var(--color-accent)" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="units" dataKey="units_consumed" name="Units" fill="#36cfc9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left text-xs">
                  <thead>
                    <tr className="text-[var(--color-text-muted)]">
                      <th className="py-1 pr-3">Month</th>
                      <th className="py-1 pr-3">Amount</th>
                      <th className="py-1 pr-3">Units</th>
                      <th className="py-1 pr-3">Amount %</th>
                      <th className="py-1 pr-3">Units %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyRows.map((row) => (
                      <tr key={row.billing_month_key} className="border-t border-[var(--color-border)] text-[var(--color-text)]">
                        <td className="py-1 pr-3">{row.billing_month}</td>
                        <td className="py-1 pr-3">{toCurrency(row.payable_amount)}</td>
                        <td className="py-1 pr-3">{row.units_consumed ?? "-"}</td>
                        <td className="py-1 pr-3">{row.pct_change_amount == null ? "-" : `${row.pct_change_amount}%`}</td>
                        <td className="py-1 pr-3">{row.pct_change_units == null ? "-" : `${row.pct_change_units}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </article>
  );
}
