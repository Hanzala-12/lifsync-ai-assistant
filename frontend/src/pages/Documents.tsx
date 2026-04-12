import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { FileText, Search, Filter, MoreHorizontal, Download, Trash2, Eye } from "lucide-react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api";
import { deleteDocument, DocumentItem, listDocuments } from "@/lib/services";

export function Documents() {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [view, setView] = useState("all");
  const [isDeleting, setIsDeleting] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadDocuments() {
      try {
        setIsLoading(true);
        const payload = await listDocuments(page, 20);
        if (!cancelled) {
          setDocuments(payload.items);
        }
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof ApiError ? error.message : "Failed to load documents";
          toast.error(message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadDocuments();
    return () => {
      cancelled = true;
    };
  }, [page]);

  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      if (view === "processed" && !doc.ai_processed) {
        return false;
      }
      if (view === "pending" && doc.ai_processed) {
        return false;
      }

      const query = searchQuery.trim().toLowerCase();
      if (!query) {
        return true;
      }
      return (
        doc.title.toLowerCase().includes(query) ||
        doc.source.toLowerCase().includes(query) ||
        (doc.original_filename || "").toLowerCase().includes(query)
      );
    });
  }, [documents, searchQuery, view]);

  function downloadText(doc: DocumentItem) {
    const blob = new Blob([doc.raw_text || ""], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${doc.title.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function removeDocument(id: string) {
    const confirmed = window.confirm("Delete this document and its extracted items?");
    if (!confirmed) {
      return;
    }
    try {
      setIsDeleting(id);
      await deleteDocument(id);
      setDocuments((prev) => prev.filter((doc) => doc.id !== id));
      toast.success("Document deleted");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete document";
      toast.error(message);
    } finally {
      setIsDeleting(null);
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Documents</h1>
          <p className="text-muted-foreground mt-1">Manage and organize all your uploaded files.</p>
        </div>
        <Button asChild>
          <Link to="/upload">Upload Document</Link>
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row justify-between gap-4 items-center bg-secondary/30 p-2 rounded-xl border border-border/50">
        <Tabs defaultValue="all" className="w-full sm:w-auto" onValueChange={setView}>
          <TabsList className="grid w-full grid-cols-3 sm:w-[300px]">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="processed">Processed</TabsTrigger>
            <TabsTrigger value="pending">Pending</TabsTrigger>
          </TabsList>
        </Tabs>
        
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search documents..."
              className="pl-9 bg-background"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <Button variant="outline" size="icon" className="shrink-0 bg-background" type="button">
            <Filter className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <Card className="border-border/50 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-secondary/50 border-b">
              <tr>
                <th className="px-6 py-4 font-medium">Document Name</th>
                <th className="px-6 py-4 font-medium">Category</th>
                <th className="px-6 py-4 font-medium">Date Added</th>
                <th className="px-6 py-4 font-medium">Size</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {isLoading ? (
                <tr>
                  <td className="px-6 py-8 text-sm text-muted-foreground" colSpan={6}>
                    Loading documents...
                  </td>
                </tr>
              ) : filteredDocuments.length === 0 ? (
                <tr>
                  <td className="px-6 py-8 text-sm text-muted-foreground" colSpan={6}>
                    No documents found for this filter.
                  </td>
                </tr>
              ) : (
                filteredDocuments.map((doc) => (
                <tr key={doc.id} className="hover:bg-secondary/20 transition-colors group">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                        <FileText className="w-4 h-4" />
                      </div>
                      <span className="font-medium">{doc.title}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <Badge variant="outline" className="font-normal bg-background uppercase">{doc.source}</Badge>
                  </td>
                  <td className="px-6 py-4 text-muted-foreground">{format(new Date(doc.created_at), "yyyy-MM-dd")}</td>
                  <td className="px-6 py-4 text-muted-foreground">{(doc.raw_text?.length || 0).toLocaleString()} chars</td>
                  <td className="px-6 py-4">
                    {doc.ai_processed ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-500 text-xs font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Processed
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-amber-500 text-xs font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        Pending
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity">
                          <MoreHorizontal className="w-4 h-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-[160px]">
                        <DropdownMenuItem onClick={() => navigate(`/documents/${doc.id}`)}>
                          <Eye className="w-4 h-4 mr-2" /> View Details
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => downloadText(doc)}>
                          <Download className="w-4 h-4 mr-2" /> Download
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => removeDocument(doc.id)}
                          disabled={isDeleting === doc.id}
                        >
                          <Trash2 className="w-4 h-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))) }
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => setPage((prev) => Math.max(1, prev - 1))} disabled={page === 1 || isLoading}>
          Previous
        </Button>
        <p className="text-sm text-muted-foreground">Page {page}</p>
        <Button variant="outline" onClick={() => setPage((prev) => prev + 1)} disabled={isLoading || documents.length < 20}>
          Next
        </Button>
      </div>
    </div>
  );
}
