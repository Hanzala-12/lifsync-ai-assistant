import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";

import { uploadDocument } from "../api/documents";

export default function UploadDropzone() {
  const [selectedFile, setSelectedFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const navigate = useNavigate();

  const onDrop = useCallback((acceptedFiles) => {
    setSelectedFile(acceptedFiles[0] || null);
  }, []);

  const handleUpload = async () => {
    if (!selectedFile) return;
    
    const formData = new FormData();
    formData.append("file", selectedFile);
    
    try {
      setIsUploading(true);
      const res = await uploadDocument(formData);
      toast.success(`Processed! Found ${res.items_extracted} items.`);
      navigate(`/documents/${res.document_id}`);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Upload failed");
    } finally {
      setIsUploading(false);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: {
      "application/pdf": [".pdf"],
      "image/png": [".png"],
      "image/jpeg": [".jpg", ".jpeg"],
      "image/webp": [".webp"],
    },
  });

  return (
    <section className="surface-card p-4">
      <div
        {...getRootProps()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-10 text-center ${
          isDragActive
            ? "border-[var(--color-accent)] bg-[var(--color-accent-glow)]"
            : "border-[var(--color-border)] bg-[var(--color-surface-raised)]"
        }`}
      >
        <input {...getInputProps()} />
        <p className="text-sm muted">Drop PDF/image here, or click to select.</p>
      </div>

      {selectedFile && <p className="mt-3 text-sm text-[var(--color-text)]">Selected: {selectedFile.name}</p>}
      <button
        className="btn-primary mt-3 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        disabled={!selectedFile || isUploading}
        onClick={handleUpload}
      >
        {isUploading ? "Processing AI..." : "Upload & Process"}
      </button>
    </section>
  );
}
