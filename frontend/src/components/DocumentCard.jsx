import { format } from "date-fns";
import { Link } from "react-router-dom";

export default function DocumentCard({ document }) {
  return (
    <article className="rounded-2xl bg-white p-4 shadow-soft">
      <h3 className="text-base font-semibold text-brand-ink">{document.title}</h3>
      <p className="mt-1 text-sm text-slate-500">Source: {document.source}</p>
      <p className="text-sm text-slate-500">Created: {format(new Date(document.created_at), "PPP")}</p>
      <Link className="mt-3 inline-flex rounded-lg bg-brand-ink px-3 py-2 text-sm font-semibold text-white" to={`/documents/${document.id}`}>
        View Details
      </Link>
    </article>
  );
}
