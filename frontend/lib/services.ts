import { apiRequest, withQuery } from "@/lib/api";

export type DocumentSource = "gmail" | "outlook" | "upload" | "manual" | "whatsapp";

export type DocumentItem = {
  id: string;
  user_id: string;
  title: string;
  raw_text: string;
  source: DocumentSource;
  original_filename: string | null;
  ai_processed: boolean;
  created_at: string;
  updated_at: string;
};

export type Item = {
  id: string;
  document_id: string;
  user_id: string;
  item_type: string;
  title: string;
  description: string | null;
  due_date: string | null;
  amount: number | null;
  currency: string;
  entity_name: string | null;
  urgency: string;
  final_urgency: string;
  is_duplicate: boolean;
  duplicate_of: string | null;
  is_resolved: boolean;
  resolved_at: string | null;
  created_at: string;
};

export type ItemsSummary = {
  total: number;
  overdue: number;
  high_urgency: number;
  resolved: number;
  duplicates_detected: number;
  by_category: Record<string, number>;
  fuel?: {
    total_spend_this_month: number;
    anomaly_detected: boolean;
    anomaly_message: string | null;
  };
  medications?: {
    active_count: number;
    due_for_refill_count: number;
    overdue_count: number;
    spend_this_month_pkr: number;
  };
};

export type Reminder = {
  id: string;
  extracted_item_id: string;
  item_title: string | null;
  channel: string;
  remind_at: string;
  snoozed_until: string | null;
  is_recurring: boolean;
  recurrence_pattern: string | null;
  recurrence_interval: number;
  sent: boolean;
};

export type SentReply = {
  id: string;
  extracted_item_id: string;
  to_email: string;
  subject: string;
  body: string;
  sent_via: string;
  sent_at: string;
};

export type ReportResponse = {
  id: string;
  month: number;
  year: number;
  total_amount: number;
  report_data: {
    count_by_type?: Record<string, number>;
    spending_by_type?: Record<string, number>;
    top_entities?: Array<{ entity_name: string; total_amount: number; count: number }>;
    overdue_count?: number;
    resolved_count?: number;
    unresolved_count?: number;
  };
  ai_summary: string;
  generated_at: string;
};

export type SearchResult = {
  query: string;
  documents: Array<{
    id: string;
    title: string;
    source: string;
    created_at: string;
    snippet: string;
  }>;
  items: Array<{
    id: string;
    title: string;
    item_type: string;
    entity_name: string | null;
    due_date: string | null;
    amount: number | null;
    currency: string;
    final_urgency: string;
    is_resolved: boolean;
  }>;
  reminders: Array<{
    id: string;
    extracted_item_id: string;
    item_title: string | null;
    channel: string;
    remind_at: string;
    snoozed_until: string | null;
    is_recurring: boolean;
  }>;
  utility_accounts: Array<{
    id: string;
    category: string;
    provider_id: string;
    provider_name: string;
    reference_number: string;
    nickname: string | null;
    property_label: string | null;
  }>;
};

export type UtilityTaxonomy = {
  taxonomy: Record<
    string,
    {
      label: string;
      icon: string;
      providers: Array<{ id: string; name: string; region: string }>;
    }
  >;
};

export type UtilityBill = {
  id: string;
  billing_month: string;
  billing_month_key: string;
  due_date: string | null;
  issue_date: string | null;
  payable_amount: number | null;
  after_due_amount: number | null;
  units_consumed: number | null;
  customer_name: string | null;
  bill_source_url: string | null;
  bill_status: string;
  new_bill: boolean;
  split_share: number | null;
  fetched_at: string;
};

export type UtilityAccount = {
  id: string;
  category: string;
  provider_id: string;
  provider_name: string;
  provider_region: string;
  reference_number: string;
  nickname: string | null;
  property_label: string | null;
  is_active: boolean;
  budget_limit: number | null;
  split_count: number;
  last_checked_at: string | null;
  latest_bill: UtilityBill | null;
};

export type UtilityAnalytics = {
  total_this_month: number;
  upcoming_due: Array<{ provider: string; amount: number; due_date: string; days_left: number }>;
  bills_overdue: number;
  bills_unpaid: number;
  by_category: Record<string, number>;
  monthly_trend: Array<{ month: string; total: number }>;
  clustered_due_dates: Array<{ date: string; total: number }>;
};

export type IntegrationStatus = {
  connected: boolean;
  connected_at: string | null;
};

export function listDocuments(page: number, limit = 20) {
  return apiRequest<{ items: DocumentItem[] }>(withQuery("/api/documents/", { page, limit }));
}

export function getDocument(id: string) {
  return apiRequest<{ document: DocumentItem; items: Item[] }>(`/api/documents/${id}`);
}

export function deleteDocument(id: string) {
  return apiRequest<void>(`/api/documents/${id}`, { method: "DELETE" });
}

export function uploadDocument(file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<{ document_id: string; items_extracted: number }>("/api/documents/upload", {
    method: "POST",
    body: form,
  });
}

export function submitTextDocument(title: string, rawText: string) {
  return apiRequest<{ document_id: string; items_extracted: number }>("/api/documents/text", {
    method: "POST",
    body: { title, raw_text: rawText },
  });
}

export function uploadWhatsApp(file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<{ document_id: string; items_extracted: number; messages_parsed: number }>("/api/documents/whatsapp", {
    method: "POST",
    body: form,
  });
}

export function listItems(params: {
  type?: string;
  urgency?: string;
  resolved?: boolean | "";
  include_duplicates?: boolean;
}) {
  return apiRequest<{ items: Item[] }>(
    withQuery("/api/items/", {
      type: params.type,
      urgency: params.urgency,
      resolved: params.resolved === "" ? undefined : params.resolved,
      include_duplicates: params.include_duplicates,
    })
  );
}

export function getItemsSummary() {
  return apiRequest<ItemsSummary>("/api/items/summary");
}

export function updateItem(id: string, payload: Partial<Pick<Item, "is_resolved" | "is_duplicate" | "duplicate_of">>) {
  return apiRequest<Item>(`/api/items/${id}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteItem(id: string) {
  return apiRequest<void>(`/api/items/${id}`, { method: "DELETE" });
}

export function listReminders(unreadOnly = false) {
  return apiRequest<Reminder[]>(withQuery("/api/reminders/", { unread_only: unreadOnly }));
}

export function markReminderRead(id: string) {
  return apiRequest<Reminder>(`/api/reminders/${id}/read`, { method: "PUT" });
}

export function listSentReplies() {
  return apiRequest<SentReply[]>("/api/replies/");
}

export function globalSearch(query: string, limit = 12) {
  return apiRequest<SearchResult>(withQuery("/api/search/", { q: query, limit }));
}

export function getLatestReport() {
  return apiRequest<ReportResponse>("/api/reports/latest");
}

export function getMonthlyReport(month: number, year: number) {
  return apiRequest<ReportResponse>(withQuery("/api/reports/", { month, year }));
}

export function getGmailStatus() {
  return apiRequest<IntegrationStatus>("/api/gmail/status");
}

export function getOutlookStatus() {
  return apiRequest<IntegrationStatus>("/api/outlook/status");
}

export function getGmailAuthUrl() {
  return apiRequest<{ url: string }>("/api/gmail/auth-url");
}

export function getOutlookAuthUrl() {
  return apiRequest<{ url: string }>("/api/outlook/auth-url");
}

export function syncGmail() {
  return apiRequest<{ message: string; emails_processed: number }>("/api/gmail/sync", { method: "POST" });
}

export function syncOutlook() {
  return apiRequest<{ message: string; emails_processed: number }>("/api/outlook/sync", { method: "POST" });
}

export function getVapidPublicKey() {
  return apiRequest<{ public_key: string }>("/api/push/vapid-public-key");
}

export function subscribePush(payload: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  return apiRequest<{ subscribed: boolean }>("/api/push/subscribe", {
    method: "POST",
    body: payload,
  });
}

export function unsubscribePush(endpoint: string) {
  return apiRequest<{ subscribed: boolean }>("/api/push/unsubscribe", {
    method: "DELETE",
    body: { endpoint },
  });
}

export function getUtilityTaxonomy() {
  return apiRequest<UtilityTaxonomy>("/api/utility/taxonomy");
}

export function listUtilityAccounts() {
  return apiRequest<UtilityAccount[]>("/api/utility/accounts");
}

export function createUtilityAccount(payload: {
  category: string;
  provider_id: string;
  reference_number: string;
  nickname?: string | null;
  property_label?: string | null;
  budget_limit?: number | null;
  split_count?: number;
}) {
  return apiRequest<UtilityAccount | { status: string; message: string }>("/api/utility/accounts", {
    method: "POST",
    body: payload,
  });
}

export function deleteUtilityAccount(id: string) {
  return apiRequest<void>(`/api/utility/accounts/${id}`, { method: "DELETE" });
}

export function fetchUtilityNow(id: string) {
  return apiRequest<{ success: boolean; new_bill: boolean; bill: UtilityBill | null; error: string | null }>(`/api/utility/accounts/${id}/fetch`, {
    method: "POST",
  });
}

export function markUtilityBillPaid(billId: string) {
  return apiRequest<{ success: boolean }>(`/api/utility/bills/${billId}/mark-paid`, {
    method: "PATCH",
  });
}

export function getUtilityAnalytics() {
  return apiRequest<UtilityAnalytics>("/api/utility/analytics");
}

export function downloadUtilityBillPdf(billId: string) {
  return apiRequest<Blob>(`/api/utility/bills/${billId}/snapshot-pdf`, {
    responseType: "blob",
  });
}

export function downloadUtilityOriginalBill(billId: string) {
  return apiRequest<Blob>(`/api/utility/bills/${billId}/original`, {
    responseType: "blob",
  });
}

export function downloadUtilityOriginalBillPdf(billId: string) {
  return apiRequest<Blob>(`/api/utility/bills/${billId}/original-pdf`, {
    responseType: "blob",
  });
}
