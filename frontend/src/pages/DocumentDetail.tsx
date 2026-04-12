import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Clock3, FileText, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiRequest, ApiError } from "@/lib/api";
import { deleteItem, getDocument, Item, updateItem } from "@/lib/services";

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

  async function loadDocument() {
    if (!id) {
      return;
    }
    try {
      setIsLoading(true);
      const payload = await getDocument(id);
      setDocument(payload.document);
      setItems(payload.items);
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
    try {
      const updated = await updateItem(item.id, { is_resolved: !item.is_resolved });
      setItems((prev) => prev.map((entry) => (entry.id === updated.id ? updated : entry)));
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to update item";
      toast.error(message);
    }
  }

  async function removeItem(itemId: string) {
    try {
      await deleteItem(itemId);
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      toast.success("Item deleted");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete item";
      toast.error(message);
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
            Source: {document.source.toUpperCase()} • Added {format(new Date(document.created_at), "PPP p")}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/documents">Back to documents</Link>
        </Button>
      </div>

      <Card className="border-border/50 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Extracted action items ({items.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No actionable items were extracted from this document.</p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-border/60 bg-secondary/20 p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={`font-semibold ${item.is_resolved ? "line-through text-muted-foreground" : ""}`}>{item.title}</p>
                    <Badge variant={urgencyVariant(item.final_urgency)} className="uppercase text-[10px] tracking-wide">
                      {item.final_urgency}
                    </Badge>
                    {item.is_resolved ? <Badge variant="outline">Resolved</Badge> : null}
                  </div>
                  <p className="text-sm text-muted-foreground">{item.item_type.toUpperCase()} • {item.entity_name || "Unknown entity"}</p>
                  <div className="text-xs text-muted-foreground flex items-center gap-3 flex-wrap">
                    <span className="inline-flex items-center gap-1"><Clock3 className="w-3 h-3" />{item.due_date ? format(new Date(item.due_date), "PPP") : "No due date"}</span>
                    <span>{item.amount != null ? `${item.currency} ${item.amount}` : "No amount"}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => toggleResolve(item)}>
                    <CheckCircle2 className="w-4 h-4" />
                    {item.is_resolved ? "Undo" : "Resolve"}
                  </Button>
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

      <Card className="border-border/50 shadow-sm">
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
