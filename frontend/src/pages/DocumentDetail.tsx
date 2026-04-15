import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock3, FileText, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";
import { formatCurrencyPKR, formatDatePK, formatDateTimePK } from "@/lib/format";
import {
  bulkConfirmItems,
  bulkRejectItems,
  bulkUpdateItemsDueDate,
  confirmItem,
  deleteItem,
  getDocument,
  Item,
  markItemDone,
  restoreItem,
  updateItem,
} from "@/lib/services";

function urgencyVariant(urgency: string) {
  if (urgency === "overdue") {
    return "destructive" as const;
  }
  if (urgency === "high") {
    return "secondary" as const;
  }
  return "outline" as const;
}

export function DocumentDetail() {
  const { id } = useParams();
  const [isLoading, setIsLoading] = useState(true);
  const [document, setDocument] = useState<Awaited<ReturnType<typeof getDocument>>["document"] | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [selectedReviewItemIds, setSelectedReviewItemIds] = useState<string[]>([]);
  const [bulkDueDate, setBulkDueDate] = useState("");
  const [bulkUpdating, setBulkUpdating] = useState(false);

  async function loadDocument() {
    if (!id) {
      return;
    }
    try {
      setIsLoading(true);
      const payload = await getDocument(id);
      setDocument(payload.document);
      setItems(payload.items);
      setSelectedReviewItemIds([]);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load document";
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadDocument();
  }, [id]);

  async function toggleResolve(item: Item) {
    if (!item.is_resolved && item.requires_confirmation) {
      toast.error("Confirm this item first. It is currently unverified.");
      return;
    }

    try {
      window.dispatchEvent(new CustomEvent("lifesync:outstanding-updated", { detail: { delta: item.is_resolved ? 1 : -1 } }));
      const updated = item.is_resolved ? await updateItem(item.id, { is_resolved: false }) : await markItemDone(item.id);
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    } catch (error) {
      window.dispatchEvent(new CustomEvent("lifesync:outstanding-updated", { detail: { delta: item.is_resolved ? -1 : 1 } }));
      const message = error instanceof ApiError ? error.message : "Failed to update item";
      toast.error(message);
    }
  }

  async function confirmReview(item: Item) {
    try {
      const updated = await confirmItem(item.id);
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
      toast.success("Item confirmed.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to confirm item";
      toast.error(message);
    }
  }

  async function removeItem(itemId: string) {
    const deletedItem = items.find((item) => item.id === itemId) || null;
    try {
      await deleteItem(itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      toast.success("Item deleted", {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            void (async () => {
              try {
                const restored = await restoreItem(itemId);
                setItems((prev) => {
                  if (prev.some((entry) => entry.id === restored.id)) {
                    return prev;
                  }
                  const fallback = deletedItem && deletedItem.id === restored.id ? deletedItem : restored;
                  return [...prev, fallback].sort((a, b) => a.created_at.localeCompare(b.created_at));
                });
                toast.success("Item restored");
              } catch (error) {
                const message = error instanceof ApiError ? error.message : "Failed to restore item";
                toast.error(message);
              }
            })();
          },
        },
      });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete item";
      toast.error(message);
    }
  }

  const reviewItems = items.filter((item) => item.requires_confirmation);

  function toggleReviewItemSelection(itemId: string) {
    setSelectedReviewItemIds((prev) => {
      if (prev.includes(itemId)) {
        return prev.filter((entry) => entry !== itemId);
      }
      return [...prev, itemId];
    });
  }

  function selectAllReviewItems() {
    setSelectedReviewItemIds(reviewItems.map((item) => item.id));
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
            ? {
                ...item,
                requires_confirmation: false,
                confirmed_at: new Date().toISOString(),
              }
            : item
        )
      );
      setSelectedReviewItemIds([]);
      toast.success("Selected items confirmed.");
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
      toast.success("Selected items rejected.");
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
            ? {
                ...item,
                due_date: bulkDueDate || null,
              }
            : item
        )
      );
      toast.success("Due date updated for selected items.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to update selected due dates";
      toast.error(message);
    } finally {
      setBulkUpdating(false);
    }
  }

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading document...</div>;
  }

  if (!document) {
    return <div className="text-sm text-muted-foreground">Document not found.</div>;
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{document.title}</h1>
          <p className="text-muted-foreground mt-1">
            Source: {document.source.toUpperCase()} • Type: {(document.document_type || "general").replace(/_/g, " ").toUpperCase()} • Added {formatDateTimePK(document.created_at)}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/documents">Back to documents</Link>
        </Button>
      </div>

      <Card className="border-border/50 shadow-sm border-border/60">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-lg">Extracted action items ({items.length})</CardTitle>
            {reviewItems.length > 0 ? (
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={selectAllReviewItems}>
                  Select all review items
                </Button>
                {selectedReviewItemIds.length > 0 ? (
                  <Button variant="ghost" size="sm" onClick={() => setSelectedReviewItemIds([])}>
                    Clear
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {document.ocr_quality === "low" ? (
            <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-700">
              OCR quality is low for this document. All extracted items are kept in pending review until confirmed.
            </div>
          ) : null}
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No actionable items were extracted from this document.</p>
          ) : (
            [...items].sort((a, b) => (a.confidence || 0) - (b.confidence || 0)).map((item) => (
              <div
                key={item.id}
                className={`rounded-xl border border-border/60 bg-secondary/20 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 ${item.is_resolved ? "opacity-60" : ""} ${(item.confidence || 0) < 0.60 ? "border-l-2 border-l-amber-500/50" : ""}`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.requires_confirmation ? (
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={selectedReviewItemIds.includes(item.id)}
                        onChange={() => toggleReviewItemSelection(item.id)}
                      />
                    ) : null}
                    <p className={`font-semibold ${item.is_resolved ? "line-through text-muted-foreground" : ""}`}>{item.title}</p>
                    <Badge variant={urgencyVariant(item.final_urgency)} className="uppercase text-[10px] tracking-wide">
                      {item.final_urgency}
                    </Badge>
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
                    {item.is_resolved ? <Badge variant="outline">Resolved</Badge> : null}
                  </div>
                  <div className="text-sm text-muted-foreground flex items-center gap-2">
                    <span>{item.item_type.toUpperCase()} • {item.entity_name || "Unknown entity"}</span>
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
                  {item.source_text ? <p className="text-xs text-muted-foreground">Source: {item.source_text}</p> : null}
                  <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap">
                    <span className="inline-flex items-center gap-1"><Clock3 className="w-3 h-3" />{item.due_date ? formatDatePK(item.due_date) : "No due date"}</span>
                    <span>{item.amount != null ? formatCurrencyPKR(Number(item.amount)) : "No amount"}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => toggleResolve(item)}>
                    <CheckCircle2 className="w-4 h-4" />
                    {item.is_resolved ? "Undo" : "Resolve"}
                  </Button>
                  {item.requires_confirmation ? (
                    <Button variant="secondary" size="sm" onClick={() => confirmReview(item)}>
                      Confirm
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="sm" onClick={() => removeItem(item.id)}>
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {selectedReviewItemIds.length > 0 ? (
        <Card className="sticky bottom-3 z-20 border-primary/30 bg-background/95 backdrop-blur border-border/60 shadow-sm">
          <CardContent className="pt-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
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
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-border/50 shadow-sm border-border/60">
        <CardHeader>
          <CardTitle className="text-lg inline-flex items-center gap-2"><FileText className="w-4 h-4" />Raw extracted text</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-muted-foreground whitespace-pre-wrap max-h-80 overflow-y-auto rounded-lg border p-3 bg-background">
            {document.raw_text || "No text available"}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
