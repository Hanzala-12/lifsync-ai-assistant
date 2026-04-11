import { useState } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";

import { submitDocumentText, uploadWhatsAppChat } from "../api/documents";
import UploadDropzone from "../components/UploadDropzone";

export default function Upload() {
  const [activeTab, setActiveTab] = useState("upload");
  const [rawText, setRawText] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [whatsAppFile, setWhatsAppFile] = useState(null);
  const [whatsAppResult, setWhatsAppResult] = useState(null);
  const navigate = useNavigate();

  const handleTextSubmit = async () => {
    if (!rawText.trim()) {
      toast.error("Please paste some text first.");
      return;
    }
    
    try {
      setIsProcessing(true);
      const res = await submitDocumentText({
        title: "Pasted Text Document",
        raw_text: rawText,
      });
      toast.success(`Processed! Found ${res.items_extracted} items.`);
      navigate(`/documents/${res.document_id}`);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Processing failed");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWhatsAppUpload = async () => {
    if (!whatsAppFile) {
      toast.error("Please select a WhatsApp .txt export file.");
      return;
    }

    const formData = new FormData();
    formData.append("file", whatsAppFile);

    try {
      setIsProcessing(true);
      const res = await uploadWhatsAppChat(formData);
      setWhatsAppResult(res);
      toast.success(`Processed WhatsApp chat! Found ${res.items_extracted} items.`);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "WhatsApp upload failed");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">Upload Document</h1>

      <div className="inline-flex rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1">
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
            activeTab === "upload"
              ? "bg-[var(--color-accent)] text-white"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
          onClick={() => setActiveTab("upload")}
          type="button"
        >
          File Upload
        </button>
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
            activeTab === "text"
              ? "bg-[var(--color-accent)] text-white"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
          onClick={() => setActiveTab("text")}
          type="button"
        >
          Paste Text
        </button>
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
            activeTab === "whatsapp"
              ? "bg-[var(--color-accent)] text-white"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
          onClick={() => setActiveTab("whatsapp")}
          type="button"
        >
          WhatsApp Chat
        </button>
      </div>

      {activeTab === "upload" ? (
        <UploadDropzone />
      ) : activeTab === "text" ? (
        <section className="surface-card p-4">
          <textarea
            className="min-h-56 w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-[var(--color-text)]"
            onChange={(event) => setRawText(event.target.value)}
            placeholder="Paste any bill, notice, or reminder text here..."
            value={rawText}
          />
          <button
            className="btn-primary mt-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            disabled={isProcessing}
            onClick={handleTextSubmit}
          >
            {isProcessing ? "Analyzing Text..." : "Process Text"}
          </button>
        </section>
      ) : (
        <section className="surface-card space-y-4 p-4">
          <p className="text-sm muted">
            Export a WhatsApp chat: Open chat - 3 dots - More - Export chat - Without media. Upload the .txt file here.
          </p>
          <div className="rounded-xl border-2 border-dashed border-[var(--color-border)] bg-[var(--color-surface-raised)] p-6 text-center">
            <input
              type="file"
              accept=".txt,text/plain"
              onChange={(event) => setWhatsAppFile(event.target.files?.[0] || null)}
              className="mx-auto block text-sm muted"
            />
            {whatsAppFile ? <p className="mt-2 text-sm text-[var(--color-text)]">Selected: {whatsAppFile.name}</p> : null}
          </div>
          <button
            className="btn-primary font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            disabled={!whatsAppFile || isProcessing}
            onClick={handleWhatsAppUpload}
          >
            {isProcessing ? "Analyzing chat..." : "Upload WhatsApp Chat"}
          </button>

          {whatsAppResult ? (
            <div className="rounded-xl border border-[rgba(37,211,102,0.3)] bg-[rgba(37,211,102,0.12)] p-3 text-sm text-[var(--color-whatsapp)]">
              Parsed {whatsAppResult.messages_parsed} messages and extracted {whatsAppResult.items_extracted} actionable items.
              <button
                type="button"
                className="ml-2 font-semibold underline"
                onClick={() => navigate(`/documents/${whatsAppResult.document_id}`)}
              >
                View document
              </button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
