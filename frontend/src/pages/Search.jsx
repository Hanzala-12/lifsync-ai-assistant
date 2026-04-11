import { Search as SearchIcon } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";

import { globalSearch } from "../api/search";
import LoadingSpinner from "../components/LoadingSpinner";
import EmptyState from "../components/EmptyState";

function ResultSection({ title, count, children }) {
  return (
    <section className="surface-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[var(--color-text)]">{title}</h2>
        <span className="text-xs muted">{count}</span>
      </div>
      {children}
    </section>
  );
}

export default function Search() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialQuery = searchParams.get("q") || "";
  const [queryInput, setQueryInput] = useState(initialQuery);

  const query = useMemo(() => (searchParams.get("q") || "").trim(), [searchParams]);

  const searchQuery = useQuery({
    queryKey: ["global-search", query],
    queryFn: () => globalSearch(query),
    enabled: query.length >= 2,
  });

  const handleSubmit = (event) => {
    event.preventDefault();
    const nextQuery = queryInput.trim();
    if (nextQuery.length < 2) return;
    navigate(`/search?q=${encodeURIComponent(nextQuery)}`);
  };

  const results = searchQuery.data;
  const documentResults = results?.documents || [];
  const itemResults = results?.items || [];
  const reminderResults = results?.reminders || [];
  const utilityResults = results?.utility_accounts || [];

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">Global Search</h1>

      <form className="surface-card flex items-center gap-2 p-3" onSubmit={handleSubmit}>
        <SearchIcon className="h-4 w-4 text-[var(--color-text-muted)]" />
        <input
          className="w-full"
          placeholder="Search documents, items, reminders, utility references..."
          value={queryInput}
          onChange={(event) => setQueryInput(event.target.value)}
        />
        <button className="btn-primary px-3 py-2 text-sm" type="submit">
          Search
        </button>
      </form>

      {query.length < 2 ? (
        <EmptyState title="Type at least 2 characters" description="Search is available across all your modules." />
      ) : searchQuery.isLoading ? (
        <LoadingSpinner label="Searching across LifeSync..." />
      ) : (
        <div className="space-y-4">
          <ResultSection title="Documents" count={documentResults.length}>
            {documentResults.length === 0 ? (
              <p className="text-sm muted">No matching documents.</p>
            ) : (
              <div className="space-y-2">
                {documentResults.map((doc) => (
                  <Link
                    key={doc.id}
                    to={`/documents/${doc.id}`}
                    className="block rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3"
                  >
                    <p className="font-semibold text-[var(--color-text)]">{doc.title}</p>
                    <p className="mt-1 text-xs muted">{String(doc.source).toUpperCase()} - {formatDistanceToNow(new Date(doc.created_at), { addSuffix: true })}</p>
                    {doc.snippet ? <p className="mt-2 text-sm muted">{doc.snippet}</p> : null}
                  </Link>
                ))}
              </div>
            )}
          </ResultSection>

          <ResultSection title="Items" count={itemResults.length}>
            {itemResults.length === 0 ? (
              <p className="text-sm muted">No matching items.</p>
            ) : (
              <div className="space-y-2">
                {itemResults.map((item) => (
                  <Link
                    key={item.id}
                    to={`/items?highlight=${item.id}&include_duplicates=true`}
                    className="block rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3"
                  >
                    <p className="font-semibold text-[var(--color-text)]">{item.title}</p>
                    <p className="text-xs muted">
                      {String(item.item_type).toUpperCase()} - {item.entity_name || "Unknown entity"}
                    </p>
                    <p className="mt-1 text-xs muted">
                      Urgency: {item.final_urgency} - {item.is_resolved ? "Resolved" : "Open"}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </ResultSection>

          <ResultSection title="Reminders" count={reminderResults.length}>
            {reminderResults.length === 0 ? (
              <p className="text-sm muted">No matching reminders.</p>
            ) : (
              <div className="space-y-2">
                {reminderResults.map((reminder) => (
                  <Link
                    key={reminder.id}
                    to={`/items?highlight=${reminder.extracted_item_id}&include_duplicates=true`}
                    className="block rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3"
                  >
                    <p className="font-semibold text-[var(--color-text)]">{reminder.item_title || "Reminder"}</p>
                    <p className="text-xs muted">
                      {String(reminder.channel).toUpperCase()} - {reminder.is_recurring ? `${reminder.recurrence_pattern} every ${reminder.recurrence_interval}` : "one-time"}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </ResultSection>

          <ResultSection title="Utility Accounts" count={utilityResults.length}>
            {utilityResults.length === 0 ? (
              <p className="text-sm muted">No matching utility accounts.</p>
            ) : (
              <div className="space-y-2">
                {utilityResults.map((account) => (
                  <Link
                    key={account.id}
                    to="/utility"
                    className="block rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3"
                  >
                    <p className="font-semibold text-[var(--color-text)]">{account.nickname || account.provider_name}</p>
                    <p className="text-xs muted">{account.provider_id} - {account.reference_number}</p>
                    {account.property_label ? <p className="text-xs muted">{account.property_label}</p> : null}
                  </Link>
                ))}
              </div>
            )}
          </ResultSection>
        </div>
      )}
    </div>
  );
}
