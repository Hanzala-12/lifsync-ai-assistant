import { useState, useCallback, type ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";
import { UploadCloud, File, X, CheckCircle2, MessageSquareText, Type } from "lucide-react";
import { useDropzone } from "react-dropzone";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { submitTextDocument, uploadDocument, uploadWhatsApp } from "@/lib/services";

type UploadMode = "file" | "text" | "whatsapp";

export function Upload() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<UploadMode>("file");
  const [files, setFiles] = useState<File[]>([]);
  const [rawText, setRawText] = useState("");
  const [whatsAppFile, setWhatsAppFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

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

    try {
      setUploading(true);
      setProgress(10);

      // Backend processes one upload per request.
      let lastDocumentId = "";
      for (const [index, file] of files.entries()) {
        const result = await uploadDocument(file);
        lastDocumentId = result.document_id;
        setProgress(Math.round(((index + 1) / files.length) * 100));
      }

      toast.success(`Processed ${files.length} file(s).`);
      setFiles([]);
      if (lastDocumentId) {
        navigate(`/documents/${lastDocumentId}`);
      }
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Upload failed";
      toast.error(message);
    } finally {
      setUploading(false);
    }
  }

  async function handleTextUpload() {
    if (!rawText.trim()) {
      toast.error("Paste some text first.");
      return;
    }
    try {
      setUploading(true);
      setProgress(40);
      const result = await submitTextDocument("Pasted Text", rawText.trim());
      setProgress(100);
      toast.success(`Text processed. Extracted ${result.items_extracted} items.`);
      setRawText("");
      navigate(`/documents/${result.document_id}`);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Text processing failed";
      toast.error(message);
    } finally {
      setUploading(false);
      setProgress(0);
    }
  }

  async function handleWhatsAppUpload() {
    if (!whatsAppFile) {
      toast.error("Select a WhatsApp export .txt file.");
      return;
    }
    try {
      setUploading(true);
      setProgress(40);
      const result = await uploadWhatsApp(whatsAppFile);
      setProgress(100);
      toast.success(`Parsed ${result.messages_parsed} messages.`);
      setWhatsAppFile(null);
      navigate(`/documents/${result.document_id}`);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "WhatsApp upload failed";
      toast.error(message);
    } finally {
      setUploading(false);
      setProgress(0);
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

      {mode === "file" ? (
        <Card className="border-2 border-dashed border-border/60 bg-secondary/20">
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
        <Card className="border-border/50 shadow-sm">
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
        <Card className="border-border/50 shadow-sm">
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

      {(mode !== "file" || files.length > 0) && (
        <Card className="border-border/50 shadow-sm">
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

            {uploading && (
              <div className="space-y-2 pt-2">
                <div className="flex justify-between text-sm">
                  <span className="font-medium">Uploading...</span>
                  <span className="text-muted-foreground">{progress}%</span>
                </div>
                <Progress value={progress} className="h-2" />
              </div>
            )}

            <div className="pt-4 flex justify-end gap-3 border-t">
              <Button variant="outline" onClick={() => { setFiles([]); setRawText(""); setWhatsAppFile(null); }} disabled={uploading}>Clear</Button>
              <Button onClick={currentAction} disabled={uploading || progress === 100}>
                {uploading ? "Processing..." : mode === "file" ? "Upload Files" : mode === "text" ? "Process Text" : "Upload Chat"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
