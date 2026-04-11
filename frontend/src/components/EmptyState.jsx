import { Link } from "react-router-dom";

export default function EmptyState({ title, description, actionLabel, actionTo }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-slate-300 p-6 text-center">
      <h3 className="text-base font-semibold text-brand-ink">{title}</h3>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      {actionLabel && actionTo && (
        <Link className="mt-3 inline-flex rounded-lg bg-brand-ink px-3 py-2 text-sm font-semibold text-white" to={actionTo}>
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
