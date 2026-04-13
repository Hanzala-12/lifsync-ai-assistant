import { useCallback, useEffect, useState } from "react";

import {
  createMedication,
  deleteMedication,
  getDueMedications,
  getFills,
  getMedicationChart,
  getMedicationSummary,
  getMedications,
  logFill,
  Medication,
  MedicationChart,
  MedicationFill,
  MedicationSummary,
  updateMedication,
} from "@/api/medication";

export function useMedications(page = 1, limit = 20, includeInactive = false) {
  const [data, setData] = useState<Medication[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getMedications(page, limit, includeInactive);
      setData(response.data);
      setTotal(response.total);
      setPages(response.pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load medications");
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, includeInactive]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, total, pages, isLoading, error, reload };
}

export function useFills(medicationId: string | null, page = 1, limit = 20) {
  const [data, setData] = useState<MedicationFill[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!medicationId) {
      setData([]);
      setTotal(0);
      setPages(0);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const response = await getFills(medicationId, page, limit);
      setData(response.data);
      setTotal(response.total);
      setPages(response.pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load fill history");
    } finally {
      setIsLoading(false);
    }
  }, [medicationId, page, limit]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, total, pages, isLoading, error, reload };
}

export function useMedicationSummary() {
  const [data, setData] = useState<MedicationSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getMedicationSummary();
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load medication summary");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, isLoading, error, reload };
}

export function useMedicationChart() {
  const [data, setData] = useState<MedicationChart | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getMedicationChart();
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load medication chart");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, isLoading, error, reload };
}

export function useDueMedications(page = 1, limit = 20) {
  const [data, setData] = useState<Array<{ medication_id: string; name: string; dosage: string; next_refill_date: string; days_until_refill: number }>>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const response = await getDueMedications(page, limit);
      setData(response.data);
      setTotal(response.total);
      setPages(response.pages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load due medications");
    } finally {
      setIsLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, total, pages, isLoading, error, reload };
}

export function useCreateMedication() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(
    async (payload: {
      name: string;
      dosage: string;
      frequency: string;
      quantity_per_fill: number;
      days_supply: number;
      cost_per_fill_pkr?: number | null;
      pharmacy_name?: string | null;
      notes?: string | null;
    }) => {
      setIsLoading(true);
      try {
        return await createMedication(payload);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return { mutate, isLoading };
}

export function useUpdateMedication() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(
    async (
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
    ) => {
      setIsLoading(true);
      try {
        return await updateMedication(medicationId, payload);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return { mutate, isLoading };
}

export function useDeleteMedication() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(async (medicationId: string) => {
    setIsLoading(true);
    try {
      await deleteMedication(medicationId);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { mutate, isLoading };
}

export function useLogFill() {
  const [isLoading, setIsLoading] = useState(false);

  const mutate = useCallback(
    async (
      medicationId: string,
      payload: {
        fill_date: string;
        cost_pkr?: number | null;
        quantity: number;
        days_supply: number;
        pharmacy_name?: string | null;
        notes?: string | null;
      }
    ) => {
      setIsLoading(true);
      try {
        return await logFill(medicationId, payload);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  return { mutate, isLoading };
}
