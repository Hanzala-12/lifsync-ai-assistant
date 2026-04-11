import apiClient from "./axios";

export async function globalSearch(query, limit = 12) {
  const { data } = await apiClient.get("/api/search/", {
    params: {
      q: query,
      limit,
    },
  });
  return data;
}
