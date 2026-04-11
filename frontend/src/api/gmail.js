import apiClient from "./axios";

export async function getGmailAuthUrl() {
  const { data } = await apiClient.get("/api/gmail/auth-url");
  return data;
}

export async function getGmailStatus() {
  const { data } = await apiClient.get("/api/gmail/status");
  return data;
}

export async function syncGmail() {
  const { data } = await apiClient.post("/api/gmail/sync");
  return data;
}
