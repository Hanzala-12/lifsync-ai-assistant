import { Link } from "react-router-dom";

export default function EmptyState({ title, description, actionLabel, actionTo }) {
  return (
    <div className="surface-raised mt-4 border border-dashed border-[var(--color-border)] p-6 text-center">
      <h3 className="text-base font-semibold text-[var(--color-text)]">{title}</h3>
      <p className="mt-1 text-sm muted">{description}</p>
      {actionLabel && actionTo && (
        <Link className="btn-primary mt-3 inline-flex text-sm font-semibold" to={actionTo}>
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
