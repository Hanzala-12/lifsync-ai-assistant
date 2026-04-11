import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";

import EmptyState from "../components/EmptyState";
import ItemCard from "../components/ItemCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { getDocumentById } from "../api/documents";

export default function DocumentDetail() {
  const { id } = useParams();

  const { data, isLoading, error } = useQuery({
    queryKey: ["document", id],
    queryFn: () => getDocumentById(id),
  });

  if (isLoading) return <LoadingSpinner label="Loading document details..." />;
  if (error) return <div className="text-red-500">Failed to load document</div>;

  const { document, items } = data || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold text-brand-ink">{document?.title || "Document"}</h1>
        <div className="flex gap-4 text-sm text-slate-500">
          <span>Source: <span className="font-semibold uppercase">{document?.source}</span></span>
          {document?.created_at && <span>Imported: {format(new Date(document.created_at), "PPP")}</span>}
          {document?.original_filename && <span>File: {document.original_filename}</span>}
        </div>
      </div>

      <section className="rounded-2xl bg-white p-4 shadow-soft">
        <h2 className="mb-4 text-lg font-semibold text-brand-ink">Extracted Action Items</h2>
        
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

      <section className="rounded-2xl bg-white p-4 shadow-soft">
        <h2 className="mb-2 text-lg font-semibold text-brand-ink">Raw Analyzed Text</h2>
        <div className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          {document?.raw_text}
        </div>
      </section>
    </div>
  );
}
