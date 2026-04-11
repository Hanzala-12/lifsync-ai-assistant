import apiClient from "./axios";

export async function getOutlookAuthUrl() {
  const { data } = await apiClient.get("/api/outlook/auth-url");
  return data;
}

export async function getOutlookStatus() {
  const { data } = await apiClient.get("/api/outlook/status");
  return data;
}

export async function syncOutlook() {
  const { data } = await apiClient.post("/api/outlook/sync");
  return data;
}
