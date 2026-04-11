import apiClient from "./axios";

export async function chatWithAssistant(payload) {
  const { data } = await apiClient.post("/api/assistant/chat", payload);
  return data;
}
