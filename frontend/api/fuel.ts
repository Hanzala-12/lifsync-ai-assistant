import { apiRequest, withQuery } from "@/lib/api";

export type Vehicle = {
  id: string;
  user_id: string;
  name: string;
  fuel_type: "petrol" | "diesel" | "cng" | "electric";
  license_plate: string | null;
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

export function getFuelSummary(vehicleId?: string) {
  const path = vehicleId ? `/api/fuel/summary/${vehicleId}` : "/api/fuel/summary";
  return apiRequest<FuelSummary>(path);
}

export function getFuelChart(vehicleId?: string, months = 6) {
  const path = vehicleId ? `/api/fuel/chart/${vehicleId}` : "/api/fuel/chart";
  return apiRequest<FuelChart>(withQuery(path, { months }));
}

export function getEfficiencyTrend(vehicleId: string, months = 6) {
  return apiRequest<EfficiencyPoint[]>(
    withQuery(`/api/fuel/efficiency/${vehicleId}`, { months })
  );
}
