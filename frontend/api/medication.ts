import { apiRequest, withQuery } from "@/lib/api";

export type Medication = {
  id: string;
  user_id: string;
  name: string;
  dosage: string;
  frequency: string;
  quantity_per_fill: number;
  days_supply: number;
  cost_per_fill_pkr: number | null;
  pharmacy_name: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  next_refill_date: string | null;
  days_until_refill: number | null;
  refill_status: "ok" | "due_soon" | "overdue" | "inactive";
  total_fills: number;
  avg_cost_per_fill: number | null;
  times: string[];
  taken_today: string[];
  person?: string | null;
};

export type MedicationFill = {
  id: string;
  medication_id: string;
  user_id: string;
  fill_date: string;
  cost_pkr: number | null;
  quantity: number;
  days_supply: number;
  next_refill_date: string;
  pharmacy_name: string | null;
  notes: string | null;
  reminder_sent: boolean;
  created_at: string;
};

export type MedicationSummary = {
  total_monthly_spend_pkr: number;
  active_medications_count: number;
  due_for_refill_count: number;
  overdue_count: number;
  spend_this_month_pkr: number;
  spend_last_month_pkr: number;
};

export type MedicationChart = {
  labels: string[];
  datasets: Array<{ label: string; data: number[]; medication_id: string }>;
};

export type DueMedication = {
  medication_id: string;
  name: string;
  dosage: string;
  next_refill_date: string;
  days_until_refill: number;
};

export type PagedResponse<T> = {
  data: T[];
  total: number;
  page: number;
  pages: number;
};

export function getMedications(page = 1, limit = 20, includeInactive = false) {
  return apiRequest<PagedResponse<Medication>>(
    withQuery("/api/medications", { page, limit, include_inactive: includeInactive })
  );
}

export function createMedication(payload: {
  name: string;
  dosage: string;
  frequency: string;
  quantity_per_fill: number;
  days_supply: number;
  cost_per_fill_pkr?: number | null;
  pharmacy_name?: string | null;
  notes?: string | null;
}) {
  return apiRequest<Medication>("/api/medications", {
    method: "POST",
    body: payload,
  });
}

export function updateMedication(
  medicationId: string,
  payload: Partial<{
    name: string;
    dosage: string;
    frequency: string;
    quantity_per_fill: number;
    days_supply: number;
    cost_per_fill_pkr: number | null;
    pharmacy_name: string | null;
    notes: string | null;
    is_active: boolean;
  }>
) {
  return apiRequest<Medication>(`/api/medications/${medicationId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteMedication(medicationId: string) {
  return apiRequest<void>(`/api/medications/${medicationId}`, {
    method: "DELETE",
  });
}

export function logFill(
  medicationId: string,
  payload: {
    fill_date: string;
    cost_pkr?: number | null;
    quantity: number;
    days_supply: number;
    pharmacy_name?: string | null;
    notes?: string | null;
  }
) {
  return apiRequest<MedicationFill>(`/api/medications/${medicationId}/fills`, {
    method: "POST",
    body: {
      medication_id: medicationId,
      ...payload,
    },
  });
}

export function getFills(medicationId: string, page = 1, limit = 20) {
  return apiRequest<PagedResponse<MedicationFill>>(
    withQuery(`/api/medications/${medicationId}/fills`, { page, limit })
  );
}

export function getMedicationSummary() {
  return apiRequest<MedicationSummary>("/api/medications/summary");
}

export function getMedicationChart(months = 6) {
  return apiRequest<MedicationChart>(withQuery("/api/medications/chart", { months }));
}

export function getDueMedications(page = 1, limit = 20) {
  return apiRequest<PagedResponse<DueMedication>>(
    withQuery("/api/medications/due", { page, limit })
  );
}
