import apiClient from "./axios";

export async function listItems(params) {
  const { data } = await apiClient.get("/api/items/", { params });
  return data;
}

export async function updateItem(id, payload) {
  const { data } = await apiClient.patch(`/api/items/${id}`, payload);
  return data;
}

export async function deleteItem(id) {
  const { data } = await apiClient.delete(`/api/items/${id}`);
  return data;
}

export async function getItemsSummary() {
  const { data } = await apiClient.get("/api/items/summary");
  return data;
}
