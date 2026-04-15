import { apiRequest, withQuery } from "@/lib/api";

export type Vehicle = {
  id: string;
  user_id: string;
  name: string;
  fuel_type: "petrol" | "diesel" | "cng" | "electric";
  license_plate: string | null;
  monthly_budget_pkr: number | null;
  expected_mileage_kmpl: number | null;
  expected_distance_km: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  total_logs: number;
  last_log_date: string | null;
  avg_monthly_spend: number | null;
};

export type FuelLog = {
  id: string;
  vehicle_id: string;
  user_id: string;
  log_date: string;
  litres: number;
  amount_pkr: number;
  odometer_km: number | null;
  price_per_litre: number;
  notes: string | null;
  created_at: string;
  efficiency_km_per_litre: number | null;
};

export type FuelSummary = {
  total_spend_this_month: number;
  total_litres_this_month: number;
  avg_price_per_litre_this_month: number;
  spend_vs_last_month_pct: number;
  anomaly_detected: boolean;
  anomaly_message: string | null;
};

export type FuelChart = {
  labels: string[];
  datasets: Array<{ label: string; data: number[]; vehicle_id: string }>;
};

export type EfficiencyPoint = {
  month: string;
  avg_km_per_litre: number;
};

export type FuelEfficiencyHistoryPoint = {
  date: string;
  km_per_litre: number;
  fill_up_id: string;
  flagged: boolean;
};

export type FuelPriceCurrent = {
  petrol_price: number | null;
  diesel_hsd_price: number | null;
  diesel_lsd_price: number | null;
  kerosene_price: number | null;
  lpg_price: number | null;
  cng_region_1_price: number | null;
  cng_region_2_price: number | null;
  revision_date: string;
  source_name: string;
  source_url: string | null;
  fetched_at: string;
  next_revision_date: string;
};

export type FuelPriceHistoryEntry = {
  id: string;
  revision_date: string;
  petrol_price: number | null;
  diesel_hsd_price: number | null;
  diesel_lsd_price: number | null;
  kerosene_price: number | null;
  lpg_price: number | null;
  cng_region_1_price: number | null;
  cng_region_2_price: number | null;
  petrol_change: number | null;
  diesel_hsd_change: number | null;
  diesel_lsd_change: number | null;
  kerosene_change: number | null;
  lpg_change: number | null;
  cng_region_1_change: number | null;
  cng_region_2_change: number | null;
  source_name: string;
  triggered_by: string;
  fetched_at: string;
};

export type FuelPriceHistoryResponse = {
  items: FuelPriceHistoryEntry[];
  page: number;
  limit: number;
  total: number;
  has_more: boolean;
};

export type FuelFetchStep = {
  source: string;
  status: "started" | "success" | "failed" | "skipped";
  message: string;
};

export type FuelPriceFetchResponse = {
  status: "saved" | "pending_confirmation" | "failed" | "discarded";
  message: string;
  log_id: string | null;
  revision_date: string | null;
  petrol_price: number | null;
  diesel_hsd_price: number | null;
  diesel_lsd_price: number | null;
  kerosene_price: number | null;
  lpg_price: number | null;
  cng_region_1_price: number | null;
  cng_region_2_price: number | null;
  petrol_change: number | null;
  diesel_hsd_change: number | null;
  diesel_lsd_change: number | null;
  kerosene_change: number | null;
  lpg_change: number | null;
  cng_region_1_change: number | null;
  cng_region_2_change: number | null;
  source_name: string | null;
  source_url: string | null;
  warning: string | null;
  steps: FuelFetchStep[];
  current: FuelPriceCurrent | null;
};

export type FuelFetchLogEntry = {
  id: string;
  triggered_by: string;
  status: string;
  source_name: string | null;
  source_url: string | null;
  revision_date: string | null;
  petrol_price: number | null;
  diesel_hsd_price: number | null;
  diesel_lsd_price: number | null;
  kerosene_price: number | null;
  lpg_price: number | null;
  cng_region_1_price: number | null;
  cng_region_2_price: number | null;
  petrol_change: number | null;
  diesel_hsd_change: number | null;
  diesel_lsd_change: number | null;
  kerosene_change: number | null;
  lpg_change: number | null;
  cng_region_1_change: number | null;
  cng_region_2_change: number | null;
  warning_text: string | null;
  requires_confirmation: boolean;
  details: FuelFetchStep[];
  created_at: string;
};

export type PagedResponse<T> = {
  data: T[];
  total: number;
  page: number;
  pages: number;
};

export function getVehicles(page = 1, limit = 20) {
  return apiRequest<PagedResponse<Vehicle>>(withQuery("/api/fuel/vehicles", { page, limit }));
}

export function createVehicle(payload: {
  name: string;
  fuel_type: "petrol" | "diesel" | "cng" | "electric";
  license_plate?: string | null;
}) {
  return apiRequest<Vehicle>("/api/fuel/vehicles", {
    method: "POST",
    body: payload,
  });
}

export function updateVehicle(
  vehicleId: string,
  payload: Partial<{
    name: string;
    fuel_type: "petrol" | "diesel" | "cng" | "electric";
    license_plate: string | null;
    monthly_budget_pkr: number | null;
    expected_mileage_kmpl: number | null;
    expected_distance_km: number | null;
    is_active: boolean;
  }>
) {
  return apiRequest<Vehicle>(`/api/fuel/vehicles/${vehicleId}`, {
    method: "PATCH",
    body: payload,
  });
}

export function deleteVehicle(vehicleId: string) {
  return apiRequest<void>(`/api/fuel/vehicles/${vehicleId}`, {
    method: "DELETE",
  });
}

export function addFuelLog(
  vehicleId: string,
  payload: {
    log_date: string;
    litres: number;
    amount_pkr: number;
    odometer_km?: number | null;
    notes?: string | null;
  }
) {
  return apiRequest<FuelLog>(`/api/fuel/vehicles/${vehicleId}/logs`, {
    method: "POST",
    body: {
      vehicle_id: vehicleId,
      ...payload,
    },
  });
}

export function getFuelLogs(vehicleId: string, page = 1, limit = 20) {
  return apiRequest<PagedResponse<FuelLog>>(
    withQuery(`/api/fuel/vehicles/${vehicleId}/logs`, { page, limit })
  );
}

export function deleteFuelLog(vehicleId: string, logId: string) {
  return apiRequest<FuelLog>(`/api/fuel/vehicles/${vehicleId}/logs/${logId}`, {
    method: "DELETE",
  });
}

export function restoreFuelLog(vehicleId: string, logId: string) {
  return apiRequest<FuelLog>(`/api/fuel/vehicles/${vehicleId}/logs/${logId}/restore`, {
    method: "PATCH",
  });
}

export function getFuelSummary(vehicleId?: string) {
  const path = vehicleId ? `/api/fuel/summary/${vehicleId}` : "/api/fuel/summary";
  return apiRequest<FuelSummary>(path);
}

export function getFuelChart(vehicleId?: string, months = 6) {
  const path = vehicleId ? `/api/fuel/chart/${vehicleId}` : "/api/fuel/chart";
  return apiRequest<FuelChart>(withQuery(path, { months }));
}

export function getEfficiencyHistory(vehicleId?: string) {
  const query = vehicleId ? `?vehicle_id=${vehicleId}` : "";
  return apiRequest<FuelEfficiencyHistoryPoint[]>(`/api/fuel/efficiency${query}`);
}

export function getEfficiencyTrend(vehicleId: string, months = 6) {
  return apiRequest<EfficiencyPoint[]>(
    withQuery(`/api/fuel/efficiency/${vehicleId}`, { months })
  );
}

export function getFuelPricesCurrent() {
  return apiRequest<FuelPriceCurrent>("/api/fuel/prices/current");
}

export function getFuelPricesHistory(page = 1, limit = 10) {
  return apiRequest<FuelPriceHistoryResponse>(withQuery("/api/fuel/prices/history", { page, limit }));
}

export function runFuelPricesFetch() {
  return apiRequest<FuelPriceFetchResponse>("/api/fuel/prices/fetch", {
    method: "POST",
  });
}

export function saveFuelPricesFetch(logId: string) {
  return apiRequest<FuelPriceFetchResponse>(`/api/fuel/prices/fetch/${logId}/save`, {
    method: "POST",
  });
}

export function discardFuelPricesFetch(logId: string) {
  return apiRequest<FuelPriceFetchResponse>(`/api/fuel/prices/fetch/${logId}/discard`, {
    method: "POST",
  });
}

export function getFuelPricesFetchLogs(limit = 10) {
  return apiRequest<FuelFetchLogEntry[]>(withQuery("/api/fuel/prices/fetch/logs", { limit }));
}
