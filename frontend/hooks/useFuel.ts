import { useCallback, useEffect, useState } from "react";

import {
  addFuelLog,
  createVehicle,
  deleteVehicle,
  FuelChart,
  FuelLog,
  FuelSummary,
  getEfficiencyTrend,
  getEfficiencyHistory,
  getFuelChart,
  getFuelLogs,
  getFuelSummary,
  getVehicles,
  updateVehicle,
  Vehicle,
} from "@/api/fuel";

export function useVehicles(page = 1, limit = 20) {
  const [data, setData] = useState<Vehicle[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getVehicles(page, limit);
      setData(response.data);
      setTotal(response.total);
      setPages(response.pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load vehicles");
    } finally {
      setIsLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, total, pages, isLoading, error, reload };
}

export function useFuelLogs(vehicleId: string | null, page = 1, limit = 20) {
  const [data, setData] = useState<FuelLog[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!vehicleId) {
      setData([]);
      setTotal(0);
      setPages(0);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const response = await getFuelLogs(vehicleId, page, limit);
      setData(response.data);
      setTotal(response.total);
      setPages(response.pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fuel logs");
    } finally {
      setIsLoading(false);
    }
  }, [vehicleId, page, limit]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, total, pages, isLoading, error, reload };
}

export function useFuelSummary(vehicleId?: string) {
  const [data, setData] = useState<FuelSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getFuelSummary(vehicleId);
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fuel summary");
    } finally {
      setIsLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, isLoading, error, reload };
}

export function useFuelChart(vehicleId?: string) {
  const [data, setData] = useState<FuelChart | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getFuelChart(vehicleId);
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fuel chart");
    } finally {
      setIsLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, isLoading, error, reload };
}

export function useEfficiencyHistory(vehicleId?: string | null) {
  const [data, setData] = useState<Array<{ date: string; km_per_litre: number; fill_up_id: string; flagged: boolean }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getEfficiencyHistory(vehicleId || undefined);
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load efficiency history");
    } finally {
      setIsLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, isLoading, error, reload };
}

export function useEfficiencyTrend(vehicleId: string | null) {
  const [data, setData] = useState<Array<{ month: string; avg_km_per_litre: number }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!vehicleId) {
      setData([]);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const response = await getEfficiencyTrend(vehicleId);
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load efficiency trend");
    } finally {
      setIsLoading(false);
    }
  }, [vehicleId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, isLoading, error, reload };
}

export function useCreateVehicle() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(
    async (payload: { name: string; fuel_type: "petrol" | "diesel" | "cng" | "electric"; license_plate?: string | null }) => {
      setIsLoading(true);
      try {
        return await createVehicle(payload);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return { mutate, isLoading };
}

export function useUpdateVehicle() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(
    async (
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
    ) => {
      setIsLoading(true);
      try {
        return await updateVehicle(vehicleId, payload);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return { mutate, isLoading };
}

export function useDeleteVehicle() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(async (vehicleId: string) => {
    setIsLoading(true);
    try {
      await deleteVehicle(vehicleId);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { mutate, isLoading };
}

export function useAddFuelLog() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(
    async (
      vehicleId: string,
      payload: {
        log_date: string;
        litres: number;
        amount_pkr: number;
        odometer_km?: number | null;
        notes?: string | null;
      }
    ) => {
      setIsLoading(true);
      try {
        return await addFuelLog(vehicleId, payload);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return { mutate, isLoading };
}
