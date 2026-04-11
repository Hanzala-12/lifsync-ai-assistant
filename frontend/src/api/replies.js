import apiClient from "./axios";

export async function generateReplyDraft(payload) {
  const { data } = await apiClient.post("/api/replies/draft", payload);
  return data;
}

export async function sendReply(payload) {
  const { data } = await apiClient.post("/api/replies/send", payload);
  return data;
}

export async function listSentReplies() {
  const { data } = await apiClient.get("/api/replies/");
  return data;
}
