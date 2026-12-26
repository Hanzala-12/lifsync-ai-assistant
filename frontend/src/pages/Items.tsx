import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useIsMobile } from "../hooks/useIsMobile";
import { AlertTriangle, Clock3, MoreHorizontal, Search, Trash2, Package } from "lucide-react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MobileCard } from "@/components/ui/mobile-card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";
import { formatPKR, formatDatePK } from "@/lib/format";
import {
  bulkConfirmItems,
  bulkRejectItems,
  bulkUpdateItemsDueDate,
  confirmItem,
  deleteItem,
  Item,
  listItems,
  markItemDone,
  updateItem,
} from "@/lib/services";

export function Items() {
  const isMobile = useIsMobile();
  const [isLoading, setIsLoading] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState("");
  const [resolvedFilter, setResolvedFilter] = useState<"" | "true" | "false">("false");
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [selectedReviewItemIds, setSelectedReviewItemIds] = useState<string[]>([]);
  const [bulkDueDate, setBulkDueDate] = useState("");
  const [bulkUpdating, setBulkUpdating] = useState(false);

  const toggleResolvedMutation = useMutation<
    Item,
    unknown,
    { item: Item; nextResolved: boolean },
    { previousItems: Item[]; nextResolved: boolean }
  >({
    mutationFn: async ({ item, nextResolved }) => {
      return nextResolved ? markItemDone(item.id) : updateItem(item.id, { is_resolved: false });
    },
    onMutate: ({ item, nextResolved }) => {
      setUpdatingId(item.id);
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                is_resolved: nextResolved,
              }
            : entry
        )
      );
      window.dispatchEvent(new CustomEvent("lifesync:outstanding-updated", { detail: { delta: nextResolved ? -1 : 1 } }));
      return { previousItems: items, nextResolved };
    },
    onError: (error, _variables, context) => {
      if (context?.previousItems) {
        setItems(context.previousItems);
      }
      if (context) {
        window.dispatchEvent(new CustomEvent("lifesync:outstanding-updated", { detail: { delta: context.nextResolved ? 1 : -1 } }));
      }
      const message = error instanceof ApiError ? error.message : "Failed to update item";
      toast.error(message);
    },
    onSuccess: (updated) => {
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    },
    onSettled: () => {
      setUpdatingId(null);
    },
  });

  async function loadItems() {
    try {
      setIsLoading(true);
      const payload = await listItems({
        type: typeFilter || undefined,
        urgency: urgencyFilter || undefined,
        resolved: resolvedFilter === "" ? "" : resolvedFilter === "true",
        include_duplicates: includeDuplicates,
        limit: 100,
      });
      setItems(payload.items);
      setSelectedReviewItemIds((prev) => prev.filter((id) => payload.items.some((item) => item.id === id)));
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
    if (!item.is_resolved && item.requires_confirmation) {
      toast.error("Confirm this item first. It is currently unverified.");
      return;
    }

    const nextResolved = !item.is_resolved;
    toggleResolvedMutation.mutate({ item, nextResolved });
  }

  async function confirmReview(item: Item) {
    try {
      setUpdatingId(item.id);
      const updated = await confirmItem(item.id);
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
      toast.success("Item confirmed.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to confirm item";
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

  const reviewItems = filteredItems.filter((item) => item.requires_confirmation);

  function toggleReviewSelection(itemId: string) {
    setSelectedReviewItemIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((entry) => entry !== itemId);
      }
      return [...prev, itemId];
    });
  }

  async function handleBulkConfirm() {
    if (selectedReviewItemIds.length === 0) {
      return;
    }
    try {
      setBulkUpdating(true);
      await bulkConfirmItems(selectedReviewItemIds);
      setItems((prev) =>
        prev.map((item) =>
          selectedReviewItemIds.includes(item.id)
            ? { ...item, requires_confirmation: false, confirmed_at: new Date().toISOString() }
            : item
        )
      );
      setSelectedReviewItemIds([]);
      toast.success("Selected review items confirmed.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to confirm selected items";
      toast.error(message);
    } finally {
      setBulkUpdating(false);
    }
  }

  async function handleBulkReject() {
    if (selectedReviewItemIds.length === 0) {
      return;
    }
    try {
      setBulkUpdating(true);
      await bulkRejectItems(selectedReviewItemIds);
      setItems((prev) => prev.filter((item) => !selectedReviewItemIds.includes(item.id)));
      setSelectedReviewItemIds([]);
      toast.success("Selected review items rejected.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to reject selected items";
      toast.error(message);
    } finally {
      setBulkUpdating(false);
    }
  }

  async function handleBulkDueDate() {
    if (selectedReviewItemIds.length === 0) {
      return;
    }
    try {
      setBulkUpdating(true);
      await bulkUpdateItemsDueDate(selectedReviewItemIds, bulkDueDate || null);
      setItems((prev) =>
        prev.map((item) =>
          selectedReviewItemIds.includes(item.id)
            ? { ...item, due_date: bulkDueDate || null }
            : item
        )
      );
      toast.success("Bulk due date update applied.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to update due dates";
      toast.error(message);
    } finally {
      setBulkUpdating(false);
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
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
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
          Total Amount: <span className="text-foreground">{formatPKR(totalAmount)}</span>
        </div>
      </div>

      {reviewItems.length > 0 ? (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setSelectedReviewItemIds(reviewItems.map((item) => item.id))}>
            Select all review items
          </Button>
          {selectedReviewItemIds.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => setSelectedReviewItemIds([])}>
              Clear
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading items...</p>
        ) : filteredItems.length === 0 ? (
          <p className="text-sm text-muted-foreground">No items found for current filters.</p>
        ) : (
          [...filteredItems].sort((a, b) => (a.confidence || 0) - (b.confidence || 0)).map((item) => (
          <Card key={item.id} className={`border-border/50 shadow-sm hover:shadow-md transition-all group ${item.is_resolved ? "opacity-60" : ""} ${(item.confidence || 0) < 0.60 ? "border-l-2 border-l-amber-500/50" : ""}`}>
            <CardContent className="p-5">
              <div className="flex justify-between items-start mb-4">
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                  <Clock3 className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-2">
                  {item.requires_confirmation ? (
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={selectedReviewItemIds.includes(item.id)}
                      onChange={() => toggleReviewSelection(item.id)}
                    />
                  ) : null}
                  {item.is_grounded === false ? (
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Badge variant="destructive" className="gap-1">
                            <AlertTriangle className="w-3 h-3" /> Unverified
                          </Badge>
                        </TooltipTrigger>
                        <TooltipContent>
                          {item.grounding_reason || "This extraction could not be fully grounded to source text and requires confirmation."}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  ) : null}
                  {item.requires_confirmation ? <Badge variant="outline">Pending review</Badge> : null}
                  {urgencyBadge(item)}
                  <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2 -mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <h3 className={`font-semibold text-lg leading-tight mb-1 ${item.is_resolved ? "line-through text-muted-foreground" : ""}`}>{item.title}</h3>
                <div className="flex flex-wrap items-center gap-2 mb-4">
                <Badge variant="secondary" className="font-normal text-xs uppercase">{item.item_type}</Badge>
                <span className="text-xs text-muted-foreground">{item.entity_name || "Unknown entity"}</span>
                <span
                  title={`AI confidence: ${Math.round((item.confidence || 0) * 100)}%`}
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${
                    (item.confidence || 0) >= 0.85
                      ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                      : (item.confidence || 0) >= 0.60
                        ? "bg-amber-500/10 text-amber-500 border-amber-500/20"
                        : "bg-red-500/10 text-red-500 border-red-500/20"
                  }`}
                >
                  {(item.confidence || 0) >= 0.85 ? "High confidence" : (item.confidence || 0) >= 0.60 ? "Review" : "Low confidence"}
                </span>
              </div>
              <div className="space-y-2 pt-4 border-t border-border/50">
                <div className="text-sm text-muted-foreground">
                  Due: {item.due_date ? formatDatePK(item.due_date) : "No due date"}
                </div>
                <div className="text-sm font-medium">
                  {item.amount != null ? formatPKR(Number(item.amount)) : "No amount"}
                </div>
                {item.source_text ? (
                  <div className="text-xs text-muted-foreground line-clamp-2">Source: {item.source_text}</div>
                ) : null}
                <div className="flex items-center gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={item.is_resolved}
                      onChange={() => toggleResolved(item)}
                      disabled={updatingId === item.id}
                      className="h-4 w-4"
                    />
                    {item.is_resolved ? "Done" : "Mark done"}
                  </label>
                  {item.requires_confirmation ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => confirmReview(item)}
                      disabled={updatingId === item.id}
                    >
                      Confirm
                    </Button>
                  ) : null}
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

      {selectedReviewItemIds.length > 0 ? (
        <Card className="sticky bottom-3 z-20 border-primary/30 bg-background/95 backdrop-blur border-border/60 shadow-sm">
          <CardContent className="p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">{selectedReviewItemIds.length} review item(s) selected</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={bulkDueDate}
                onChange={(event) => setBulkDueDate(event.target.value)}
              />
              <Button variant="outline" size="sm" onClick={handleBulkDueDate} disabled={bulkUpdating}>
                Bulk edit due date
              </Button>
              <Button variant="secondary" size="sm" onClick={handleBulkConfirm} disabled={bulkUpdating}>
                Bulk confirm
              </Button>
              <Button variant="destructive" size="sm" onClick={handleBulkReject} disabled={bulkUpdating}>
                Bulk reject
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

