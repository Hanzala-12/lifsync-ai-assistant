import { useState } from "react";
import EmptyState from "../components/EmptyState";
import ItemCard from "../components/ItemCard";
import LoadingSpinner from "../components/LoadingSpinner";
import { useItems } from "../hooks/useItems";

export default function Items() {
  const [filterType, setFilterType] = useState("");
  const [filterUrgency, setFilterUrgency] = useState("");
  const [filterResolved, setFilterResolved] = useState("false");

  const queryParams = {};
  if (filterType) queryParams.type = filterType;
  if (filterUrgency) queryParams.urgency = filterUrgency;
  if (filterResolved !== "") {
    queryParams.resolved = filterResolved === "true";
  }

  const { data, isLoading } = useItems(queryParams);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-brand-ink">All Extracted Items</h1>
      
      <div className="flex flex-wrap gap-3 rounded-xl bg-white p-3 shadow-soft">
        <select
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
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
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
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
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
          value={filterResolved}
          onChange={(e) => setFilterResolved(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="false">Unresolved</option>
          <option value="true">Resolved</option>
        </select>
      </div>

      {isLoading ? (
        <LoadingSpinner label="Loading items..." />
      ) : data?.items?.length === 0 ? (
        <EmptyState title="No items found" description="Try adjusting your filters or upload more documents." />
      ) : (
        <div className="space-y-3">
          {data?.items.map((item) => (
            <ItemCard item={item} key={item.id} />
          ))}
        </div>
      )}
    </div>
  );
}
