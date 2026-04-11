import apiClient from "./axios";

export async function getTaxonomy() {
  const { data } = await apiClient.get("/api/utility/taxonomy");
  return data;
}

export async function getAccounts(filters = {}) {
  const { data } = await apiClient.get("/api/utility/accounts", { params: filters });
  return data;
}

export async function addAccount(payload) {
  const { data, status } = await apiClient.post("/api/utility/accounts", payload);
  return { data, status };
}

export async function updateAccount(id, payload) {
  const { data } = await apiClient.patch(`/api/utility/accounts/${id}`, payload);
  return data;
}

export async function deleteAccount(id) {
  await apiClient.delete(`/api/utility/accounts/${id}`);
}

export async function fetchBillNow(accountId) {
  const { data } = await apiClient.post(`/api/utility/accounts/${accountId}/fetch`);
  return data;
}

export async function markPaid(billId) {
  const { data } = await apiClient.patch(`/api/utility/bills/${billId}/mark-paid`);
  return data;
}

export async function getBillHistory(accountId, months = 12) {
  const { data } = await apiClient.get(`/api/utility/accounts/${accountId}/history`, {
    params: { months },
  });
  return data;
}

export async function exportBills(accountId, format = "csv") {
  const response = await apiClient.get(`/api/utility/accounts/${accountId}/export`, {
    params: { format },
    responseType: "blob",
  });

  const contentDisposition = response.headers["content-disposition"] || "";
  const filenameMatch = contentDisposition.match(/filename=\"?([^\"]+)\"?/i);
  const filename = filenameMatch ? filenameMatch[1] : `utility_history.${format}`;

  const blob = new Blob([response.data], {
    type: response.headers["content-type"] || (format === "pdf" ? "application/pdf" : "text/csv"),
  });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(url);
}

export async function getAnalytics() {
  const { data } = await apiClient.get("/api/utility/analytics");
  return data;
}
