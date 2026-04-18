import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPKR, formatPKRCompact } from "@/lib/format";

type SpendDataset = {
  label: string;
  data: number[];
  vehicle_id?: string;
  medication_id?: string;
};

type MonthlySpendChartProps = {
  labels: string[];
  datasets: SpendDataset[];
};

const PALETTE = [
  "#0ea5e9",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#8b5cf6",
  "#14b8a6",
];

export function MonthlySpendChart({ labels, datasets }: MonthlySpendChartProps) {
  const rows = labels.map((label, index) => {
    const row: Record<string, number | string> = { name: label };
    for (const dataset of datasets) {
      row[dataset.label] = dataset.data[index] ?? 0;
    }
    return row;
  });

  if (datasets.length === 0) {
    return <div className="text-sm text-muted-foreground">No chart data available yet.</div>;
  }

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
          <XAxis dataKey="name" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(value) => formatPKRCompact(value as number)} />
          <Tooltip formatter={(value: number) => [formatPKR(value), "Amount"]} contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
          {datasets.map((dataset, index) => (
            <Line
              key={`${dataset.label}-${index}`}
              type="monotone"
              dataKey={dataset.label}
              stroke={PALETTE[index % PALETTE.length]}
              strokeWidth={2}
              dot={{ r: 2 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
