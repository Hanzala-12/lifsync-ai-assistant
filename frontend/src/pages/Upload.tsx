import { useState, useCallback, useEffect, useRef, type ChangeEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UploadCloud, File, X, CheckCircle2, MessageSquareText, Type, Shield, ShieldCheck } from "lucide-react";
import { useDropzone } from "react-dropzone";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";

import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import {
  type ExtractionProgressEvent,
  streamTextDocument,
  streamUploadDocument,
  streamWhatsAppUpload,
  unlockVault,
  getVaultStatus,
  getDocumentStatus,
  setupVault,
} from "@/lib/services";

type UploadMode = "file" | "text" | "whatsapp";

const STAGE_ORDER = ["upload", "ocr", "classify", "ai_analysis", "review"] as const;
type UploadStage = (typeof STAGE_ORDER)[number];

const STAGE_LABELS: Record<UploadStage, string> = {
  upload: "Upload",
  ocr: "OCR",
  classify: "Classify",
  ai_analysis: "AI Analysis",
  review: "Review",
};

const STAGE_PROGRESS: Record<UploadStage, number> = {
  upload: 15,
  ocr: 35,
  classify: 55,
  ai_analysis: 80,
  review: 95,
};

export function Upload() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<UploadMode>("file");
  const [files, setFiles] = useState<File[]>([]);
  const [rawText, setRawText] = useState("");
  const [whatsAppFile, setWhatsAppFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageMessage, setStageMessage] = useState("");
  const [activeStage, setActiveStage] = useState<UploadStage | null>(null);
  const [completedStages, setCompletedStages] = useState<UploadStage[]>([]);
  const [reviewSummary, setReviewSummary] = useState("");
  const [duplicateDocumentId, setDuplicateDocumentId] = useState<string | null>(null);

  const [retryCountdown, setRetryCountdown] = useState<number | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [capturedDocId, setCapturedDocId] = useState<string | null>(null);
  
  const capturedDocIdRef = useRef<string | null>(null);
  
  // Keep ref synced with state
  useEffect(() => {
    capturedDocIdRef.current = capturedDocId;
  }, [capturedDocId]);

  // Unified retry wrapper for all upload forms
  async function runWithRetryAndPolling<T>(
    workFn: () => Promise<T>
  ): Promise<T> {
    let attempts = 0;
    while (attempts < 4) {
      try {
        const result = await workFn();
        setRetryCountdown(null);
        setIsPolling(false);
        return result; // Success
      } catch (error: any) {
        attempts++;
        if (capturedDocIdRef.current) {
          // Stream interrupted, but we have the ID -> just poll to finish
          setIsPolling(true);
          setRetryCountdown(null);
          
          // Poll effectively forever or till success/fail, since we can't fully upload now
          while (true) {
            try {
              const res = await getDocumentStatus(capturedDocIdRef.current);
              if (res.status === "success" || res.status === "failed") {
                setIsPolling(false);
                return { document_id: capturedDocIdRef.current } as unknown as T;
              }
            } catch (e) {
               // ignore polling errors and just try again
            }
            await new Promise(r => setTimeout(r, 2000));
          }
        }

        // On real failure without a captured doc id:
        if (attempts >= 4) {
            throw error; // Propagate up if max retries hit
        }
        
        // Wait 3 seconds before next retry
        for (let i = 3; i > 0; i--) {
            setRetryCountdown(i);
            await new Promise(r => setTimeout(r, 1000));
        }
        setRetryCountdown(null);
        setStageMessage("Slow connection... retrying upload");
      }
    }
    throw new Error("Max retries exceeded");
  }

  const [uploadToVault, setUploadToVault] = useState(false);
  const [vaultPin, setVaultPin] = useState("");
  const [hasVault, setHasVault] = useState<boolean | null>(null);
  const [vaultPinAcknowledged, setVaultPinAcknowledged] = useState(false);

  useEffect(() => {
    getVaultStatus().then(r => setHasVault(r.has_vault)).catch(() => {});
  }, []);

  function getStructuredErrorPayload(error: unknown): {
    code?: string;
    message?: string;
    action?: string;
    action_url?: string;
    recoverable?: boolean;
    existing_document_id?: string;
  } | null {
    if (!(error instanceof ApiError) || !error.details || typeof error.details !== "object") {
      return null;
    }

    const raw = error.details as { detail?: unknown } & Record<string, unknown>;
    const detail = raw.detail;
    const source = typeof detail === "object" && detail !== null
      ? (detail as Record<string, unknown>)
      : raw;

    return {
      code: typeof source.code === "string" ? source.code : undefined,
      message: typeof source.message === "string" ? source.message : undefined,
      action: typeof source.action === "string" ? source.action : undefined,
      action_url: typeof source.action_url === "string" ? source.action_url : undefined,
      recoverable: typeof source.recoverable === "boolean" ? source.recoverable : undefined,
      existing_document_id: typeof source.existing_document_id === "string" ? source.existing_document_id : undefined,
    };
  }

  function showActionableError(error: unknown, fallbackMessage: string, retry?: () => void) {
    const structured = getStructuredErrorPayload(error);
    const message = structured?.message || (error instanceof ApiError ? error.message : fallbackMessage);

    if (structured?.action && structured?.action_url) {
      toast.error(message, {
        action: {
          label: structured.action,
          onClick: () => navigate(structured.action_url || "/upload"),
        },
      });
      return;
    }

    if (structured?.action && retry) {
      toast.error(message, {
        action: {
          label: structured.action,
          onClick: retry,
        },
      });
      return;
    }

    toast.error(message);
  }

  function getDuplicateDocumentId(error: unknown): string | null {
    const structured = getStructuredErrorPayload(error);
    if (structured?.existing_document_id) {
      return structured.existing_document_id;
    }

    if (!(error instanceof ApiError) || error.status !== 409 || !error.details || typeof error.details !== "object") {
      return null;
    }

    const payload = error.details as { detail?: { existing_document_id?: string }; existing_document_id?: string };
    if (payload.detail && typeof payload.detail === "object" && typeof payload.detail.existing_document_id === "string") {
      return payload.detail.existing_document_id;
    }

    if (typeof payload.existing_document_id === "string") {
      return payload.existing_document_id;
    }

    return null;
  }

  function resetPipelineTimeline() {
    setActiveStage(null);
    setCompletedStages([]);
    setReviewSummary("");
  }

  function applyProgressEvent(event: ExtractionProgressEvent, fileIndex: number, totalFiles: number) {
    if (event.document_id) {
      setCapturedDocId(event.document_id);
      capturedDocIdRef.current = event.document_id;
    }
    const stage = event.stage;
    if (!STAGE_ORDER.includes(stage)) {
      return;
    }

    const stageIndex = STAGE_ORDER.indexOf(stage);
    const doneStages = STAGE_ORDER.slice(0, stageIndex);

    setActiveStage(stage);
    setCompletedStages((prev) => Array.from(new Set([...prev, ...doneStages])));
    setStageMessage(event.message || STAGE_LABELS[stage]);

    const perFileProgress = STAGE_PROGRESS[stage] / Math.max(1, totalFiles);
    const baseProgress = (fileIndex / Math.max(1, totalFiles)) * 100;
    setProgress(Math.min(99, Math.round(baseProgress + perFileProgress)));

    if (stage === "review" && typeof event.requires_confirmation_count === "number") {
      setReviewSummary(`${event.requires_confirmation_count} item(s) placed in review state.`);
    }
  }

  const onDrop = useCallback((acceptedFiles: File[]) => {
    setFiles((prev) => [...prev, ...acceptedFiles]);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  const removeFile = (name: string) => {
    setFiles(files.filter(f => f.name !== name));
  };

  async function handleFileUpload() {
    if (files.length === 0) {
      toast.error("Select at least one file first.");
      return;
    }

    let currentVaultToken = undefined;
    if (uploadToVault) {
      if (!vaultPin) { toast.error("Please enter your Vault PIN."); return; }
      try {
        if (hasVault) {
          const res = await unlockVault(vaultPin);
          currentVaultToken = res.vault_token;
        } else {
          await setupVault(vaultPin);
          setHasVault(true);
          const res = await unlockVault(vaultPin);
          currentVaultToken = res.vault_token;
        }
      } catch(e) { showActionableError(e, "Vault unlock failed"); return; }
    }

    try {
      setDuplicateDocumentId(null);
      setUploading(true);
      setProgress(0);
      setCapturedDocId(null);
      capturedDocIdRef.current = null;
      resetPipelineTimeline();
      setStageMessage("Uploading files...");

      let lastDocumentId = "";
      for (const [index, file] of files.entries()) {
        if (files.length > 1) {
          resetPipelineTimeline();
          setStageMessage(`Processing file ${index + 1} of ${files.length}...`);
        }

          const result = await runWithRetryAndPolling(() =>
            streamUploadDocument(
              file,
              (event) => applyProgressEvent(event, index, files.length),
              currentVaultToken,
              uploadToVault
            )
          );
          
        lastDocumentId = result.document_id;
        setCompletedStages([...STAGE_ORDER]);
        setActiveStage("review");
        if (typeof result.requires_confirmation_count === "number") {
          setReviewSummary(`${result.requires_confirmation_count} item(s) placed in review state.`);
        }
        setProgress(Math.round(((index + 1) / files.length) * 100));
      }

      toast.success(`Processed ${files.length} file(s).`);
      setFiles([]);
      if (lastDocumentId) {
        navigate(`/documents/${lastDocumentId}`);
      }
    } catch (error) {
      const duplicateId = getDuplicateDocumentId(error);
      if (duplicateId) {
        setDuplicateDocumentId(duplicateId);
        toast.error("Already uploaded. Open the existing document instead.", {
          action: {
            label: "Open existing",
            onClick: () => navigate(`/documents/${duplicateId}`),
          },
        });
        return;
      }
      showActionableError(error, "Upload failed", () => {
        void handleFileUpload();
      });
    } finally {
      setUploading(false);
      setStageMessage("");
    }
  }

  async function handleTextUpload() {
    if (!rawText.trim()) {
      toast.error("Paste some text first.");
      return;
    }

    let currentVaultToken = undefined;
    if (uploadToVault) {
      if (!vaultPin) { toast.error("Please enter your Vault PIN."); return; }
      try {
        if (hasVault) {
          const res = await unlockVault(vaultPin);
          currentVaultToken = res.vault_token;
        } else {
          await setupVault(vaultPin);
          setHasVault(true);
          const res = await unlockVault(vaultPin);
          currentVaultToken = res.vault_token;
        }
      } catch(e) { showActionableError(e, "Vault unlock failed"); return; }
    }

    try {
      setDuplicateDocumentId(null);
      setUploading(true);
      setProgress(0);
      setCapturedDocId(null);
      capturedDocIdRef.current = null;
      resetPipelineTimeline();
      setStageMessage("Processing text with AI...");
      const result = await runWithRetryAndPolling(() =>
        streamTextDocument(
          "Pasted Text",
          rawText.trim(),
          (event) => applyProgressEvent(event, 0, 1),
          currentVaultToken,
          uploadToVault
        )
      );
      setProgress(100);
      setCompletedStages([...STAGE_ORDER]);
      setActiveStage("review");
      if (typeof result.requires_confirmation_count === "number") {
        setReviewSummary(`${result.requires_confirmation_count} item(s) placed in review state.`);
      }
      toast.success(`Text processed. Extracted ${result.items_extracted} items.`);
      setRawText("");
      navigate(`/documents/${result.document_id}`);
    } catch (error) {
      showActionableError(error, "Text processing failed", () => {
        void handleTextUpload();
      });
    } finally {
      setUploading(false);
      setProgress(0);
      setStageMessage("");
    }
  }

  async function handleWhatsAppUpload() {
    if (!whatsAppFile) {
      toast.error("Select a WhatsApp export .txt file.");
      return;
    }

    let currentVaultToken = undefined;
    if (uploadToVault) {
      if (!vaultPin) { toast.error("Please enter your Vault PIN."); return; }
      try {
        if (hasVault) {
          const res = await unlockVault(vaultPin);
          currentVaultToken = res.vault_token;
        } else {
          await setupVault(vaultPin);
          setHasVault(true);
          const res = await unlockVault(vaultPin);
          currentVaultToken = res.vault_token;
        }
      } catch(e) { showActionableError(e, "Vault unlock failed"); return; }
    }

    try {
      setDuplicateDocumentId(null);
      setUploading(true);
      setProgress(0);
      setCapturedDocId(null);
      capturedDocIdRef.current = null;
      resetPipelineTimeline();
      setStageMessage("Parsing chat and running AI extraction...");
      const result = await runWithRetryAndPolling(() =>
        streamWhatsAppUpload(
          whatsAppFile,
          (event) => applyProgressEvent(event, 0, 1),
          currentVaultToken,
          uploadToVault
        )
      );
      setProgress(100);
      setCompletedStages([...STAGE_ORDER]);
      setActiveStage("review");
      if (typeof result.requires_confirmation_count === "number") {
        setReviewSummary(`${result.requires_confirmation_count} item(s) placed in review state.`);
      }
      toast.success(`Parsed ${result.messages_parsed} messages.`);
      setWhatsAppFile(null);
      navigate(`/documents/${result.document_id}`);
    } catch (error) {
      const duplicateId = getDuplicateDocumentId(error);
      if (duplicateId) {
        setDuplicateDocumentId(duplicateId);
        toast.error("Already uploaded. Open the existing document instead.", {
          action: {
            label: "Open existing",
            onClick: () => navigate(`/documents/${duplicateId}`),
          },
        });
        return;
      }
      showActionableError(error, "WhatsApp upload failed", () => {
        void handleWhatsAppUpload();
      });
    } finally {
      setUploading(false);
      setProgress(0);
      setStageMessage("");
    }
  }

  function currentAction() {
    if (mode === "text") {
      return handleTextUpload();
    }
    if (mode === "whatsapp") {
      return handleWhatsAppUpload();
    }
    return handleFileUpload();
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Upload Documents</h1>
        <p className="text-muted-foreground mt-1">Upload your files to securely store and analyze them with AI.</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
        <div className="flex gap-2 flex-wrap">
          <Button variant={mode === "file" ? "default" : "outline"} onClick={() => setMode("file")}>
            <UploadCloud className="w-4 h-4" />
            File Upload
          </Button>
          <Button variant={mode === "text" ? "default" : "outline"} onClick={() => setMode("text")}>
            <Type className="w-4 h-4" />
            Paste Text
          </Button>
          <Button variant={mode === "whatsapp" ? "default" : "outline"} onClick={() => setMode("whatsapp")}>
            <MessageSquareText className="w-4 h-4" />
            WhatsApp Export
          </Button>
        </div>
      </div>

      <Card className={(uploadToVault ? "border-primary/50 bg-primary/5" : "border-border/50") + " shadow-sm transition-colors"}>
        <CardContent className="p-4 space-y-4">
          <div className="flex items-center space-x-3">
            <input
              type="checkbox"
              id="vault-mode"
              checked={uploadToVault}
              onChange={(e) => setUploadToVault(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <div className="grid leading-none">
              <label htmlFor="vault-mode" className="text-sm font-medium leading-none cursor-pointer flex items-center gap-1.5">
                {hasVault ? <ShieldCheck className="w-4 h-4 text-primary" /> : <Shield className="w-4 h-4 text-muted-foreground" />}
                Upload directly to Secure Vault
              </label>
              <p className="text-sm text-muted-foreground mt-1">
                Files will be encrypted before storage. AI analysis requires temporary decryption.
              </p>
            </div>
          </div>
          {uploadToVault && (
            <div className="pl-7 pt-1 animate-in fade-in slide-in-from-top-2 space-y-4">
              {!hasVault && (
                <div className="border-l-4 border-amber-500 bg-amber-50 dark:bg-amber-950/20 p-4 rounded-r-md">
                  <div className="flex items-start gap-3">
                    <Shield className="w-5 h-5 text-amber-600 mt-0.5" />
                    <div className="space-y-2">
                      <h4 className="font-medium text-amber-800 dark:text-amber-500">Important — read before creating your PIN</h4>
                      <p className="text-sm text-amber-700/90 dark:text-amber-400/90 text-balance">
                        Your vault PIN protects your documents. If you forget this PIN, your vaulted documents cannot be recovered by anyone — including us. There is no reset option. Store your PIN somewhere safe before continuing.
                        <br/><span className="mt-1 block text-xs opacity-80">(PIN-protected storage. Zero-knowledge is currently in development.)</span>
                      </p>
                      <label className="flex items-start gap-2 mt-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={vaultPinAcknowledged}
                          onChange={(e) => setVaultPinAcknowledged(e.target.checked)}
                          className="mt-0.5 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                        />
                        <span className="text-sm font-medium text-amber-800 dark:text-amber-500">
                          I understand that forgetting my PIN means permanent loss of vaulted documents.
                        </span>
                      </label>
                    </div>
                  </div>
                </div>
              )}
              <div>
                <label className="text-sm font-medium block mb-1">
                  {hasVault ? "Enter your Vault PIN to unlock" : "Create a new Vault PIN (6+ chars)"}
                </label>
                <Input
                  type="password"
                  placeholder="Secure PIN"
                  value={vaultPin}
                  onChange={(e) => setVaultPin(e.target.value)}
                  className="max-w-xs"
                />
                {hasVault && (
                  <p className="text-xs text-muted-foreground mt-1.5 focus-within:text-foreground">
                    Forgotten your PIN? Vaulted documents cannot be recovered without it.
                  </p>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {mode === "file" ? (
        <Card className="border-2 border-dashed border-border/60 bg-secondary/20 shadow-sm">
          <div
            {...getRootProps()}
            className={`p-12 text-center cursor-pointer transition-colors duration-200 ${isDragActive ? "bg-primary/5 border-primary" : "hover:bg-secondary/40"}`}
          >
            <input {...getInputProps()} />
            <div className="w-16 h-16 rounded-full bg-background flex items-center justify-center mx-auto mb-4 shadow-sm">
              <UploadCloud className={`w-8 h-8 ${isDragActive ? "text-primary" : "text-muted-foreground"}`} />
            </div>
            <h3 className="text-lg font-semibold mb-1">
              {isDragActive ? "Drop files here" : "Drag & drop files here"}
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              or click to browse from your computer
            </p>
            <div className="text-xs text-muted-foreground flex items-center justify-center gap-4">
              <span>PDF, PNG, JPG, WEBP supported</span>
            </div>
          </div>
        </Card>
      ) : null}

      {mode === "text" ? (
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardHeader>
            <CardTitle>Paste text for AI extraction</CardTitle>
          </CardHeader>
          <CardContent>
            <textarea
              className="w-full min-h-52 rounded-lg border border-border bg-background p-3"
              placeholder="Paste your bill notice, reminder text, or message content here..."
              value={rawText}
              onChange={(event) => setRawText(event.target.value)}
            />
          </CardContent>
        </Card>
      ) : null}

      {mode === "whatsapp" ? (
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardHeader>
            <CardTitle>Upload WhatsApp chat export</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Export from WhatsApp as .txt without media, then upload the file.
            </p>
            <Input
              type="file"
              accept=".txt,text/plain"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setWhatsAppFile(event.target.files?.[0] || null)}
            />
            {whatsAppFile ? <p className="text-sm">Selected: {whatsAppFile.name}</p> : null}
          </CardContent>
        </Card>
      ) : null}

      {duplicateDocumentId ? (
        <Card className="border-amber-500/40 bg-amber-500/10 border-border/60 shadow-sm">
          <CardContent className="pt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-amber-800">This file already exists in your account.</p>
            <Button asChild variant="secondary">
              <Link to={`/documents/${duplicateDocumentId}`}>Open existing document</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {(mode !== "file" || files.length > 0) && (
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">
              {mode === "file" ? `Selected Files (${files.length})` : mode === "text" ? "Text Processing" : "WhatsApp Processing"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {mode === "file" ? (
              <div className="space-y-3">
                {files.map((file) => (
                  <div key={file.name} className="flex items-center justify-between p-3 rounded-lg border bg-background">
                    <div className="flex items-center gap-3 overflow-hidden">
                      <div className="w-10 h-10 rounded bg-primary/10 flex items-center justify-center shrink-0">
                        <File className="w-5 h-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{file.name}</p>
                        <p className="text-xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                      </div>
                    </div>
                    {!uploading && progress !== 100 ? (
                      <Button variant="ghost" size="icon" onClick={() => removeFile(file.name)} className="text-muted-foreground hover:text-destructive">
                        <X className="w-4 h-4" />
                      </Button>
                    ) : null}
                    {progress === 100 ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            {(uploading || activeStage || completedStages.length > 0) && (
              <div className="space-y-2 pt-2">
                <div className="flex justify-between text-sm">
                    {retryCountdown !== null ? (
                      <span className="font-medium text-amber-500">Slow connection... retrying upload in {retryCountdown}s</span>
                    ) : isPolling ? (
                      <span className="font-medium text-blue-500 animate-pulse">Network interrupted, safely finalizing {capturedDocId ? "document" : ""}...</span>
                    ) : (
                      <span className="font-medium">{stageMessage || "Uploading..."}</span>
                    )}
                  <span className="text-muted-foreground">{progress}%</span>
                </div>
                <Progress value={progress} className="h-2" />
                <div className="rounded-lg border bg-background p-3">
                  <p className="text-xs font-medium text-muted-foreground">Pipeline</p>
                  <div className="mt-2 space-y-1.5">
                    {STAGE_ORDER.map((stage) => {
                      const isDone = completedStages.includes(stage);
                      const isActive = activeStage === stage;
                      const dotClass = isDone
                        ? "bg-emerald-500"
                        : isActive
                          ? "bg-primary"
                          : "bg-muted";

                      return (
                        <div key={stage} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotClass}`} />
                            <span className={isDone ? "text-emerald-700" : isActive ? "text-foreground font-medium" : "text-muted-foreground"}>
                              {STAGE_LABELS[stage]}
                            </span>
                          </div>
                          {isDone ? <span className="text-emerald-700">Done</span> : isActive ? <span>In progress</span> : <span className="text-muted-foreground">Pending</span>}
                        </div>
                      );
                    })}
                  </div>
                  {reviewSummary ? <p className="mt-2 text-xs text-muted-foreground">{reviewSummary}</p> : null}
                </div>
              </div>
            )}

            <div className="pt-4 flex justify-end gap-3 border-t">
              <Button
                variant="outline"
                onClick={() => {
                  setFiles([]);
                  setRawText("");
                  setWhatsAppFile(null);
                  setDuplicateDocumentId(null);
                  setProgress(0);
                  setStageMessage("");
                  resetPipelineTimeline();
                }}
                disabled={uploading}
              >
                Clear
              </Button>
              <Button onClick={currentAction} disabled={uploading || progress === 100 || (uploadToVault && !hasVault && !vaultPinAcknowledged)}>
                {uploading ? "Processing..." : mode === "file" ? "Upload Files" : mode === "text" ? "Process Text" : "Upload Chat"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
