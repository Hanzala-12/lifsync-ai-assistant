import { FormEvent, useMemo, useState } from "react";
import { AlertTriangle, CarFront, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MonthlySpendChart } from "@/src/components/charts/MonthlySpendChart";
import { EfficiencyTrendChart } from "@/src/components/charts/EfficiencyTrendChart";
import { useAddFuelLog, useCreateVehicle, useEfficiencyTrend, useFuelChart, useFuelLogs, useFuelSummary, useUpdateVehicle, useVehicles } from "@/hooks/useFuel";
import { ApiError } from "@/lib/api";
import { formatCurrencyPKR, formatDatePK } from "@/lib/format";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background " +
  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  "focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function formatPKR(value: number | null | undefined) {
  return formatCurrencyPKR(value);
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

export function FuelPage() {
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>("all");
  const [logsPage, setLogsPage] = useState(1);
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleStep, setVehicleStep] = useState<1 | 2>(1);
  const [newVehicleId, setNewVehicleId] = useState<string | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);

  const [vehicleForm, setVehicleForm] = useState({
    name: "",
    fuel_type: "petrol" as "petrol" | "diesel" | "cng" | "electric",
    license_plate: "",
  });
  const [logForm, setLogForm] = useState({
    vehicle_id: "",
    log_date: new Date().toISOString().slice(0, 10),
    litres: "",
    amount_pkr: "",
    odometer_km: "",
    notes: "",
  });

  const vehiclesQuery = useVehicles(1, 100);
  const vehicles = vehiclesQuery.data;

  const activeVehicleId = useMemo(() => {
    if (selectedVehicleId !== "all") {
      return selectedVehicleId;
    }
    return vehicles[0]?.id || null;
  }, [selectedVehicleId, vehicles]);

  const summaryQuery = useFuelSummary(selectedVehicleId === "all" ? undefined : selectedVehicleId);
  const chartQuery = useFuelChart(selectedVehicleId === "all" ? undefined : selectedVehicleId);
  const logsQuery = useFuelLogs(activeVehicleId, logsPage, 20);
  const efficiencyQuery = useEfficiencyTrend(activeVehicleId);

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

  const showVehicleEmptyState = !vehiclesQuery.isLoading && vehicles.length === 0;

  async function reloadAll() {
    await Promise.all([
      vehiclesQuery.reload(),
      summaryQuery.reload(),
      chartQuery.reload(),
      logsQuery.reload(),
      efficiencyQuery.reload(),
    ]);
  }

  function resetVehicleFlow() {
    setVehicleStep(1);
    setNewVehicleId(null);
    setVehicleForm({
      name: "",
      fuel_type: "petrol",
      license_plate: "",
    });
  }

  function openVehicleModal() {
    resetVehicleFlow();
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

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Fuel Tracker</h1>
          <p className="text-muted-foreground mt-1">Track spend, efficiency, and monthly fuel trends per vehicle.</p>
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

      {summaryQuery.data?.anomaly_detected ? (
        <Card className="border-amber-400/50 bg-amber-50 dark:bg-amber-950/20">
          <CardContent className="pt-5 text-amber-700 dark:text-amber-400 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{summaryQuery.data.anomaly_message || "Fuel spending anomaly detected this month."}</span>
          </CardContent>
        </Card>
      ) : null}

      {showVehicleEmptyState ? (
        <Card className="border-dashed border-2 border-primary/30 bg-primary/5 shadow-sm">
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
            <Card className="border-border/50 shadow-sm">
              <CardContent className="pt-6">
                <p className="text-xs uppercase text-muted-foreground">This month spend</p>
                <p className="text-2xl font-bold mt-1">{formatPKR(summaryQuery.data?.total_spend_this_month)}</p>
              </CardContent>
            </Card>
            <Card className="border-border/50 shadow-sm">
              <CardContent className="pt-6">
                <p className="text-xs uppercase text-muted-foreground">Avg price per litre</p>
                <p className="text-2xl font-bold mt-1">{formatPKR(summaryQuery.data?.avg_price_per_litre_this_month)}</p>
              </CardContent>
            </Card>
            <Card className="border-border/50 shadow-sm">
              <CardContent className="pt-6">
                <p className="text-xs uppercase text-muted-foreground">Efficiency</p>
                <p className="text-2xl font-bold mt-1">{latestEfficiency ? `${latestEfficiency.toFixed(2)} km/L` : "N/A"}</p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border/50 shadow-sm">
            <CardContent className="pt-6 space-y-3">
              <label className="text-sm font-medium">Vehicle</label>
              <select
                className={selectClassName}
                value={selectedVehicleId}
                onChange={(event) => {
                  setSelectedVehicleId(event.target.value);
                  setLogsPage(1);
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

          <Card className="border-border/50 shadow-sm">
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

          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle>Efficiency trend</CardTitle>
            </CardHeader>
            <CardContent>
              {efficiencyQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading efficiency...</p>
              ) : (
                <EfficiencyTrendChart data={efficiencyQuery.data} />
              )}
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle>Fuel log history</CardTitle>
            </CardHeader>
            <CardContent>
              {!activeVehicleId ? (
                <p className="text-sm text-muted-foreground">Add a vehicle to start tracking fuel logs.</p>
              ) : logsQuery.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading logs...</p>
              ) : logsQuery.data.length === 0 ? (
                <p className="text-sm text-muted-foreground">No logs yet for the selected vehicle.</p>
              ) : (
                <>
                  <div className="space-y-2 md:hidden">
                    {logsQuery.data.map((log) => (
                      <div key={log.id} className="rounded-lg border p-3 bg-secondary/10 space-y-2 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-medium">{formatDatePK(log.log_date)}</span>
                          <span className="text-xs text-muted-foreground">{formatPKR(log.amount_pkr)}</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                          <span>Litres: {log.litres.toFixed(2)}</span>
                          <span>Price/L: {formatPKR(log.price_per_litre)}</span>
                          <span>Odometer: {log.odometer_km ?? "-"}</span>
                          <span>Efficiency: {log.efficiency_km_per_litre ? `${log.efficiency_km_per_litre.toFixed(2)} km/L` : "-"}</span>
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
    </div>
  );
}
