import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import ItemCard from "../components/ItemCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { useItems } from "../hooks/useItems";

export default function Items() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filterType, setFilterType] = useState("");
  const [filterUrgency, setFilterUrgency] = useState("");
  const [filterResolved, setFilterResolved] = useState("false");
  const showDuplicates = searchParams.get("include_duplicates") === "true";
  const highlightedItemId = searchParams.get("highlight") || "";

  const queryParams = {};
  if (filterType) queryParams.type = filterType;
  if (filterUrgency) queryParams.urgency = filterUrgency;
  if (filterResolved !== "") {
    queryParams.resolved = filterResolved === "true";
  }
  if (showDuplicates) {
    queryParams.include_duplicates = true;
  }

  const handleToggleDuplicates = (checked) => {
    const next = new URLSearchParams(searchParams);
    if (checked) {
      next.set("include_duplicates", "true");
    } else {
      next.delete("include_duplicates");
      next.delete("highlight");
    }
    setSearchParams(next, { replace: true });
  };

  const { data, isLoading } = useItems(queryParams);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">All Extracted Items</h1>
      
      <div className="surface-card flex flex-wrap gap-3 p-3">
        <select
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm text-[var(--color-text)]"
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
        >
          <option value="">All Types</option>
          <option value="bill">Bills</option>
          <option value="deadline">Deadlines</option>
          <option value="appointment">Appointments</option>
          <option value="renewal">Renewals</option>
          <option value="subscription">Subscriptions</option>
          <option value="other">Other</option>
        </select>
        
        <select
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm text-[var(--color-text)]"
          value={filterUrgency}
          onChange={(e) => setFilterUrgency(e.target.value)}
        >
          <option value="">Any Urgency</option>
          <option value="overdue">Overdue</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        <select
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] px-3 py-2 text-sm text-[var(--color-text)]"
          value={filterResolved}
          onChange={(e) => setFilterResolved(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="false">Unresolved</option>
          <option value="true">Resolved</option>
        </select>

        <label className="inline-flex items-center gap-2 rounded-lg border border-[rgba(255,140,0,0.4)] bg-[rgba(255,140,0,0.12)] px-3 py-2 text-sm text-[var(--color-high)]">
          <input
            type="checkbox"
            checked={showDuplicates}
            onChange={(e) => handleToggleDuplicates(e.target.checked)}
          />
          Show duplicates
        </label>
      </div>

      {isLoading ? (
        <LoadingSpinner label="Loading items..." />
      ) : data?.items?.length === 0 ? (
        <EmptyState title="No items found" description="Try adjusting your filters or upload more documents." />
      ) : (
        <div className="space-y-3">
          {data?.items.map((item) => (
            <ItemCard item={item} key={item.id} highlighted={item.id === highlightedItemId} />
          ))}
        </div>
      )}
    </div>
  );
}
