const urgencyClasses = {
  overdue: "badge-urgency badge-overdue",
  high: "badge-urgency badge-high",
  medium: "badge-urgency badge-medium",
  low: "badge-urgency badge-low",
};

export default function UrgencyBadge({ urgency = "low" }) {
  const color = urgencyClasses[urgency] || urgencyClasses.low;

  return <span className={`${color}`}>{urgency}</span>;
}
