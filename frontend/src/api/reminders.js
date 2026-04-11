import apiClient from "./axios";

export async function createReminder(payload) {
  const { data } = await apiClient.post("/api/reminders/", payload);
  return data;
}

export async function listReminders(unread_only = false) {
  const { data } = await apiClient.get("/api/reminders/", { params: { unread_only } });
  return data;
}

export async function markReminderRead(id) {
  const { data } = await apiClient.put(`/api/reminders/${id}/read`);
  return data;
}

export async function snoozeReminder(id, payload) {
  const { data } = await apiClient.patch(`/api/reminders/${id}/snooze`, payload);
  return data;
}

export async function updateReminderRecurrence(id, payload) {
  const { data } = await apiClient.patch(`/api/reminders/${id}/recurrence`, payload);
  return data;
}

export async function deleteReminder(id) {
  const { data } = await apiClient.delete(`/api/reminders/${id}`);
  return data;
}

