import apiClient from "./axios";

export async function getVapidPublicKey() {
  const { data } = await apiClient.get("/api/push/vapid-public-key");
  return data;
}

export async function subscribePush(payload) {
  const { data } = await apiClient.post("/api/push/subscribe", payload);
  return data;
}

export async function unsubscribePush(payload) {
  const { data } = await apiClient.delete("/api/push/unsubscribe", { data: payload });
  return data;
}
