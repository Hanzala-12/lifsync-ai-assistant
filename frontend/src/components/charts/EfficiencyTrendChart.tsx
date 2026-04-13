import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type EfficiencyTrendChartProps = {
  data: Array<{ month: string; avg_km_per_litre: number }>;
};

export function EfficiencyTrendChart({ data }: EfficiencyTrendChartProps) {
  if (data.length === 0) {
    return <div className="text-sm text-muted-foreground">No efficiency data yet.</div>;
  }

  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
          <XAxis dataKey="month" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
          <Line type="monotone" dataKey="avg_km_per_litre" stroke="#14b8a6" strokeWidth={2} dot={{ r: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
