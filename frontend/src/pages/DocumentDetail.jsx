import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import EmptyState from "../components/EmptyState";
import ItemCard from "../components/ItemCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { getDocumentById } from "../api/documents";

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

export default function DocumentDetail() {
  const { id } = useParams();

  const { data, isLoading, error } = useQuery({
    queryKey: ["document", id],
    queryFn: () => getDocumentById(id),
  });

  if (isLoading) return <LoadingSpinner label="Loading document details..." />;
  if (error) return <div className="text-red-500">Failed to load document</div>;

  const { document, items } = data || {};
  const source = String(document?.source || "upload").toLowerCase();
  const sourceBadgeClass = sourceBadgeMap[source] || sourceBadgeMap.upload;
  const sourceLabel = sourceLabelMap[source] || source;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">{document?.title || "Document"}</h1>
        <div className="flex flex-wrap gap-4 text-sm muted">
          <span>
            Source: <span className={sourceBadgeClass}>{sourceLabel}</span>
          </span>
          {document?.created_at && <span>Imported: {format(new Date(document.created_at), "PPP")}</span>}
          {document?.original_filename && <span>File: {document.original_filename}</span>}
        </div>
      </div>

      <section className="surface-card p-4">
        <h2 className="mb-4 text-lg font-semibold text-[var(--color-text)]">Extracted Action Items</h2>
        
        {items && items.length > 0 ? (
          <div className="space-y-3">
            {items.map(item => (
               <ItemCard key={item.id} item={item} />
            ))}
          </div>
        ) : (
          <EmptyState title="No items found" description="The AI did not extract any actionable deadlines or bills from this document." />
        )}
      </section>

      <section className="surface-card p-4">
        <h2 className="mb-2 text-lg font-semibold text-[var(--color-text)]">Raw Analyzed Text</h2>
        <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-sm muted">
          {document?.raw_text}
        </div>
      </section>
    </div>
  );
}
