import { AlertCircle, ArrowDownRight, ArrowUpRight, CalendarClock, CheckCircle2, Layers } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";

import EmptyState from "../components/EmptyState";
import ItemCard from "../components/ItemCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { listReminders } from "../api/reminders";
import { getMonthlyReport } from "../api/reports";
import { getAnalytics } from "../api/utility";
import { useItems, useItemsSummary } from "../hooks/useItems";

export default function Dashboard() {
  const summaryQuery = useItemsSummary();
  const timelineQuery = useItems({ resolved: false });
  const remindersQuery = useQuery({
    queryKey: ["reminders", "dashboard-today"],
    queryFn: () => listReminders(true),
  });
  const utilityAnalyticsQuery = useQuery({
    queryKey: ["utility", "analytics", "dashboard-today"],
    queryFn: () => getAnalytics(),
  });

  const now = new Date();
  const thisMonth = now.getMonth() + 1;
  const thisYear = now.getFullYear();
  const lastMonth = thisMonth === 1 ? 12 : thisMonth - 1;
  const lastMonthYear = thisMonth === 1 ? thisYear - 1 : thisYear;

  const lastMonthReportQuery = useQuery({
    queryKey: ["report", lastMonth, lastMonthYear],
    queryFn: () => getMonthlyReport(lastMonth, lastMonthYear),
  });

  const currentMonthReportQuery = useQuery({
    queryKey: ["report", thisMonth, thisYear],
    queryFn: () => getMonthlyReport(thisMonth, thisYear),
  });

  if (summaryQuery.isLoading || timelineQuery.isLoading) {
    return <LoadingSpinner label="Loading dashboard data..." />;
  }

  const summary = summaryQuery.data || {};
  const activeItems = timelineQuery.data?.items || [];
  const dueReminders = remindersQuery.data || [];
  const utilityUpcoming = utilityAnalyticsQuery.data?.upcoming_due || [];
  const duplicatesDetected = summary.duplicates_detected || 0;

  const todayEnd = new Date();
  todayEnd.setHours(23, 59, 59, 999);
  const dueTodayItems = activeItems.filter((item) => {
    if (!item.due_date) return false;
    return new Date(item.due_date) <= todayEnd;
  });
  const utilityDueToday = utilityUpcoming.filter((bill) => (bill.days_left ?? 999) <= 0);
  const utilityDueTotal = utilityDueToday.reduce((sum, bill) => sum + Number(bill.amount || 0), 0);

  const metrics = [
    { label: "Total items", value: summary.total || 0, icon: Layers },
    { label: "Overdue", value: summary.overdue || 0, icon: AlertCircle },
    { label: "High Urgency", value: summary.high_urgency || 0, icon: CalendarClock },
    { label: "Resolved", value: summary.resolved || 0, icon: CheckCircle2 },
  ];

  const charDataObj = summary.by_category || {};
  const chartData = Object.entries(charDataObj).map(([key, value]) => ({
    name: key,
    value,
  }));

  const lastMonthReport = lastMonthReportQuery.data;
  const currentMonthReport = currentMonthReportQuery.data;
  const lastMonthSpending = lastMonthReport?.report_data?.spending_by_type || {};
  const currentMonthSpending = currentMonthReport?.report_data?.spending_by_type || {};

  const reportChartData = Object.entries(lastMonthSpending).map(([name, value]) => ({
    name,
    value,
  }));

  const comparisonKeys = Array.from(new Set([...Object.keys(lastMonthSpending), ...Object.keys(currentMonthSpending)]));
  const comparisonRows = comparisonKeys.map((category) => {
    const prevVal = Number(lastMonthSpending[category] || 0);
    const currVal = Number(currentMonthSpending[category] || 0);
    const delta = currVal - prevVal;
    return { category, prevVal, currVal, delta };
  });

  return (
    <div className="space-y-6">
      <div className="hero-banner rounded-2xl p-4 text-sm text-[var(--color-text)]">
        Connect Gmail in Settings to auto-sync actionable life admin emails.
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <article className="surface-card metric-card" key={metric.label}>
            <metric.icon className="h-5 w-5 text-[var(--color-accent)]" />
            <p className="metric-label">{metric.label}</p>
            <p className="metric-value">{metric.value}</p>
          </article>
        ))}
      </section>

      <section className="surface-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[var(--color-text)]">Unified Today Dashboard</h2>
          <span className="text-xs muted">Live view of what needs attention now</span>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--color-border)] p-3">
            <p className="text-xs uppercase text-[var(--color-text-muted)]">Due today or overdue</p>
            <p className="text-xl font-bold text-[var(--color-text)]">{dueTodayItems.length} items</p>
            {dueTodayItems.length > 0 ? (
              <div className="mt-2 space-y-1 text-sm">
                {dueTodayItems.slice(0, 3).map((item) => (
                  <Link key={item.id} to={`/items?highlight=${item.id}`} className="block text-[var(--color-accent)] underline">
                    {item.title}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm muted">No urgent due items today.</p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--color-border)] p-3">
            <p className="text-xs uppercase text-[var(--color-text-muted)]">Unread reminders</p>
            <p className="text-xl font-bold text-[var(--color-text)]">{dueReminders.length}</p>
            {dueReminders.length > 0 ? (
              <div className="mt-2 space-y-1 text-sm">
                {dueReminders.slice(0, 3).map((reminder) => (
                  <Link
                    key={reminder.id}
                    to={`/items?highlight=${reminder.extracted_item_id}`}
                    className="block text-[var(--color-accent)] underline"
                  >
                    {reminder.item_title || "Reminder"}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm muted">No unread reminders due now.</p>
            )}
          </div>

          <div className="rounded-xl border border-[var(--color-border)] p-3">
            <p className="text-xs uppercase text-[var(--color-text-muted)]">Utility bills due now</p>
            <p className="text-xl font-bold text-[var(--color-text)]">{utilityDueToday.length}</p>
            <p className="mt-1 text-sm muted">PKR {utilityDueTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
            <Link to="/utility" className="mt-2 inline-block text-sm text-[var(--color-accent)] underline">
              Open Utility Tracker
            </Link>
          </div>
        </div>
      </section>

      {duplicatesDetected > 0 ? (
        <div className="rounded-xl border border-[rgba(255,140,0,0.4)] bg-[rgba(255,140,0,0.14)] px-4 py-3 text-sm font-medium text-[var(--color-high)]">
          {duplicatesDetected} duplicates detected
        </div>
      ) : null}

      <section className="surface-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-text)]">Last month summary</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm muted">
              {lastMonthReport?.ai_summary || "Summary unavailable yet."}
            </p>
          </div>
          <Link
            to={`/reports/${lastMonth}?year=${lastMonthYear}`}
            className="btn-primary text-sm font-semibold"
          >
            View full report
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-56 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-2">
            {reportChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm muted">No spending data for last month</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={reportChartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#8b8fa8" }} axisLine={{ stroke: "rgba(255,255,255,0.12)" }} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "#8b8fa8" }} axisLine={{ stroke: "rgba(255,255,255,0.12)" }} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#6c63ff" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3">
            <p className="text-sm font-semibold text-[var(--color-text)]">This month vs last month</p>
            {comparisonRows.length === 0 ? (
              <p className="text-sm muted">No category comparison available yet.</p>
            ) : (
              comparisonRows.map((row) => (
                <div
                  key={row.category}
                  className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm"
                >
                  <span className="capitalize text-[var(--color-text)]">{row.category}</span>
                  <span className="flex items-center gap-1 font-semibold">
                    {row.delta >= 0 ? (
                      <ArrowUpRight className="h-4 w-4 text-red-500" />
                    ) : (
                      <ArrowDownRight className="h-4 w-4 text-emerald-500" />
                    )}
                    <span className={row.delta >= 0 ? "text-red-600" : "text-emerald-600"}>
                      {row.delta >= 0 ? "+" : ""}
                      {row.delta.toFixed(2)}
                    </span>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="surface-card xl:col-span-2 p-4">
          <h2 className="mb-4 text-lg font-semibold text-[var(--color-text)]">Urgency Timeline</h2>
          <div className="max-h-[500px] space-y-3 overflow-y-auto pr-1">
            {activeItems.length === 0 ? (
              <EmptyState
                title="No upcoming deadlines"
                description="Upload a document or sync Gmail to build your timeline."
                actionLabel="Upload document"
                actionTo="/upload"
              />
            ) : (
              activeItems.map((item) => <ItemCard item={item} key={item.id} />)
            )}
          </div>
        </section>

        <aside className="surface-card p-4">
          <h2 className="mb-4 text-lg font-semibold text-[var(--color-text)]">Unresolved by Category</h2>
          <div className="h-64 sm:h-80">
            {chartData.length === 0 ? (
              <EmptyState title="No chart data yet" description="Category chart appears after extraction." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#8b8fa8" }} axisLine={{ stroke: "rgba(255,255,255,0.12)" }} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: "#8b8fa8" }} axisLine={{ stroke: "rgba(255,255,255,0.12)" }} tickLine={false} allowDecimals={false} />
                  <Tooltip cursor={{ fill: "transparent" }} />
                  <Bar dataKey="value" fill="#4da3ff" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
