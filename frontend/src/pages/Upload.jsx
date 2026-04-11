import { useState } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";

import { submitDocumentText } from "../api/documents";
import UploadDropzone from "../components/UploadDropzone";

export default function Upload() {
  const [activeTab, setActiveTab] = useState("upload");
  const [rawText, setRawText] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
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

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-brand-ink">Upload Document</h1>

      <div className="inline-flex rounded-xl bg-white p-1 shadow-soft">
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeTab === "upload" ? "bg-brand-ink text-white" : "text-slate-600"}`}
          onClick={() => setActiveTab("upload")}
          type="button"
        >
          File Upload
        </button>
        <button
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeTab === "text" ? "bg-brand-ink text-white" : "text-slate-600"}`}
          onClick={() => setActiveTab("text")}
          type="button"
        >
          Paste Text
        </button>
      </div>

      {activeTab === "upload" ? (
        <UploadDropzone />
      ) : (
        <section className="rounded-2xl bg-white p-4 shadow-soft">
          <textarea
            className="min-h-56 w-full rounded-xl border border-slate-300 p-3"
            onChange={(event) => setRawText(event.target.value)}
            placeholder="Paste any bill, notice, or reminder text here..."
            value={rawText}
          />
          <button 
            className="mt-3 rounded-xl bg-brand-ink px-4 py-2 font-semibold text-white disabled:opacity-50" 
            type="button"
            disabled={isProcessing}
            onClick={handleTextSubmit}
          >
            {isProcessing ? "Analyzing Text..." : "Process Text"}
          </button>
        </section>
      )}
    </div>
  );
}
