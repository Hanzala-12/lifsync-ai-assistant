import { API_BASE_URL, ApiError, apiRequest, withQuery } from "@/lib/api";

export type DocumentSource = "gmail" | "outlook" | "upload" | "manual" | "whatsapp";

export type ExtractionProgressStage = "upload" | "ocr" | "classify" | "ai_analysis" | "review";

export type ExtractionProgressEvent = {
  document_id?: string;
  stage: ExtractionProgressStage;
  message: string;
  ocr_quality?: string;
  ocr_confidence?: number | null;
  items_extracted?: number;
  requires_confirmation_count?: number;
  chunk_count?: number;
  token_estimate?: number;
  page_count?: number;
  document_type?: string;
};

export type DocumentProcessingResult = {
  document_id: string;
  items_extracted: number;
  messages_parsed?: number;
  page_count?: number;
  token_estimate?: number;
  chunk_count?: number;
  ocr_quality?: string | null;
  ocr_confidence?: number | null;
  extraction_status?: string;
  document_type?: string;
  requires_confirmation_count?: number;
};

export type DocumentItem = {
  is_vaulted?: boolean;
  id: string;
  user_id: string;
  title: string;
  raw_text: string;
  source: DocumentSource;
  document_type: string;
  original_filename: string | null;
  ai_processed: boolean;
  extraction_status: string;
  extraction_error: string | null;
  auto_link_attempted: boolean;
  auto_link_result: string | null;
  auto_link_account_id: string | null;
  page_count: number | null;
  token_estimate: number | null;
  chunk_count: number | null;
  ocr_confidence: number | null;
  ocr_quality: string | null;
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
  confidence: number;
  source_text: string | null;
  is_grounded: boolean | null;
  grounding_reason: string | null;
  requires_confirmation: boolean;
  confirmed_at: string | null;
  final_urgency: string;
  is_duplicate: boolean;
  duplicate_of: string | null;
  is_resolved: boolean;
  resolved_at: string | null;
  completed_at: string | null;
  created_at: string;
};

export type AppNotification = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: "system" | "reminder" | "utility_new_bill" | "utility_overdue" | "budget_alert" | "medication_refill";
  read_at: string | null;
  created_at: string;
};

export type NotificationList = {
  items: AppNotification[];
  total: number;
  page: number;
  limit: number;
  unread_count: number;
};

export type DemoStatus = {
  active: boolean;
  counts: Record<string, number>;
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
  paid_at: string | null;
  paid_amount_pkr: number | null;
  anomaly_explanation: string | null;
anomaly_detected: boolean;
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
  billing_cycle: "monthly" | "bimonthly" | "quarterly";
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
  accounts_count: number;
  recent_anomalies?: Array<{
    provider: string;
    category: string;
    property_label: string | null;
    explanation: string;
    billing_month_key: string;
  }>;
};

export type DashboardUpcomingItem = {
  kind: "task" | "bill" | "medication" | "alert";
  id: string;
  title: string;
  subtitle: string | null;
  due_date: string | null;
  status: "overdue" | "due_soon" | "upcoming";
  amount_pkr: number | null;
  path: string;
};

export type DashboardUpcomingResponse = {
  items: DashboardUpcomingItem[];
  counts: {
    overdue: number;
    due_soon: number;
    upcoming: number;
  };
  last_synced_at?: string;
};

export type PaginatedListResponse<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  last_synced_at?: string;
};

export type IntegrationStatus = {
  connected: boolean;
  connected_at: string | null;
};

export type NotificationPreferences = {
  in_app_enabled: boolean;
  web_push_enabled: boolean;
  whatsapp_enabled: boolean;
  whatsapp_number: string | null;
};

export type KnownSenderRule = {
  id: string;
  sender_domain: string;
  document_type: "utility_bill" | "medical_report" | "legal_notice" | "appointment_notice" | "general";
  is_vaulted: boolean;
};

export function listDocuments(page: number, limit = 20, vaulted = false, vaultToken?: string) {
  const headers = vaultToken ? { "x-vault-token": vaultToken } : undefined;
  return apiRequest<PaginatedListResponse<DocumentItem>>(withQuery("/api/documents/", { page, limit, vaulted }), { headers });
}

export function getVaultStatus() {
  return apiRequest<{ success: boolean; has_vault: boolean }>("/api/vault/status");
}

export function setupVault(pin: string) {
  return apiRequest<{ success: boolean; vault_token: string; has_vault: boolean }>("/api/vault/setup", {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
}

export function unlockVault(pin: string) {
  return apiRequest<{ success: boolean; vault_token: string; has_vault: boolean }>("/api/vault/unlock", {
    method: "POST",
    body: JSON.stringify({ pin }),
  });
}

export function toggleDocumentVault(id: string, vaulted: boolean, vaultToken: string) {
  return apiRequest<DocumentItem>(`/api/documents/${id}/vault`, {
    method: "POST",
    headers: { "x-vault-token": vaultToken },
    body: JSON.stringify({ vaulted }),
  });
}

export function getDocumentStatus(id: string) {
  return apiRequest<{ status: "pending" | "processing" | "success" | "failed"; document_id: string }>(`/api/documents/${id}/status`);
}

export function getDocument(id: string, vaultToken?: string) {
  const headers = vaultToken ? { "x-vault-token": vaultToken } : undefined;
  return apiRequest<{ document: DocumentItem; items: Item[] }>(`/api/documents/${id}`, { headers });
}

export function deleteDocument(id: string) {
  return apiRequest<void>(`/api/documents/${id}`, { method: "DELETE" });
}

export function restoreDocument(id: string) {
  return apiRequest<DocumentItem>(`/api/documents/${id}/restore`, { method: "PATCH" });
}

export function uploadDocument(file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<{ document_id: string; items_extracted: number; page_count?: number; token_estimate?: number; chunk_count?: number; ocr_quality?: string | null }>("/api/documents/upload", {
    method: "POST",
    body: form,
  });
}

async function streamDocumentProcessingRequest(
  path: string,
  body: FormData | Record<string, unknown>,
  onProgress?: (event: ExtractionProgressEvent) => void,
  vaultToken?: string,
  vaulted?: boolean,
): Promise<DocumentProcessingResult> {
  const token = typeof window !== "undefined" ? localStorage.getItem("lifesync_token") : null;

  const headers = new Headers();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (vaultToken) {
    headers.set("x-vault-token", vaultToken);
  }

  const urlPath = vaulted ? (path.includes("?") ? `${path}&vaulted=true` : `${path}?vaulted=true`) : path;

  const response = await fetch(`${API_BASE_URL}${urlPath}`, {
    method: "POST",
    headers,
    body: body instanceof FormData ? body : JSON.stringify(body),
  });

  if (!response.ok) {
    let details: unknown = null;
    try {
      details = await response.json();
    } catch {
      try {
        details = await response.text();
      } catch {
        details = null;
      }
    }
    const detailField = (details as { detail?: unknown } | null)?.detail;
    const structuredDetail =
      typeof detailField === "object" && detailField !== null
        ? (detailField as { message?: unknown })
        : null;
    const message =
      (typeof detailField === "string" ? detailField : null) ||
      (typeof structuredDetail?.message === "string" ? structuredDetail.message : null) ||
      (typeof details === "string" ? details : `Request failed with status ${response.status}`);
    throw new ApiError(message, response.status, details);
  }

  if (!response.body) {
    throw new ApiError("Streaming response body is empty", 500, null);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: DocumentProcessingResult | null = null;

  const parsePayload = (raw: string): unknown => {
    try {
      return JSON.parse(raw);
    } catch {
      return { message: raw };
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });

    while (true) {
      const boundaryIndex = buffer.indexOf("\n\n");
      if (boundaryIndex === -1) {
        break;
      }

      const block = buffer.slice(0, boundaryIndex).trim();
      buffer = buffer.slice(boundaryIndex + 2);
      if (!block) {
        continue;
      }

      let eventName = "message";
      const dataParts: string[] = [];

      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
          continue;
        }
        if (line.startsWith("data:")) {
          dataParts.push(line.slice(5).trim());
        }
      }

      const payloadText = dataParts.join("\n");
      const payload = parsePayload(payloadText) as Record<string, unknown>;

      if (eventName === "progress") {
        onProgress?.(payload as unknown as ExtractionProgressEvent);
        continue;
      }

      if (eventName === "result") {
        finalResult = payload as unknown as DocumentProcessingResult;
        continue;
      }

      if (eventName === "error") {
        const status = Number(payload.status || 500);
        const detail = payload.detail ?? payload;
        const detailRecord = typeof detail === "object" && detail !== null ? (detail as Record<string, unknown>) : null;
        const message =
          typeof detail === "string"
            ? detail
            : String(detailRecord?.message || payload.message || "Streaming request failed");
        throw new ApiError(message, status, { detail });
      }
    }
  }

  if (!finalResult) {
    throw new ApiError("Streaming request completed without a result", 500, null);
  }

  return finalResult;
}

export async function streamUploadDocument(
  file: File,
  onProgress?: (event: ExtractionProgressEvent) => void,
  vaultToken?: string,
  vaulted?: boolean,
) {
  const form = new FormData();
  form.append("file", file);
  return streamDocumentProcessingRequest("/api/documents/upload/stream", form, onProgress, vaultToken, vaulted);
}

export function submitTextDocument(title: string, rawText: string) {
  return apiRequest<{ document_id: string; items_extracted: number; page_count?: number; token_estimate?: number; chunk_count?: number; ocr_quality?: string | null }>("/api/documents/text", {
    method: "POST",
    body: { title, raw_text: rawText },
  });
}

export async function streamTextDocument(
  title: string,
  rawText: string,
  onProgress?: (event: ExtractionProgressEvent) => void,
  vaultToken?: string,
  vaulted?: boolean,
) {
  return streamDocumentProcessingRequest(
    "/api/documents/text/stream",
    {
      title,
      raw_text: rawText,
    },
    onProgress,
    vaultToken,
    vaulted
  );
}

export function uploadWhatsApp(file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiRequest<{ document_id: string; items_extracted: number; messages_parsed: number; page_count?: number; token_estimate?: number; chunk_count?: number; ocr_quality?: string | null }>("/api/documents/whatsapp", {
    method: "POST",
    body: form,
  });
}

export async function streamWhatsAppUpload(
  file: File,
  onProgress?: (event: ExtractionProgressEvent) => void,
  vaultToken?: string,
  vaulted?: boolean,
) {
  const form = new FormData();
  form.append("file", file);
  return streamDocumentProcessingRequest("/api/documents/whatsapp/stream", form, onProgress, vaultToken, vaulted);
}

export function listItems(params: {
  type?: string;
  urgency?: string;
  resolved?: boolean | "";
  requires_confirmation?: boolean;
  include_duplicates?: boolean;
  page?: number;
  limit?: number;
}) {
  return apiRequest<PaginatedListResponse<Item>>(
    withQuery("/api/items/", {
      type: params.type,
      urgency: params.urgency,
      resolved: params.resolved === "" ? undefined : params.resolved,
      requires_confirmation: params.requires_confirmation,
      include_duplicates: params.include_duplicates,
      page: params.page,
      limit: params.limit,
    })
  );
}

export function bulkConfirmItems(itemIds: string[]) {
  return apiRequest<{ updated: number; item_ids: string[] }>("/api/items/bulk/confirm", {
    method: "PATCH",
    body: { item_ids: itemIds },
  });
}

export function bulkRejectItems(itemIds: string[]) {
  return apiRequest<{ updated: number; item_ids: string[] }>("/api/items/bulk/reject", {
    method: "PATCH",
    body: { item_ids: itemIds },
  });
}

export function bulkUpdateItemsDueDate(itemIds: string[], dueDate: string | null) {
  return apiRequest<{ updated: number; item_ids: string[] }>("/api/items/bulk/due-date", {
    method: "PATCH",
    body: { item_ids: itemIds, due_date: dueDate },
  });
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

export function markItemDone(id: string) {
  return apiRequest<Item>(`/api/items/${id}/mark-done`, {
    method: "PATCH",
  });
}

export function confirmItem(id: string) {
  return apiRequest<Item>(`/api/items/${id}/confirm`, {
    method: "PATCH",
  });
}

export function deleteItem(id: string) {
  return apiRequest<void>(`/api/items/${id}`, { method: "DELETE" });
}

export function restoreItem(id: string) {
  return apiRequest<Item>(`/api/items/${id}/restore`, { method: "PATCH" });
}

export function listReminders(unreadOnly = false, page = 1, limit = 100) {
  return apiRequest<PaginatedListResponse<Reminder>>(
    withQuery("/api/reminders/", { unread_only: unreadOnly, page, limit })
  );
}

export function listUpcomingReminders() {
  return apiRequest<PaginatedListResponse<Reminder>>(
    withQuery("/api/reminders/", { upcoming: true, page: 1, limit: 100 })
  );
}

export function markReminderRead(id: string) {
  return apiRequest<Reminder>(`/api/reminders/${id}/read`, { method: "PUT" });
}

export function listSentReplies(page = 1, limit = 100) {
  return apiRequest<PaginatedListResponse<SentReply>>(withQuery("/api/replies/", { page, limit }));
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

export function getNotificationPreferences() {
  return apiRequest<NotificationPreferences>("/api/settings/preferences");
}

export function updateNotificationPreferences(payload: {
  web_push_enabled: boolean;
  whatsapp_enabled: boolean;
  whatsapp_number?: string | null;
}) {
  return apiRequest<NotificationPreferences>("/api/settings/preferences", {
    method: "PATCH",
    body: payload,
  });
}

export function listKnownSenders() {
  return apiRequest<KnownSenderRule[]>("/api/settings/known-senders");
}

export function createKnownSender(payload: {
  sender_domain: string;
  document_type: KnownSenderRule["document_type"];
}) {
  return apiRequest<KnownSenderRule>("/api/settings/known-senders", {
    method: "POST",
    body: payload,
  });
}

export function deleteKnownSender(id: string) {
  return apiRequest<void>(`/api/settings/known-senders/${id}`, {
    method: "DELETE",
  });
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

export function listUtilityAccounts(page = 1, limit = 100) {
  return apiRequest<PaginatedListResponse<UtilityAccount>>(withQuery("/api/utility/accounts", { page, limit }));
}

export function updateUtilityAccount(
  id: string,
  payload: Partial<{
    nickname: string | null;
    property_label: string | null;
    billing_cycle: "monthly" | "bimonthly" | "quarterly" | null;
    budget_limit: number | null;
    split_count: number | null;
    is_active: boolean;
  }>
) {
  return apiRequest<UtilityAccount>(`/api/utility/accounts/${id}`, {
    method: "PATCH",
    body: payload,
  });
}

export function createUtilityAccount(payload: {
  category: string;
  provider_id: string;
  reference_number: string;
  nickname?: string | null;
  property_label?: string | null;
  billing_cycle?: "monthly" | "bimonthly" | "quarterly" | null;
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

export function restoreUtilityAccount(id: string) {
  return apiRequest<UtilityAccount>(`/api/utility/accounts/${id}/restore`, { method: "PATCH" });
}

export function fetchUtilityNow(id: string) {
  return apiRequest<{ success: boolean; new_bill: boolean; bill: UtilityBill | null; error: string | null }>(`/api/utility/accounts/${id}/fetch`, {
    method: "POST",
  });
}

export function markUtilityBillPaid(billId: string, payload?: { paid_at?: string | null; paid_amount_pkr?: number | null }) {
  return apiRequest<{ success: boolean; bill?: UtilityBill }>(`/api/utility/bills/${billId}/mark-paid`, {
    method: "PATCH",
    body: payload,
  });
}

export function getUtilityAnalytics() {
  return apiRequest<UtilityAnalytics>("/api/utility/analytics");
}

export function getDashboardUpcoming() {
  return apiRequest<DashboardUpcomingResponse>("/api/dashboard/upcoming");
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

export function listNotifications(page = 1, limit = 20) {
  return apiRequest<NotificationList>(withQuery("/api/notifications/", { page, limit }));
}

export function markNotificationRead(id: string) {
  return apiRequest<AppNotification>(`/api/notifications/${id}/read`, { method: "PATCH" });
}

export function markNotificationsReadAll() {
  return apiRequest<{ updated: number }>("/api/notifications/read-all", { method: "PATCH" });
}

export function getDemoStatus() {
  return apiRequest<DemoStatus>("/api/demo/status");
}

export function seedDemoData() {
  return apiRequest<DemoStatus & { seeded: boolean }>("/api/demo/seed", { method: "POST" });
}

export function clearDemoData() {
  return apiRequest<DemoStatus & { deleted: Record<string, number> }>("/api/demo/clear", { method: "DELETE" });
}


export interface AIUsageMonthly {
  month: string;
  tokens: number;
  requests: number;
}

export interface AIUsageResponse {
  current_month_tokens: number;
  current_month_cost_pkr_estimate: number;
  total_tokens_all_time: number;
  monthly_breakdown: AIUsageMonthly[];
}

export async function getAIUsage(): Promise<AIUsageResponse> {
  const json = await apiRequest("/api/usage/tokens", { method: "GET" });
  return json as AIUsageResponse;
}
