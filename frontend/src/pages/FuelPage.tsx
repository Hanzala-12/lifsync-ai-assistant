import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CarFront, Clock3, Droplets, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  deleteFuelLog,
  discardFuelPricesFetch,
  FuelFetchLogEntry,
  FuelFetchStep,
  FuelLog,
  FuelPriceCurrent,
  FuelPriceFetchResponse,
  FuelPriceHistoryEntry,
  getFuelPricesCurrent,
  getFuelPricesFetchLogs,
  getFuelPricesHistory,
  restoreFuelLog,
  runFuelPricesFetch,
  saveFuelPricesFetch,
} from "@/api/fuel";
import { MonthlySpendChart } from "@/src/components/charts/MonthlySpendChart";
import { EfficiencyTrendChart } from "@/src/components/charts/EfficiencyTrendChart";
import { useAuth } from "@/hooks/useAuth";
import { useAddFuelLog, useCreateVehicle, useEfficiencyHistory, useFuelChart, useFuelLogs, useFuelSummary, useUpdateVehicle, useVehicles } from "@/hooks/useFuel";
import { ApiError } from "@/lib/api";
import { formatCurrencyPKR, formatDatePK, formatDateTimePK } from "@/lib/format";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background " +
  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  "focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

type FuelPriceField =
  | "petrol_price"
  | "diesel_hsd_price"
  | "diesel_lsd_price"
  | "kerosene_price"
  | "lpg_price"
  | "cng_region_1_price"
  | "cng_region_2_price";

type FuelPriceChangeField =
  | "petrol_change"
  | "diesel_hsd_change"
  | "diesel_lsd_change"
  | "kerosene_change"
  | "lpg_change"
  | "cng_region_1_change"
  | "cng_region_2_change";

const fuelPriceMeta: Array<{
  key: FuelPriceField;
  changeKey: FuelPriceChangeField;
  label: string;
  shortLabel: string;
  unit: "L" | "Kg";
}> = [
  {
    key: "petrol_price",
    changeKey: "petrol_change",
    label: "Petrol",
    shortLabel: "Petrol",
    unit: "L",
  },
  {
    key: "diesel_hsd_price",
    changeKey: "diesel_hsd_change",
    label: "High Speed Diesel",
    shortLabel: "HSD",
    unit: "L",
  },
  {
    key: "diesel_lsd_price",
    changeKey: "diesel_lsd_change",
    label: "Light Speed Diesel",
    shortLabel: "LSD",
    unit: "L",
  },
  {
    key: "kerosene_price",
    changeKey: "kerosene_change",
    label: "Kerosene Oil",
    shortLabel: "Kerosene",
    unit: "L",
  },
  {
    key: "lpg_price",
    changeKey: "lpg_change",
    label: "LPG",
    shortLabel: "LPG",
    unit: "Kg",
  },
  {
    key: "cng_region_1_price",
    changeKey: "cng_region_1_change",
    label: "CNG Region I",
    shortLabel: "CNG R-I",
    unit: "Kg",
  },
  {
    key: "cng_region_2_price",
    changeKey: "cng_region_2_change",
    label: "CNG Region II",
    shortLabel: "CNG R-II",
    unit: "Kg",
  },
];

function formatPKR(value: number | null | undefined) {
  if (value == null) {
    return "-";
  }
  return formatCurrencyPKR(value);
}

function formatPriceWithUnit(value: number | null | undefined, unit: "L" | "Kg") {
  if (value == null) {
    return "-";
  }
  return `${formatCurrencyPKR(value)} / ${unit}`;
}

function suggestFuelTypeFromName(name: string): "petrol" | "diesel" | "cng" | "electric" {
  const normalized = name.toLowerCase();
  if (normalized.includes("ev") || normalized.includes("electric") || normalized.includes("tesla")) {
    return "electric";
  }
  if (normalized.includes("diesel")) {
    return "diesel";
  }
  if (normalized.includes("cng")) {
    return "cng";
  }
  return "petrol";
}

function formatChangeValue(value: number | null) {
  if (value == null) {
    return "-";
  }
  const prefix = value > 0 ? "+" : "";
  return `${prefix}${formatCurrencyPKR(value)}`;
}

function changeClassName(value: number | null) {
  if (value == null || value === 0) {
    return "text-muted-foreground";
  }
  return value > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400";
}

export function FuelPage() {
  const { user } = useAuth();
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("all");
  const [hasAutoSelectedVehicle, setHasAutoSelectedVehicle] = useState(false);
  const [logsPage, setLogsPage] = useState(1);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleStep, setVehicleStep] = useState<1 | 2>(1);
  const [newVehicleId, setNewVehicleId] = useState<string | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logActionInFlightId, setLogActionInFlightId] = useState<string | null>(null);

  const [fuelPricesCurrent, setFuelPricesCurrent] = useState<FuelPriceCurrent | null>(null);
  const [fuelPriceHistory, setFuelPriceHistory] = useState<FuelPriceHistoryEntry[]>([]);
  const [fuelPriceHistoryPage, setFuelPriceHistoryPage] = useState(1);
  const [fuelPriceHistoryHasMore, setFuelPriceHistoryHasMore] = useState(false);
  const [fuelPricesLoading, setFuelPricesLoading] = useState(true);
  const [fuelPricesError, setFuelPricesError] = useState<string | null>(null);

  const [calculatorFuelType, setCalculatorFuelType] = useState<FuelPriceField>("petrol_price");
  const [calculatorDistanceKm, setCalculatorDistanceKm] = useState("");
  const [calculatorMileageKmL, setCalculatorMileageKmL] = useState("");
  const [calculatorPricePerLitre, setCalculatorPricePerLitre] = useState("");

  const [adminFetchLoading, setAdminFetchLoading] = useState(false);
  const [adminFetchSteps, setAdminFetchSteps] = useState<FuelFetchStep[]>([]);
  const [pendingFetchResult, setPendingFetchResult] = useState<FuelPriceFetchResponse | null>(null);
  const [adminLogsOpen, setAdminLogsOpen] = useState(false);
  const [adminLogsLoading, setAdminLogsLoading] = useState(false);
  const [adminFetchLogs, setAdminFetchLogs] = useState<FuelFetchLogEntry[]>([]);
  const [pendingDecisionLoading, setPendingDecisionLoading] = useState<"save" | "discard" | null>(null);

  const [vehicleForm, setVehicleForm] = useState({
    name: "",
    fuel_type: "petrol" as "petrol" | "diesel" | "cng" | "electric",
    license_plate: "",
    monthly_budget_pkr: "",
    expected_mileage_kmpl: "",
    expected_distance_km: "",
  });
  const [logForm, setLogForm] = useState({
    vehicle_id: "",
    log_date: new Date().toISOString().slice(0, 10),
    litres: "",
    amount_pkr: "",
    odometer_km: "",
    notes: "",
  });

  const adminEmail = String(import.meta.env.VITE_ADMIN_EMAIL || "admin@lifesync.app").trim().toLowerCase();
  const isAdmin = (user?.email || "").trim().toLowerCase() === adminEmail;

  const vehiclesQuery = useVehicles(1, 100);
  const vehicles = vehiclesQuery.data;

  const isAllVehiclesSelected = selectedVehicleId === "all";
  const selectedVehicle = useMemo(
    () => vehicles.find((vehicle) => vehicle.id === selectedVehicleId) || null,
    [vehicles, selectedVehicleId],
  );
  const activeVehicleId = isAllVehiclesSelected ? null : selectedVehicleId;

  const summaryQuery = useFuelSummary(isAllVehiclesSelected ? undefined : selectedVehicleId);
  const chartQuery = useFuelChart(isAllVehiclesSelected ? undefined : selectedVehicleId);
  const logsQuery = useFuelLogs(activeVehicleId, logsPage, 20);
  const efficiencyQuery = useEfficiencyHistory(activeVehicleId);

  const createVehicleMutation = useCreateVehicle();
  const updateVehicleMutation = useUpdateVehicle();
  const addLogMutation = useAddFuelLog();

  const livePricePerLitre = useMemo(() => {
    const litres = Number(logForm.litres);
    const amount = Number(logForm.amount_pkr);
    if (litres > 0 && amount >= 0) {
      return amount / litres;
    }
    return 0;
  }, [logForm.amount_pkr, logForm.litres]);

  const latestEfficiency = useMemo(() => {
    const points = efficiencyQuery.data.filter((point) => point.avg_km_per_litre > 0);
    if (!points.length) {
      return null;
    }
    return points[points.length - 1].avg_km_per_litre;
  }, [efficiencyQuery.data]);

  const calculatorLitresNeeded = useMemo(() => {
    const distance = Number(calculatorDistanceKm);
    const mileage = Number(calculatorMileageKmL);
    if (!(distance > 0) || !(mileage > 0)) {
      return 0;
    }
    return distance / mileage;
  }, [calculatorDistanceKm, calculatorMileageKmL]);

  const calculatorEstimatedCost = useMemo(() => {
    const price = Number(calculatorPricePerLitre);
    if (!(calculatorLitresNeeded > 0) || !(price > 0)) {
      return 0;
    }
    return calculatorLitresNeeded * price;
  }, [calculatorLitresNeeded, calculatorPricePerLitre]);

  const calculatorFuelMeta = useMemo(
    () => fuelPriceMeta.find((item) => item.key === calculatorFuelType) || fuelPriceMeta[0],
    [calculatorFuelType],
  );

  const isInitialFuelLoad = vehiclesQuery.isLoading && vehicles.length === 0;
  const showVehicleEmptyState = !vehiclesQuery.isLoading && vehicles.length === 0;

  async function loadFuelPriceCurrent() {
    try {
      const payload = await getFuelPricesCurrent();
      setFuelPricesCurrent(payload);
      setFuelPricesError(null);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 404 || error.status === 503)) {
        setFuelPricesCurrent(null);
        setFuelPricesError(error.message);
        return;
      }
      throw error;
    }
  }

  async function loadFuelPriceHistoryPage(nextPage: number, append: boolean) {
    const payload = await getFuelPricesHistory(nextPage, 10);
    setFuelPriceHistory((previous) => (append ? [...previous, ...payload.items] : payload.items));
    setFuelPriceHistoryPage(payload.page);
    setFuelPriceHistoryHasMore(payload.has_more);
  }

  async function refreshFuelPrices() {
    setFuelPricesLoading(true);
    try {
      await Promise.all([loadFuelPriceCurrent(), loadFuelPriceHistoryPage(1, false)]);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load fuel prices";
      setFuelPricesError(message);
    } finally {
      setFuelPricesLoading(false);
    }
  }

  async function loadAdminFetchLogs() {
    if (!isAdmin) {
      return;
    }

    try {
      setAdminLogsLoading(true);
      const payload = await getFuelPricesFetchLogs(10);
      setAdminFetchLogs(payload);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load fetch logs";
      toast.error(message);
    } finally {
      setAdminLogsLoading(false);
    }
  }

  async function handleAdminFetchNow() {
    if (!isAdmin) {
      return;
    }

    try {
      setAdminFetchLoading(true);
      setPendingFetchResult(null);
      const result = await runFuelPricesFetch();
      setAdminFetchSteps(result.steps || []);

      if (result.status === "saved") {
        toast.success(result.message);
        await refreshFuelPrices();
      } else if (result.status === "pending_confirmation") {
        setPendingFetchResult(result);
        toast.warning(result.warning || result.message);
      } else {
        toast.error(result.message);
      }

      await loadAdminFetchLogs();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Fuel prices fetch failed";
      toast.error(message);
    } finally {
      setAdminFetchLoading(false);
    }
  }

  async function handleSavePendingFetch() {
    if (!pendingFetchResult?.log_id) {
      return;
    }

    try {
      setPendingDecisionLoading("save");
      const result = await saveFuelPricesFetch(pendingFetchResult.log_id);
      setAdminFetchSteps(result.steps || []);
      setPendingFetchResult(null);
      toast.success(result.message);
      await refreshFuelPrices();
      await loadAdminFetchLogs();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save pending prices";
      toast.error(message);
    } finally {
      setPendingDecisionLoading(null);
    }
  }

  async function handleDiscardPendingFetch() {
    if (!pendingFetchResult?.log_id) {
      return;
    }

    try {
      setPendingDecisionLoading("discard");
      const result = await discardFuelPricesFetch(pendingFetchResult.log_id);
      setAdminFetchSteps(result.steps || []);
      setPendingFetchResult(null);
      toast.success(result.message);
      await loadAdminFetchLogs();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to discard pending prices";
      toast.error(message);
    } finally {
      setPendingDecisionLoading(null);
    }
  }

  useEffect(() => {
    void refreshFuelPrices();
  }, []);

  useEffect(() => {
    if (!fuelPricesCurrent) {
      setCalculatorPricePerLitre("");
      return;
    }

    const value = fuelPricesCurrent[calculatorFuelType];
    setCalculatorPricePerLitre(value == null ? "" : String(value));
  }, [calculatorFuelType, fuelPricesCurrent]);

  useEffect(() => {
    if (!adminLogsOpen || !isAdmin) {
      return;
    }
    void loadAdminFetchLogs();
  }, [adminLogsOpen, isAdmin]);

  useEffect(() => {
    if (vehicles.length === 0) {
      setHasAutoSelectedVehicle(false);
      if (selectedVehicleId !== "all") {
        setSelectedVehicleId("all");
      }
      return;
    }

    const selectedExists = selectedVehicleId === "all" || vehicles.some((vehicle) => vehicle.id === selectedVehicleId);
    if (!selectedExists) {
      setSelectedVehicleId("all");
      setLogsPage(1);
      return;
    }

    if (!hasAutoSelectedVehicle && selectedVehicleId === "all") {
      setSelectedVehicleId(vehicles[0].id);
      setHasAutoSelectedVehicle(true);
      setLogsPage(1);
    }
  }, [vehicles, selectedVehicleId, hasAutoSelectedVehicle]);

  async function reloadAll() {
    await Promise.all([
      vehiclesQuery.reload(),
      summaryQuery.reload(),
      chartQuery.reload(),
      logsQuery.reload(),
      efficiencyQuery.reload(),
    ]);
  }

  function handleVehicleSelection(nextVehicleId: string) {
    setSelectedVehicleId(nextVehicleId);
    setLogsPage(1);

    const vehicle = vehicles.find(v => v.id === nextVehicleId);
    if (vehicle) {
      if (vehicle.expected_distance_km) setCalculatorDistanceKm(String(vehicle.expected_distance_km));
      if (vehicle.expected_mileage_kmpl) setCalculatorMileageKmL(String(vehicle.expected_mileage_kmpl));
    }
  }

  function resetVehicleFlow() {
    setVehicleStep(1);
    setNewVehicleId(null);
    setVehicleForm({
      name: "",
      fuel_type: "petrol",
      license_plate: "",
      monthly_budget_pkr: "",
      expected_mileage_kmpl: "",
      expected_distance_km: "",
    });
  }

  function openVehicleModal() {
    resetVehicleFlow();
    setVehicleModalOpen(true);
  }

  function openEditVehicleModal() {
    if (!selectedVehicle) return;
    setVehicleForm({
      name: selectedVehicle.name,
      fuel_type: selectedVehicle.fuel_type,
      license_plate: selectedVehicle.license_plate || "",
      monthly_budget_pkr: selectedVehicle.monthly_budget_pkr ? String(selectedVehicle.monthly_budget_pkr) : "",
      expected_distance_km: selectedVehicle.expected_distance_km ? String(selectedVehicle.expected_distance_km) : "",
      expected_mileage_kmpl: selectedVehicle.expected_mileage_kmpl ? String(selectedVehicle.expected_mileage_kmpl) : "",
    });
    setNewVehicleId(selectedVehicle.id);
    setVehicleStep(2);
    setVehicleModalOpen(true);
  }

  async function handleCreateVehicleStepOne(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const created = await createVehicleMutation.mutate({
        name: vehicleForm.name,
        fuel_type: vehicleForm.fuel_type,
        license_plate: null,
      });
      toast.success("Step 1 complete. Vehicle created.");
      setVehicleStep(2);
      setNewVehicleId(created.id);
      setSelectedVehicleId(created.id);
      setLogForm((prev) => ({ ...prev, vehicle_id: created.id }));
      await reloadAll();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to add vehicle";
      toast.error(message);
    }
  }

  async function handleSaveVehicleStepTwo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newVehicleId) {
      return;
    }

    try {
      await updateVehicleMutation.mutate(newVehicleId, {
        license_plate: vehicleForm.license_plate || null,
        monthly_budget_pkr: vehicleForm.monthly_budget_pkr ? Number(vehicleForm.monthly_budget_pkr) : null,
        expected_distance_km: vehicleForm.expected_distance_km ? Number(vehicleForm.expected_distance_km) : null,
        expected_mileage_kmpl: vehicleForm.expected_mileage_kmpl ? Number(vehicleForm.expected_mileage_kmpl) : null,
      });
      toast.success("Step 2 saved. Vehicle details updated.");
      setVehicleModalOpen(false);
      resetVehicleFlow();
      await reloadAll();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save vehicle details";
      toast.error(message);
    }
  }

  async function handleAddLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const vehicleId = logForm.vehicle_id || activeVehicleId;
    if (!vehicleId) {
      toast.error("Select a vehicle first.");
      return;
    }

    const litres = Number(logForm.litres);
    const amount = Number(logForm.amount_pkr);
    if (!(litres > 0) || amount < 0) {
      toast.error("Enter valid litres and amount.");
      return;
    }

    try {
      await addLogMutation.mutate(vehicleId, {
        log_date: logForm.log_date,
        litres,
        amount_pkr: amount,
        odometer_km: logForm.odometer_km ? Number(logForm.odometer_km) : null,
        notes: logForm.notes || null,
      });
      toast.success("Fuel log added.");
      setLogModalOpen(false);
      setLogForm((prev) => ({
        ...prev,
        vehicle_id: vehicleId,
        log_date: new Date().toISOString().slice(0, 10),
        litres: "",
        amount_pkr: "",
        odometer_km: "",
        notes: "",
      }));
      await reloadAll();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to add fuel log";
      toast.error(message);
    }
  }

  async function handleDeleteLog(log: FuelLog) {
    const confirmed = window.confirm("Delete this fuel log? You can undo for 5 seconds.");
    if (!confirmed) {
      return;
    }

    try {
      setLogActionInFlightId(log.id);
      await deleteFuelLog(log.vehicle_id, log.id);
      await reloadAll();

      toast.success("Fuel log deleted", {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            void (async () => {
              try {
                setLogActionInFlightId(log.id);
                await restoreFuelLog(log.vehicle_id, log.id);
                await reloadAll();
                toast.success("Fuel log restored");
              } catch (error) {
                const message = error instanceof ApiError ? error.message : "Failed to restore fuel log";
                toast.error(message);
              } finally {
                setLogActionInFlightId((current) => (current === log.id ? null : current));
              }
            })();
          },
        },
      });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete fuel log";
      toast.error(message);
    } finally {
      setLogActionInFlightId((current) => (current === log.id ? null : current));
    }
  }

  async function handleLoadMorePriceHistory() {
    const nextPage = fuelPriceHistoryPage + 1;
    try {
      await loadFuelPriceHistoryPage(nextPage, true);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load more history";
      toast.error(message);
    }
  }

  if (isInitialFuelLoad) {
    return <div className="text-sm text-muted-foreground">Loading fuel tracker...</div>;
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Fuel Prices & Tracker</h1>
          <p className="text-muted-foreground mt-1">Live Pakistan fuel prices plus personal vehicle spend and efficiency tracking.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={openVehicleModal}>
            <Plus className="w-4 h-4 mr-2" /> Add vehicle
          </Button>
          <Button onClick={() => setLogModalOpen(true)} disabled={!vehicles.length}>
            <Plus className="w-4 h-4 mr-2" /> Add log
          </Button>
        </div>
      </div>

      <Card className="border-border/50 shadow-sm bg-gradient-to-r from-primary/10 via-background to-background border-border/60">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-lg inline-flex items-center gap-2">
              <Droplets className="w-5 h-5" /> Current Fuel Prices (Pakistan)
            </CardTitle>
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <Button size="sm" variant="outline" onClick={handleAdminFetchNow} disabled={adminFetchLoading}>
                  {adminFetchLoading ? "Fetching..." : "Fetch Latest"}
                </Button>
              ) : null}
              <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-700 border-none">
                Live
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {fuelPricesLoading ? (
            <p className="text-sm text-muted-foreground">Loading latest fuel prices...</p>
          ) : fuelPricesCurrent ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                {fuelPriceMeta.map((meta) => {
                  const value = fuelPricesCurrent[meta.key];
                  return (
                    <div key={meta.key} className="rounded-lg border bg-background px-4 py-3">
                      <p className="text-xs uppercase text-muted-foreground">{meta.label}</p>
                      <p className="mt-1 text-2xl font-semibold">{formatPriceWithUnit(value, meta.unit)}</p>
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <Badge variant="outline">Effective: {formatDatePK(fuelPricesCurrent.revision_date)}</Badge>
                <Badge variant="outline">Next revision: {formatDatePK(fuelPricesCurrent.next_revision_date)}</Badge>
                <span className="inline-flex items-center gap-1">
                  <Clock3 className="w-3.5 h-3.5" /> Updated {formatDateTimePK(fuelPricesCurrent.fetched_at)}
                </span>
                <span>Source: {fuelPricesCurrent.source_name}</span>
                {fuelPricesCurrent.source_url ? (
                  <a
                    href={fuelPricesCurrent.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    View source
                  </a>
                ) : null}
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{fuelPricesError || "Fuel prices are not available yet."}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void refreshFuelPrices()}>
                  Retry now
                </Button>
                {isAdmin ? (
                  <Button size="sm" onClick={handleAdminFetchNow} disabled={adminFetchLoading}>
                    {adminFetchLoading ? "Fetching..." : "Fetch now"}
                  </Button>
                ) : null}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/50 shadow-sm border-border/60">
        <CardHeader>
          <CardTitle>Monthly Fuel Cost Calculator</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Fuel type</label>
              <select
                className={selectClassName}
                value={calculatorFuelType}
                onChange={(event) => setCalculatorFuelType(event.target.value as FuelPriceField)}
              >
                {fuelPriceMeta.map((meta) => (
                  <option key={meta.key} value={meta.key}>{meta.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Distance / month (km)</label>
              <Input
                type="number"
                min="0"
                step="1"
                value={calculatorDistanceKm}
                onChange={(event) => setCalculatorDistanceKm(event.target.value)}
                placeholder="1200"
              />
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Mileage (km/{calculatorFuelMeta.unit})</label>
              <Input
                type="number"
                min="0"
                step="0.1"
                value={calculatorMileageKmL}
                onChange={(event) => setCalculatorMileageKmL(event.target.value)}
                placeholder="12"
              />
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Price per {calculatorFuelMeta.unit === "L" ? "litre" : "kg"} (PKR)</label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={calculatorPricePerLitre}
                onChange={(event) => setCalculatorPricePerLitre(event.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border bg-secondary/20 px-4 py-3">
              <p className="text-xs uppercase text-muted-foreground">Estimated quantity</p>
              <p className="text-xl font-semibold mt-1">{calculatorLitresNeeded > 0 ? calculatorLitresNeeded.toFixed(2) : "0.00"} {calculatorFuelMeta.unit}</p>
            </div>
            <div className="rounded-lg border bg-secondary/20 px-4 py-3">
              <p className="text-xs uppercase text-muted-foreground">Estimated monthly cost</p>
              <p className="text-xl font-semibold mt-1">{formatPKR(calculatorEstimatedCost)}</p>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Formula: ({calculatorDistanceKm || "0"} km / {calculatorMileageKmL || "0"} km/{calculatorFuelMeta.unit}) x {formatPKR(Number(calculatorPricePerLitre) || 0)} = {formatPKR(calculatorEstimatedCost)}
          </p>
        </CardContent>
      </Card>

      {isAdmin ? (
        <Card className="border-border/50 border-dashed shadow-sm border-border/60">
          <CardHeader>
            <CardTitle className="inline-flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" /> Admin Fetch Controls
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button onClick={handleAdminFetchNow} disabled={adminFetchLoading}>
                {adminFetchLoading ? "Fetching..." : "Fetch latest prices now"}
              </Button>
              <Button variant="outline" onClick={() => setAdminLogsOpen(true)}>
                View last 10 logs
              </Button>
            </div>

            {pendingFetchResult ? (
              <div className="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/20 dark:text-amber-300">
                <p className="font-medium">Sanity check warning</p>
                <p className="mt-1 text-sm">{pendingFetchResult.warning || pendingFetchResult.message}</p>
                <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-1 text-xs">
                  {fuelPriceMeta.map((meta) => (
                    <span key={`pending-${meta.key}`}>{meta.shortLabel}: {formatPriceWithUnit(pendingFetchResult[meta.key], meta.unit)}</span>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" onClick={handleSavePendingFetch} disabled={pendingDecisionLoading !== null}>
                    {pendingDecisionLoading === "save" ? "Saving..." : "Save anyway"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={handleDiscardPendingFetch} disabled={pendingDecisionLoading !== null}>
                    {pendingDecisionLoading === "discard" ? "Discarding..." : "Discard"}
                  </Button>
                </div>
              </div>
            ) : null}

            {adminFetchSteps.length > 0 ? (
              <div className="rounded-lg border bg-secondary/20 p-3 text-sm space-y-1">
                {adminFetchSteps.map((step, index) => (
                  <div key={`${step.source}-${index}`} className="flex items-start justify-between gap-2">
                    <span className="font-medium">{step.source}</span>
                    <span className="text-xs uppercase text-muted-foreground">{step.status}</span>
                    <span className="flex-1 text-muted-foreground">{step.message}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {summaryQuery.data?.anomaly_detected ? (
        <Card className="border-amber-400/50 bg-amber-50 dark:bg-amber-950/20 border-border/60 shadow-sm">
          <CardContent className="pt-5 text-amber-700 dark:text-amber-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{summaryQuery.data.anomaly_message || "Fuel spending anomaly detected this month."}</span>
          </CardContent>
        </Card>
      ) : null}

      {showVehicleEmptyState ? (
        <Card className="border-dashed border-2 border-primary/30 bg-primary/5 shadow-sm border-border/60">
          <CardContent className="pt-8 pb-8">
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <CarFront className="w-5 h-5" />
              </div>
              <h2 className="text-lg font-semibold">No vehicles yet</h2>
              <p className="text-sm text-muted-foreground max-w-md">
                Add your first vehicle to start tracking fill-ups, fuel spend, and efficiency trends.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button onClick={openVehicleModal}>
                  <Plus className="w-4 h-4 mr-2" /> Add first vehicle
                </Button>
                <Button variant="outline" asChild>
                  <Link to="/upload">Upload fuel receipt</Link>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="border-border/50 shadow-sm border-border/60">
              <CardContent className="pt-6">
                <p className="text-xs uppercase text-muted-foreground">This month spend</p>
                <p className="text-2xl font-bold mt-1">{formatPKR(summaryQuery.data?.total_spend_this_month)}</p>
              </CardContent>
            </Card>
            <Card className="border-border/50 shadow-sm border-border/60">
              <CardContent className="pt-6">
                <p className="text-xs uppercase text-muted-foreground">Avg price per litre</p>
                <p className="text-2xl font-bold mt-1">{formatPKR(summaryQuery.data?.avg_price_per_litre_this_month)}</p>
              </CardContent>
            </Card>
            <Card className="border-border/50 shadow-sm border-border/60">
              <CardContent className="pt-6">
                <p className="text-xs uppercase text-muted-foreground">Efficiency</p>
                <p className="text-2xl font-bold mt-1">{latestEfficiency ? `${latestEfficiency.toFixed(2)} km/L` : "N/A"}</p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/50 shadow-sm border-border/60">
            <CardContent className="pt-6 space-y-3">
              <label className="text-sm font-medium">Vehicle quick picker</label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={isAllVehiclesSelected ? "default" : "outline"}
                  onClick={() => handleVehicleSelection("all")}
                >
                  All vehicles
                </Button>
                {vehicles.map((vehicle) => (
                  <Button
                    key={`chip-${vehicle.id}`}
                    type="button"
                    size="sm"
                    variant={selectedVehicleId === vehicle.id ? "default" : "outline"}
                    onClick={() => handleVehicleSelection(vehicle.id)}
                  >
                    {vehicle.name}
                  </Button>
                ))}
              </div>

              <label className="text-sm font-medium">Vehicle dropdown</label>
              <select
                className={selectClassName}
                value={selectedVehicleId}
                onChange={(event) => {
                  handleVehicleSelection(event.target.value);
                }}
              >
                <option value="all">All vehicles</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.name} ({vehicle.fuel_type})
                  </option>
                ))}
              </select>
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm border-border/60">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle>{selectedVehicle ? `${selectedVehicle.name} snapshot` : "All vehicles snapshot"}</CardTitle>
              {selectedVehicle ? (
                <Button size="sm" variant="outline" onClick={openEditVehicleModal}>
                  Edit vehicle
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {selectedVehicle ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Fuel type</p>
                    <p className="text-sm font-semibold mt-1 capitalize">{selectedVehicle.fuel_type}</p>
                  </div>
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Plate</p>
                    <p className="text-sm font-semibold mt-1">{selectedVehicle.license_plate || "Not set"}</p>
                  </div>
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Total logs</p>
                    <p className="text-sm font-semibold mt-1">{selectedVehicle.total_logs}</p>
                  </div>
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Avg monthly spend</p>
                    <p className="text-sm font-semibold mt-1">{formatPKR(selectedVehicle.avg_monthly_spend)}</p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Vehicles</p>
                    <p className="text-sm font-semibold mt-1">{vehicles.length}</p>
                  </div>
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Selection</p>
                    <p className="text-sm font-semibold mt-1">All vehicles</p>
                  </div>
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Total logs</p>
                    <p className="text-sm font-semibold mt-1">{vehicles.reduce((sum, vehicle) => sum + vehicle.total_logs, 0)}</p>
                  </div>
                  <div className="rounded-lg border bg-secondary/20 px-3 py-2">
                    <p className="text-xs uppercase text-muted-foreground">Tracked types</p>
                    <p className="text-sm font-semibold mt-1">{Array.from(new Set(vehicles.map((vehicle) => vehicle.fuel_type))).join(", ") || "-"}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm border-border/60">
            <CardHeader>
              <CardTitle>6-month spend trend</CardTitle>
            </CardHeader>
            <CardContent>
              {chartQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading chart...</p>
              ) : (
                <MonthlySpendChart labels={chartQuery.data?.labels || []} datasets={chartQuery.data?.datasets || []} />
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm border-border/60">
            <CardHeader className="pb-2">
              <CardTitle>Fuel efficiency over time</CardTitle>
              <p className="text-sm text-muted-foreground">km per litre, calculated between fill-ups</p>
            </CardHeader>
            <CardContent>
              {!activeVehicleId ? (
                <p className="text-sm text-muted-foreground">Select a specific vehicle to view efficiency trend.</p>
              ) : efficiencyQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading efficiency...</p>
              ) : (
                <EfficiencyTrendChart data={efficiencyQuery.data || []} />
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm border-border/60">
            <CardHeader>
              <CardTitle>Fuel log history</CardTitle>
            </CardHeader>
            <CardContent>
              {!activeVehicleId ? (
                <p className="text-sm text-muted-foreground">Select a specific vehicle to view detailed fuel logs.</p>
              ) : logsQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading logs...</p>
              ) : logsQuery.data.length === 0 ? (
                  <EmptyState
                    icon={<Droplets />}
                    title="No fill-ups logged yet"
                    description="Log your first fill-up to start tracking fuel costs and efficiency over time."
                    ctaLabel="Log first fill-up"
                    onCta={() => setLogModalOpen(true)}
                  />
                ) : (
                <>
                  <div className="md:hidden">
                    {logsQuery.data.map((log) => (
                      <div key={log.id} className="p-4 space-y-3 border-b border-border/50 last:border-0 text-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium truncate">{formatDatePK(log.log_date)}</p>
                            <p className="text-xs text-muted-foreground mt-1">Odometer: {log.odometer_km ?? "-"}</p>
                          </div>
                          <span className="inline-flex items-center gap-1.5 font-medium shrink-0">
                            {formatPKR(log.amount_pkr)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground bg-secondary/10 p-2 rounded">
                          <div>
                            <span className="block font-medium text-foreground">Litres</span>
                            {log.litres.toFixed(2)}
                          </div>
                          <div>
                            <span className="block font-medium text-foreground">Price/L</span>
                            {formatPKR(log.price_per_litre)}
                          </div>
                          <div className="col-span-2">
                            <span className="block font-medium text-foreground">Efficiency</span>
                            {log.efficiency_km_per_litre ? `${log.efficiency_km_per_litre.toFixed(2)} km/L` : "-"}
                          </div>
                        </div>
                        <div className="pt-2 flex justify-end">
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            className="h-8"
                            onClick={() => handleDeleteLog(log)}
                            disabled={logActionInFlightId === log.id}
                          >
                            <Trash2 className="w-4 h-4 mr-2" /> Delete
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <thead className="bg-secondary/40 text-left">
                        <tr>
                          <th className="px-4 py-3 font-medium">Date</th>
                          <th className="px-4 py-3 font-medium">Litres</th>
                          <th className="px-4 py-3 font-medium">Amount</th>
                          <th className="px-4 py-3 font-medium">Price/L</th>
                          <th className="px-4 py-3 font-medium">Odometer</th>
                          <th className="px-4 py-3 font-medium">Efficiency</th>
                          <th className="px-4 py-3 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {logsQuery.data.map((log) => (
                          <tr key={log.id} className="border-t hover:bg-secondary/20">
                            <td className="px-4 py-3">{formatDatePK(log.log_date)}</td>
                            <td className="px-4 py-3">{log.litres.toFixed(2)}</td>
                            <td className="px-4 py-3">{formatPKR(log.amount_pkr)}</td>
                            <td className="px-4 py-3">{formatPKR(log.price_per_litre)}</td>
                            <td className="px-4 py-3">{log.odometer_km ?? "-"}</td>
                            <td className="px-4 py-3">{log.efficiency_km_per_litre ? `${log.efficiency_km_per_litre.toFixed(2)} km/L` : "-"}</td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteLog(log)}
                                disabled={logActionInFlightId === log.id}
                              >
                                <Trash2 className="w-4 h-4 mr-2" /> Delete
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex items-center justify-end gap-2 mt-3">
                    <Button variant="outline" size="sm" onClick={() => setLogsPage((prev) => Math.max(1, prev - 1))} disabled={logsPage <= 1}>
                      Previous
                    </Button>
                    <Badge variant="outline">Page {logsQuery.pages ? logsPage : 0} / {logsQuery.pages}</Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setLogsPage((prev) => prev + 1)}
                      disabled={logsQuery.pages === 0 || logsPage >= logsQuery.pages}
                    >
                      Next
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog
        open={vehicleModalOpen}
        onOpenChange={(open) => {
          setVehicleModalOpen(open);
          if (!open) {
            resetVehicleFlow();
          }
        }}
      >
        <DialogContent className="h-[100dvh] w-[100vw] max-w-none rounded-none overflow-y-auto sm:h-auto sm:max-w-md sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Add vehicle</DialogTitle>
            <DialogDescription>
              {vehicleStep === 1
                ? "Step 1: enter 2 fields to create immediately."
                : "Step 2: expand and save optional details."}
            </DialogDescription>
          </DialogHeader>
          {vehicleStep === 1 ? (
            <form className="space-y-3" onSubmit={handleCreateVehicleStepOne}>
              <div className="space-y-2">
                <label className="text-sm font-medium">Vehicle name (Step 1)</label>
                <Input
                  value={vehicleForm.name}
                  onChange={(event) =>
                    setVehicleForm((prev) => ({
                      ...prev,
                      name: event.target.value,
                      fuel_type: suggestFuelTypeFromName(event.target.value),
                    }))
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Fuel type (Step 1)</label>
                <select
                  className={selectClassName}
                  value={vehicleForm.fuel_type}
                  onChange={(event) =>
                    setVehicleForm((prev) => ({ ...prev, fuel_type: event.target.value as "petrol" | "diesel" | "cng" | "electric" }))
                  }
                >
                  <option value="petrol">Petrol</option>
                  <option value="diesel">Diesel</option>
                  <option value="cng">CNG</option>
                  <option value="electric">Electric</option>
                </select>
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createVehicleMutation.isLoading}>
                  <CarFront className="w-4 h-4 mr-2" />
                  Create vehicle (Step 1)
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3" onSubmit={handleSaveVehicleStepTwo}>
              <div className="space-y-2">
                <label className="text-sm font-medium">License plate (optional)</label>
                <Input value={vehicleForm.license_plate} onChange={(event) => setVehicleForm((prev) => ({ ...prev, license_plate: event.target.value }))} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Monthly Fuel Budget (PKR) (optional)</label>
                <Input type="number" step="0.01" min="0" value={vehicleForm.monthly_budget_pkr} onChange={(event) => setVehicleForm((prev) => ({ ...prev, monthly_budget_pkr: event.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Expected Distance (km/mo) (optional)</label>
                  <Input type="number" step="1" min="0" value={vehicleForm.expected_distance_km} onChange={(event) => setVehicleForm((prev) => ({ ...prev, expected_distance_km: event.target.value }))} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Expected Mileage (km/L) (optional)</label>
                  <Input type="number" step="0.1" min="0" value={vehicleForm.expected_mileage_kmpl} onChange={(event) => setVehicleForm((prev) => ({ ...prev, expected_mileage_kmpl: event.target.value }))} />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => { setVehicleModalOpen(false); resetVehicleFlow(); }}>
                  Finish with defaults
                </Button>
                <Button type="submit" disabled={updateVehicleMutation.isLoading}>
                  Save details (Step 2)
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={logModalOpen} onOpenChange={setLogModalOpen}>
        <DialogContent className="h-[100dvh] w-[100vw] max-w-none rounded-none overflow-y-auto sm:h-auto sm:max-w-md sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Add fuel log</DialogTitle>
            <DialogDescription>Enter your latest fill-up details.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={handleAddLog}>
            <div className="space-y-2">
              <label className="text-sm font-medium">Vehicle</label>
              <select
                className={selectClassName}
                value={logForm.vehicle_id || activeVehicleId || ""}
                onChange={(event) => setLogForm((prev) => ({ ...prev, vehicle_id: event.target.value }))}
                required
              >
                <option value="">Select vehicle</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Date</label>
              <Input type="date" value={logForm.log_date} onChange={(event) => setLogForm((prev) => ({ ...prev, log_date: event.target.value }))} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Litres</label>
                <Input type="number" min="0" step="0.01" value={logForm.litres} onChange={(event) => setLogForm((prev) => ({ ...prev, litres: event.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Amount (PKR)</label>
                <Input type="number" min="0" step="0.01" value={logForm.amount_pkr} onChange={(event) => setLogForm((prev) => ({ ...prev, amount_pkr: event.target.value }))} required />
              </div>
            </div>
            <div className="text-xs text-muted-foreground">
              Live price per litre: <span className="font-medium text-foreground">{formatPKR(livePricePerLitre)}</span>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Odometer (optional)</label>
              <Input type="number" min="0" step="0.1" value={logForm.odometer_km} onChange={(event) => setLogForm((prev) => ({ ...prev, odometer_km: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Notes (optional)</label>
              <textarea
                className="min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={logForm.notes}
                onChange={(event) => setLogForm((prev) => ({ ...prev, notes: event.target.value }))}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={addLogMutation.isLoading}>
                Save fuel log
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={adminLogsOpen} onOpenChange={setAdminLogsOpen}>
        <DialogContent className="h-[100dvh] w-[100vw] max-w-none rounded-none overflow-y-auto sm:h-auto sm:max-w-2xl sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Fuel Fetch Logs</DialogTitle>
            <DialogDescription>Latest 10 fetch attempts (manual and scheduled).</DialogDescription>
          </DialogHeader>

          {adminLogsLoading ? (
            <p className="text-sm text-muted-foreground">Loading logs...</p>
          ) : adminFetchLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No fetch logs yet.</p>
          ) : (
            <div className="space-y-2">
              {adminFetchLogs.map((log) => (
                <div key={log.id} className="rounded-lg border p-3 bg-secondary/10 text-sm space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{log.status}</span>
                      <Badge variant="outline">{log.triggered_by}</Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">{formatDateTimePK(log.created_at)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    <span className="mr-3">Source: {log.source_name || "-"}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {fuelPriceMeta.map((meta) => (
                      <span key={`${log.id}-${meta.key}`}>{meta.shortLabel}: {formatPriceWithUnit(log[meta.key], meta.unit)}</span>
                    ))}
                  </div>
                  {log.warning_text ? <p className="text-xs text-amber-700 dark:text-amber-400">{log.warning_text}</p> : null}
                  {log.details.length > 0 ? (
                    <div className="pt-1 text-xs text-muted-foreground space-y-0.5">
                      {log.details.map((step, index) => (
                        <p key={`${log.id}-${step.source}-${index}`}>{step.source}: {step.status} - {step.message}</p>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
