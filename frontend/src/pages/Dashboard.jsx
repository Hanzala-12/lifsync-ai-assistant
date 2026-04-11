import { AlertCircle, CalendarClock, CheckCircle2, Layers } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import EmptyState from "../components/EmptyState";
import ItemCard from "../components/ItemCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { useItems, useItemsSummary } from "../hooks/useItems";

export default function Dashboard() {
  const summaryQuery = useItemsSummary();
  const timelineQuery = useItems({ resolved: false });

  if (summaryQuery.isLoading || timelineQuery.isLoading) {
    return <LoadingSpinner label="Loading dashboard data..." />;
  }

  const summary = summaryQuery.data || {};
  const activeItems = timelineQuery.data?.items || [];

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

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-brand-clay/20 bg-brand-clay/10 p-4 text-sm text-brand-ink">
        Connect Gmail in Settings to auto-sync actionable life admin emails.
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map((metric) => (
          <article className="rounded-2xl bg-white p-4 shadow-soft" key={metric.label}>
            <metric.icon className="h-5 w-5 text-brand-clay" />
            <p className="mt-3 text-sm text-slate-500">{metric.label}</p>
            <p className="text-2xl font-bold text-brand-ink">{metric.value}</p>
          </article>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="rounded-2xl bg-white p-4 shadow-soft xl:col-span-2">
          <h2 className="text-lg font-semibold text-brand-ink mb-4">Urgency Timeline</h2>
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

        <aside className="rounded-2xl bg-white p-4 shadow-soft">
          <h2 className="text-lg font-semibold text-brand-ink mb-4">Unresolved by Category</h2>
          <div className="h-64 sm:h-80">
            {chartData.length === 0 ? (
              <EmptyState title="No chart data yet" description="Category chart appears after extraction." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip cursor={{ fill: "transparent" }} />
                  <Bar dataKey="value" fill="#c07a4f" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
