import apiClient from "./axios";

export async function getMonthlyReport(month, year) {
  const { data } = await apiClient.get("/api/reports/", { params: { month, year } });
  return data;
}

export async function getLatestMonthlyReport() {
  const { data } = await apiClient.get("/api/reports/latest");
  return data;
}
