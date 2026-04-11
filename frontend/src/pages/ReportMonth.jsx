import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useParams, useSearchParams } from "react-router-dom";

import LoadingSpinner from "../components/LoadingSpinner";
import { getMonthlyReport } from "../api/reports";

export default function ReportMonth() {
  const { month } = useParams();
  const [searchParams] = useSearchParams();
  const now = new Date();
  const selectedMonth = Number(month || now.getMonth() + 1);
  const selectedYear = Number(searchParams.get("year") || now.getFullYear());

  const reportQuery = useQuery({
    queryKey: ["report", selectedMonth, selectedYear],
    queryFn: () => getMonthlyReport(selectedMonth, selectedYear),
  });

  if (reportQuery.isLoading) {
    return <LoadingSpinner label="Loading report..." />;
  }

  const report = reportQuery.data;
  const spendingByType = report?.report_data?.spending_by_type || {};
  const chartData = Object.entries(spendingByType).map(([name, value]) => ({ name, value }));
  const topEntities = report?.report_data?.top_entities || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text)]">Monthly Report</h1>
        <p className="text-sm muted">
          {selectedMonth}/{selectedYear}
        </p>
      </div>

      <section className="surface-card p-4">
        <h2 className="text-lg font-semibold text-[var(--color-text)]">AI Summary</h2>
        <p className="mt-2 whitespace-pre-wrap text-sm muted">{report?.ai_summary}</p>
      </section>

      <section className="surface-card p-4">
        <h2 className="text-lg font-semibold text-[var(--color-text)]">Spending by Category</h2>
        <div className="mt-4 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="name" tick={{ fill: "#8b8fa8", fontSize: 12 }} axisLine={{ stroke: "rgba(255,255,255,0.12)" }} tickLine={false} />
              <YAxis tick={{ fill: "#8b8fa8", fontSize: 12 }} axisLine={{ stroke: "rgba(255,255,255,0.12)" }} tickLine={false} />
              <Tooltip />
              <Bar dataKey="value" fill="#6c63ff" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="surface-card p-4">
        <h2 className="text-lg font-semibold text-[var(--color-text)]">Top Entities</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--color-border)] muted">
                <th className="py-2 pr-4">Entity</th>
                <th className="py-2 pr-4">Count</th>
                <th className="py-2 pr-4">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              {topEntities.map((entity) => (
                <tr key={entity.entity_name} className="border-b border-[rgba(255,255,255,0.06)]">
                  <td className="py-2 pr-4 text-[var(--color-text)]">{entity.entity_name}</td>
                  <td className="py-2 pr-4 muted">{entity.count}</td>
                  <td className="py-2 pr-4 muted">{Number(entity.total_amount || 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
