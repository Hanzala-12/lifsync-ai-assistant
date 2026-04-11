const urgencyClasses = {
  overdue: "bg-red-100 text-red-700 border-red-200",
  high: "bg-orange-100 text-orange-700 border-orange-200",
  medium: "bg-yellow-100 text-yellow-700 border-yellow-200",
  low: "bg-slate-100 text-slate-700 border-slate-200",
};

export default function UrgencyBadge({ urgency = "low" }) {
  const color = urgencyClasses[urgency] || urgencyClasses.low;

  return <span className={`rounded-full border px-2 py-1 text-xs font-semibold uppercase ${color}`}>{urgency}</span>;
}
