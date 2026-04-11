import { useState } from "react";

import DocumentCard from "../components/DocumentCard";
import EmptyState from "../components/EmptyState";
import LoadingSpinner from "../components/LoadingSpinner";
import { useDocuments } from "../hooks/useDocuments";

export default function Documents() {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const { data, isLoading } = useDocuments({ page, limit: 20, query });

  if (isLoading) {
    return <LoadingSpinner label="Loading documents..." />;
  }

  const documents = data?.items || [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">Documents</h1>
      <input
        className="w-full"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search documents"
        value={query}
      />

      {documents.length === 0 ? (
        <EmptyState
          title="No documents yet"
          description="Upload your first PDF, image, or pasted text to get started."
          actionLabel="Go to upload"
          actionTo="/upload"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {documents.map((document) => (
            <DocumentCard document={document} key={document.id} />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between">
        <button
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm text-[var(--color-text)] disabled:cursor-not-allowed disabled:opacity-40"
          disabled={page <= 1}
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          type="button"
        >
          Previous
        </button>
        <span className="text-sm muted">Page {page}</span>
        <button
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm text-[var(--color-text)]"
          onClick={() => setPage((current) => current + 1)}
          type="button"
        >
          Next
        </button>
      </div>
    </div>
  );
}
