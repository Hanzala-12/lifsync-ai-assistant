import { format } from "date-fns";
import { Link } from "react-router-dom";

const sourceBadgeMap = {
  gmail: "source-badge source-gmail",
  email: "source-badge source-gmail",
  outlook: "source-badge source-outlook",
  upload: "source-badge source-upload",
  manual: "source-badge source-manual",
  whatsapp: "source-badge source-whatsapp",
};

const sourceLabelMap = {
  gmail: "Gmail",
  email: "Gmail",
  outlook: "Outlook",
  upload: "Upload",
  manual: "Manual",
  whatsapp: "WhatsApp",
};

export default function DocumentCard({ document }) {
  const source = String(document.source || "upload").toLowerCase();
  const badgeClass = sourceBadgeMap[source] || sourceBadgeMap.upload;
  const sourceLabel = sourceLabelMap[source] || source;

  return (
    <article className="surface-card p-4">
      <h3 className="text-base font-semibold text-[var(--color-text)]">{document.title}</h3>
      <p className="mt-2 text-sm muted">
        Source: <span className={badgeClass}>{sourceLabel}</span>
      </p>
      <p className="text-sm muted">Created: {format(new Date(document.created_at), "PPP")}</p>
      <Link className="btn-primary mt-3 inline-flex text-sm font-semibold" to={`/documents/${document.id}`}>
        View Details
      </Link>
    </article>
  );
}
