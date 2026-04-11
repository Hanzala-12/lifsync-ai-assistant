import apiClient from "./axios";

export async function listDocuments(params) {
  const { data } = await apiClient.get("/api/documents/", { params });
  return data;
}

export async function getDocumentById(id) {
  const { data } = await apiClient.get(`/api/documents/${id}`);
  return data;
}

export async function deleteDocument(id) {
  const { data } = await apiClient.delete(`/api/documents/${id}`);
  return data;
}

export async function uploadDocument(formData) {
  const { data } = await apiClient.post("/api/documents/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function submitDocumentText(payload) {
  const { data } = await apiClient.post("/api/documents/text", payload);
  return data;
}

export async function uploadWhatsAppChat(formData) {
  const { data } = await apiClient.post("/api/documents/whatsapp", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}
