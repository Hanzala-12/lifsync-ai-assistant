import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock3, MoreHorizontal, Search, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ApiError } from "@/lib/api";
import { deleteItem, Item, listItems, updateItem } from "@/lib/services";

export function Items() {
  const [isLoading, setIsLoading] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("");
  const [resolvedFilter, setResolvedFilter] = useState<"" | "true" | "false">("false");
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function loadItems() {
    try {
      setIsLoading(true);
      const payload = await listItems({
        type: typeFilter || undefined,
        urgency: urgencyFilter || undefined,
        resolved: resolvedFilter === "" ? "" : resolvedFilter === "true",
        include_duplicates: includeDuplicates,
      });
      setItems(payload.items);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load items";
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadItems();
  }, [typeFilter, urgencyFilter, resolvedFilter, includeDuplicates]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return items;
    }
    return items.filter((item) => {
      return (
        item.title.toLowerCase().includes(query) ||
        item.item_type.toLowerCase().includes(query) ||
        (item.entity_name || "").toLowerCase().includes(query)
      );
    });
  }, [items, searchQuery]);

  const totalAmount = filteredItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  async function toggleResolved(item: Item) {
    try {
      setUpdatingId(item.id);
      const updated = await updateItem(item.id, { is_resolved: !item.is_resolved });
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to update item";
      toast.error(message);
    } finally {
      setUpdatingId(null);
    }
  }

  async function remove(itemId: string) {
    const confirmed = window.confirm("Delete this item?");
    if (!confirmed) {
      return;
    }

    try {
      setUpdatingId(itemId);
      await deleteItem(itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      toast.success("Item deleted");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete item";
      toast.error(message);
    } finally {
      setUpdatingId(null);
    }
  }

  function urgencyBadge(item: Item) {
    if (item.final_urgency === "overdue") {
      return <Badge variant="destructive">Overdue</Badge>;
    }
    if (item.final_urgency === "high") {
      return <Badge variant="secondary">High</Badge>;
    }
    if (item.final_urgency === "medium") {
      return <Badge variant="outline">Medium</Badge>;
    }
    return <Badge variant="outline">Low</Badge>;
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Action Items</h1>
          <p className="text-muted-foreground mt-1">All extracted deadlines, bills, appointments, and tasks.</p>
        </div>
        <Button variant="outline" onClick={loadItems}>
          Refresh
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row justify-between gap-4 items-center bg-secondary/30 p-2 rounded-xl border border-border/50">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search title, type, or entity..."
              className="pl-9 bg-background"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <select className="h-9 rounded-md border bg-background px-2 text-sm" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
            <option value="">All types</option>
            <option value="bill">Bill</option>
            <option value="deadline">Deadline</option>
            <option value="appointment">Appointment</option>
            <option value="renewal">Renewal</option>
            <option value="subscription">Subscription</option>
            <option value="other">Other</option>
          </select>
          <select className="h-9 rounded-md border bg-background px-2 text-sm" value={urgencyFilter} onChange={(event) => setUrgencyFilter(event.target.value)}>
            <option value="">Any urgency</option>
            <option value="overdue">Overdue</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select className="h-9 rounded-md border bg-background px-2 text-sm" value={resolvedFilter} onChange={(event) => setResolvedFilter(event.target.value as "" | "true" | "false")}>
            <option value="">All statuses</option>
            <option value="false">Unresolved</option>
            <option value="true">Resolved</option>
          </select>
          <label className="text-xs inline-flex items-center gap-2 whitespace-nowrap text-muted-foreground">
            <input type="checkbox" checked={includeDuplicates} onChange={(event) => setIncludeDuplicates(event.target.checked)} />
            Include duplicates
          </label>
        </div>
        <div className="text-sm font-medium text-muted-foreground px-2">
          Total Amount: <span className="text-foreground">PKR {totalAmount.toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading items...</p>
        ) : filteredItems.length === 0 ? (
          <p className="text-sm text-muted-foreground">No items found for current filters.</p>
        ) : (
          filteredItems.map((item) => (
          <Card key={item.id} className="border-border/50 shadow-sm hover:shadow-md transition-shadow group">
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-4">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                  <Clock3 className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-2">
                  {urgencyBadge(item)}
                  <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2 -mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <h3 className={`font-semibold text-lg leading-tight mb-1 ${item.is_resolved ? "line-through text-muted-foreground" : ""}`}>{item.title}</h3>
              <div className="flex items-center gap-2 mb-4">
                <Badge variant="secondary" className="font-normal text-xs uppercase">{item.item_type}</Badge>
                <span className="text-xs text-muted-foreground">{item.entity_name || "Unknown entity"}</span>
              </div>
              <div className="space-y-2 pt-4 border-t border-border/50">
                <div className="text-sm text-muted-foreground">
                  Due: {item.due_date ? format(new Date(item.due_date), "PPP") : "No due date"}
                </div>
                <div className="text-sm font-medium">
                  {item.amount != null ? `${item.currency} ${Number(item.amount).toLocaleString()}` : "No amount"}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => toggleResolved(item)}
                    disabled={updatingId === item.id}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {item.is_resolved ? "Undo" : "Resolve"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => remove(item.id)}
                    disabled={updatingId === item.id}
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))) }
      </div>
    </div>
  );
}
