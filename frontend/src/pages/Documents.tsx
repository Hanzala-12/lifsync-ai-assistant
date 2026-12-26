import { saveFile } from "@/lib/saveFile";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FileText, Search, Filter, MoreHorizontal, Download, Trash2, Eye, Shield } from "lucide-react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/src/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { MobileCard } from "@/components/ui/mobile-card";
import { Badge } from "@/components/ui/badge";
import { formatDatePK, formatNumberPK } from "@/lib/format";
import { useIsMobile } from "../hooks/useIsMobile";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api";
import {
  deleteDocument,
  DocumentItem,
  listDocuments,
  restoreDocument,
  getVaultStatus,
  setupVault,
  unlockVault,
  toggleDocumentVault,
} from "@/lib/services";

export function Documents() {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [view, setView] = useState("all");
  const [isDeleting, setIsDeleting] = useState<string | null>(null);

  // Vault states
  const [vaultToken, setVaultToken] = useState<string | undefined>();
  const [hasVault, setHasVault] = useState<boolean>(false);
  const [vaultPin, setVaultPin] = useState("");
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [vaultPinAcknowledged, setVaultPinAcknowledged] = useState(false);

  useEffect(() => {
    if (view === "vault") {
      getVaultStatus().then(res => setHasVault(res.has_vault)).catch(console.error);
    }
  }, [view]);

  useEffect(() => {
    let cancelled = false;

    async function loadDocuments() {
      if (view === "vault" && !vaultToken) return;

      try {
        setIsLoading(true);
        const isVault = view === "vault";
        const payload = await listDocuments(page, 20, isVault, isVault ? vaultToken : undefined);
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
  }, [page, view, vaultToken]);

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
    saveFile(blob, `${doc.title.replace(/[^a-zA-Z0-9_-]/g, "_")}.txt`).catch(() => toast.error("Could not save the file."));
  }

  async function removeDocument(id: string) {
    const confirmed = window.confirm("Delete this document and its extracted items?");
    if (!confirmed) {
      return;
    }
    const deletedDocument = documents.find((doc) => doc.id === id) || null;

    try {
      setIsDeleting(id);
      await deleteDocument(id);
      setDocuments((prev) => prev.filter((doc) => doc.id !== id));
      toast.success("Document deleted", {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            void (async () => {
              try {
                await restoreDocument(id);
                if (deletedDocument) {
                  setDocuments((prev) => {
                    const withoutDuplicate = prev.filter((entry) => entry.id !== deletedDocument.id);
                    return [deletedDocument, ...withoutDuplicate].sort((a, b) => b.created_at.localeCompare(a.created_at));
                  });
                } else {
                  const isVault = view === "vault";
                  const payload = await listDocuments(page, 20, isVault, isVault ? vaultToken : undefined);
                  setDocuments(payload.items);
                }
                toast.success("Document restored");
              } catch (error) {
                const message = error instanceof ApiError ? error.message : "Failed to restore document";
                toast.error(message);
              }
            })();
          },
        },
      });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete document";
      toast.error(message);
    } finally {
      setIsDeleting(null);
    }
  }

  async function handleUnlockVault(e: React.FormEvent) {
    e.preventDefault();
    if (!vaultPin) return;
    try {
      setIsUnlocking(true);
      if (hasVault) {
        const { vault_token } = await unlockVault(vaultPin);
        setVaultToken(vault_token);
        toast.success("Vault unlocked");
      } else {
        await setupVault(vaultPin);
        setHasVault(true);
        const { vault_token } = await unlockVault(vaultPin);
        setVaultToken(vault_token);
        toast.success("Vault configured and unlocked");
      }
      setVaultPin("");
    } catch (e: any) {
      toast.error(e.message || "Vault error");
    } finally {
      setIsUnlocking(false);
    }
  }

  async function handleToggleVault(doc: DocumentItem) {
    if (!vaultToken) {
        toast.info("Unlock or create your vault first, then move the file.");
        setView("vault");
        return;
    }
    try {
        const isVaulted = (doc as any).is_vaulted || false;
        await toggleDocumentVault(doc.id, !isVaulted, vaultToken);
        toast.success(isVaulted ? "Removed from Vault" : "Moved to Vault");
        setDocuments(prev => prev.filter(d => d.id !== doc.id)); // Optimistic remove from current view
    } catch (e: any) {
        toast.error(e.message || "Failed to toggle vault status");
    }
  }

  if (view === "vault" && !vaultToken) {
    return (
      <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 max-w-sm mx-auto mt-20">
        <Card className="p-6 text-center space-y-4 shadow-md border-border/50 border-border/60 shadow-sm">
          {!hasVault ? <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center text-primary mx-auto mb-2 text-center">
            <Shield className="w-6 h-6" />
          </div> : <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center text-primary mx-auto mb-2 text-center">
            <Eye className="w-6 h-6" />
          </div>}

          <h2 className="text-xl font-semibold">Document Vault</h2>
          <p className="text-sm text-muted-foreground mb-4">
            {hasVault ? "Enter your 6-digit PIN to unlock your vault." : "Secure your sensitive documents with a 6-digit PIN."}
          </p>

          {!hasVault && (
            <div className="border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-950/20 p-4 rounded-r-md text-left mb-4">
              <div className="flex items-start gap-3">
                <Shield className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                <div className="space-y-2">
                  <h4 className="font-medium text-amber-800 dark:text-amber-500">Important — read before creating your PIN</h4>
                  <p className="text-sm text-amber-700/90 dark:text-amber-400/90">
                    Your vault PIN protects your documents. Vaulted text is encrypted on the server and hidden until you unlock it; titles are not encrypted. There is no PIN reset yet, so store your PIN somewhere safe.
                    <br/><span className="mt-1 block text-xs opacity-80">(Not zero-knowledge: whoever runs the server can decrypt vaulted text.)</span>
                  </p>
                  <label className="flex items-start gap-2 mt-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vaultPinAcknowledged}
                      onChange={(e) => setVaultPinAcknowledged(e.target.checked)}
                      className="mt-0.5 rounded border-amber-300 text-amber-600 focus:ring-amber-500 shrink-0"
                    />
                    <span className="text-sm font-medium text-amber-800 dark:text-amber-500">
                      I understand that forgetting my PIN means permanent loss of vaulted documents.
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleUnlockVault} className="space-y-4">
            <Input
              type="password"
              placeholder="Enter PIN"
              value={vaultPin}
              onChange={(e) => setVaultPin(e.target.value)}
              className="text-center tracking-[0.5em] font-mono"
              maxLength={6}
            />
            {hasVault && (
              <p className="text-xs text-muted-foreground mt-1 text-left">
                Forgotten your PIN? Vaulted documents cannot be recovered without it.
              </p>
            )}
            <Button type="submit" className="w-full" disabled={isUnlocking || vaultPin.length !== 6 || (!hasVault && !vaultPinAcknowledged)}>
              {isUnlocking ? "Verifying..." : (hasVault ? "Unlock Vault" : "Create Vault PIN")}
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => setView("all")}>
              Cancel
            </Button>
          </form>
        </Card>
      </div>
    );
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
        <Tabs value={view} className="w-full sm:w-auto" onValueChange={setView}>
          <TabsList className="grid w-full grid-cols-4 sm:w-[400px]">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="processed">Processed</TabsTrigger>
            <TabsTrigger value="pending">Pending</TabsTrigger>
            <TabsTrigger value="vault">Vault</TabsTrigger>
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

      {isMobile ? (
        <div className="space-y-4">
          {isLoading ? (
            <div className="px-4 py-6 text-sm text-center text-muted-foreground">Loading documents...</div>
          ) : filteredDocuments.length === 0 ? (
            <Card className="p-6 border-border/50 shadow-sm border-border/60">
              {documents.length === 0 ? (
                <EmptyState
                  icon={<FileText />}
                  title="No documents yet"
                  description="Upload a bill, prescription, or any document and LifeSync will extract the key information automatically."
                  primaryCta={{ label: "Upload your first document", onClick: () => navigate("/upload") }}
                />
              ) : (
                <EmptyState
                  icon={<Search />}
                  title="No matches for current filters"
                  description="Try resetting search and status filters to see all documents again."
                  primaryCta={{ label: "Clear filters", onClick: () => { setSearchQuery(""); setView("all"); } }}
                />
              )}
            </Card>
          ) : (
            filteredDocuments.map((doc) => (
              <MobileCard key={doc.id} onClick={view === "vault" ? undefined : () => navigate(`/documents/${doc.id}`)}>
                <div className="flex items-start justify-between gap-3 mb-1">
                  <p className="font-bold truncate">{doc.title}</p>
                  {doc.ai_processed ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-500 text-xs font-medium shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Processed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-amber-500 text-xs font-medium shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                      Pending
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                  <span>{doc.document_type || "Document"}</span>
                  <span>{formatDatePK(doc.created_at)}</span>
                </div>
                {doc.source && (
                  <Badge variant="outline" className="font-normal bg-background uppercase text-[10px] h-4 px-1">{doc.source}</Badge>
                )}
                <div className="mt-3 flex flex-wrap gap-2" onClick={(event) => event.stopPropagation()}>
                  <Button variant="outline" size="sm" onClick={() => handleToggleVault(doc)}>
                    {doc.is_vaulted ? "Remove from Vault" : "Move to Vault"}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => downloadText(doc)}>Download</Button>
                  <Button variant="ghost" size="sm" className="text-destructive" disabled={isDeleting === doc.id} onClick={() => removeDocument(doc.id)}>
                    Delete
                  </Button>
                </div>
              </MobileCard>
            ))
          )}
        </div>
      ) : (
        <Card className="border-border/50 shadow-sm overflow-hidden border-border/60">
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
                    <td className="px-6 py-10" colSpan={6}>
                      {documents.length === 0 ? (
                        <EmptyState
                          icon={<FileText />}
                          title="No documents yet"
                          description="Upload a bill, prescription, or any document and LifeSync will extract the key information automatically."
                          primaryCta={{ label: "Upload your first document", onClick: () => navigate("/upload") }}
                        />
                      ) : (
                        <EmptyState
                          icon={<Search />}
                          title="No matches for current filters"
                          description="Try resetting search and status filters to see all documents again."
                          primaryCta={{ label: "Clear filters", onClick: () => { setSearchQuery(""); setView("all"); } }}
                        />
                      )}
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
                    <td className="px-6 py-4 text-muted-foreground">{formatDatePK(doc.created_at)}</td>
                    <td className="px-6 py-4 text-muted-foreground">{formatNumberPK(doc.raw_text?.length || 0)} chars</td>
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
                        <DropdownMenuContent align="end" className="w-[180px]">
                          {view !== "vault" && (
                            <DropdownMenuItem onClick={() => navigate(`/documents/${doc.id}`)}>
                              <Eye className="w-4 h-4 mr-2" /> View Details
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => downloadText(doc)}>
                            <Download className="w-4 h-4 mr-2" /> Download
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleToggleVault(doc)}>
                            <Eye className="w-4 h-4 mr-2" /> 
                            {(doc as any).is_vaulted ? "Remove from Vault" : "Move to Vault"}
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
      )}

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




