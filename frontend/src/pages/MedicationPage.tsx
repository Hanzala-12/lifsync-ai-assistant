import { FormEvent, useMemo, useState } from "react";
import { AlertTriangle, Pill, Plus } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { MobileCard } from "../components/ui/mobile-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/src/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatPKR, formatDatePK } from "@/lib/format";
import { MonthlySpendChart } from "@/src/components/charts/MonthlySpendChart";
import {
  useCreateMedication,
  useFills,
  useLogFill,
  useMedicationChart,
  useMedications,
  useMedicationSummary,
  useUpdateMedication,
} from "@/hooks/useMedications";
import { ApiError } from "@/lib/api";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background " +
  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  "focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

const FREQUENCY_OPTIONS = [
  { value: "once_daily", label: "Once daily" },
  { value: "twice_daily", label: "Twice daily" },
  { value: "three_times_daily", label: "Three times daily" },
  { value: "weekly", label: "Weekly" },
  { value: "as_needed", label: "As needed" },
  { value: "other", label: "Other" },
];



function getRefillStatusBadge(status: string) {
  if (status === "overdue") {
    return <Badge variant="destructive">Overdue</Badge>;
  }
  if (status === "due_soon") {
    return <Badge variant="secondary" className="bg-amber-500/15 text-amber-700 dark:text-amber-300">Due soon</Badge>;
  }
  if (status === "inactive") {
    return <Badge variant="outline">Inactive</Badge>;
  }
  return <Badge variant="secondary" className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">OK</Badge>;
}

function refillHint(daysUntil: number | null, status: string) {
  if (daysUntil == null) {
    return "No refill history yet";
  }
  if (status === "overdue") {
    return `Overdue by ${Math.abs(daysUntil)} day(s)`;
  }
  if (status === "due_soon") {
    return `Refill in ${daysUntil} day(s)`;
  }
  return `Refill in ${daysUntil} day(s)`;
}

function getMedicationSmartDefaults(name: string) {
  const normalized = name.toLowerCase();
  if (normalized.includes("insulin")) {
    return { frequency: "twice_daily", quantityPerFill: "14", daysSupply: "14" };
  }
  if (normalized.includes("antibiotic")) {
    return { frequency: "twice_daily", quantityPerFill: "14", daysSupply: "7" };
  }
  if (normalized.includes("vitamin")) {
    return { frequency: "once_daily", quantityPerFill: "30", daysSupply: "30" };
  }
  return { frequency: "once_daily", quantityPerFill: "30", daysSupply: "30" };
}

import { useIsMobile } from "../hooks/useIsMobile";

export function MedicationPage() {
  const isMobile = useIsMobile();
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addStep, setAddStep] = useState<1 | 2>(1);
  const [newMedicationId, setNewMedicationId] = useState<string | null>(null);
  const [fillModalOpen, setFillModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedMedicationId, setSelectedMedicationId] = useState<string | null>(null);
  const [fillsPage, setFillsPage] = useState(1);

  const [medForm, setMedForm] = useState({
    name: "",
    dosage: "",
    frequency: "once_daily",
    quantity_per_fill: "30",
    days_supply: "30",
    cost_per_fill_pkr: "",
    pharmacy_name: "",
    notes: "",
  });

  const [fillForm, setFillForm] = useState({
    fill_date: new Date().toISOString().slice(0, 10),
    quantity: "",
    days_supply: "",
    cost_pkr: "",
    pharmacy_name: "",
    notes: "",
  });

  const medicationsQuery = useMedications(1, 100, true);
  const summaryQuery = useMedicationSummary();
  const chartQuery = useMedicationChart();
  const selectedMedication = medicationsQuery.data.find((medication) => medication.id === selectedMedicationId) || null;
  const fillsQuery = useFills(selectedMedicationId, fillsPage, 20);

  const createMedicationMutation = useCreateMedication();
  const updateMedicationMutation = useUpdateMedication();
  const logFillMutation = useLogFill();

  const nextRefillPreview = useMemo(() => {
    const dateValue = fillForm.fill_date;
    const daysSupply = Number(fillForm.days_supply || 0);
    if (!dateValue || !Number.isFinite(daysSupply) || daysSupply <= 0) {
      return null;
    }
    const base = new Date(`${dateValue}T00:00:00`);
    base.setDate(base.getDate() + Math.max(0, daysSupply - 3));
    return formatDatePK(base);
  }, [fillForm.days_supply, fillForm.fill_date]);

  async function reloadAll() {
    await Promise.all([medicationsQuery.reload(), summaryQuery.reload(), chartQuery.reload()]);
  }

  function openAddMedicationModal() {
    resetAddFlow();
    setAddModalOpen(true);
  }

  function openLogRefillModal(medicationId: string) {
    const medication = medicationsQuery.data.find((item) => item.id === medicationId);
    if (!medication) {
      return;
    }
    setSelectedMedicationId(medicationId);
    setFillForm({
      fill_date: new Date().toISOString().slice(0, 10),
      quantity: String(medication.quantity_per_fill),
      days_supply: String(medication.days_supply),
      cost_pkr: medication.cost_per_fill_pkr != null ? String(medication.cost_per_fill_pkr) : "",
      pharmacy_name: medication.pharmacy_name || "",
      notes: "",
    });
    setFillModalOpen(true);
  }

  function openHistoryDrawer(medicationId: string) {
    setSelectedMedicationId(medicationId);
    setFillsPage(1);
    setHistoryOpen(true);
  }

  function resetAddFlow() {
    setAddStep(1);
    setNewMedicationId(null);
    setMedForm({
      name: "",
      dosage: "",
      frequency: "once_daily",
      quantity_per_fill: "30",
      days_supply: "30",
      cost_per_fill_pkr: "",
      pharmacy_name: "",
      notes: "",
    });
  }

  async function handleCreateMedicationStepOne(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const defaults = getMedicationSmartDefaults(medForm.name);
      const created = await createMedicationMutation.mutate({
        name: medForm.name,
        dosage: medForm.dosage,
        frequency: defaults.frequency,
        quantity_per_fill: Number(defaults.quantityPerFill),
        days_supply: Number(defaults.daysSupply),
        cost_per_fill_pkr: null,
        pharmacy_name: null,
        notes: null,
      });
      toast.success("Step 1 complete. Medication created.");
      setNewMedicationId(created.id);
      setAddStep(2);
      setMedForm({
        name: created.name,
        dosage: created.dosage,
        frequency: defaults.frequency,
        quantity_per_fill: defaults.quantityPerFill,
        days_supply: defaults.daysSupply,
        cost_per_fill_pkr: "",
        pharmacy_name: "",
        notes: "",
      });
      await reloadAll();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to add medication";
      toast.error(message);
    }
  }

  async function handleSaveMedicationStepTwo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newMedicationId) {
      return;
    }

    try {
      await updateMedicationMutation.mutate(newMedicationId, {
        frequency: medForm.frequency,
        quantity_per_fill: Number(medForm.quantity_per_fill),
        days_supply: Number(medForm.days_supply),
        cost_per_fill_pkr: medForm.cost_per_fill_pkr ? Number(medForm.cost_per_fill_pkr) : null,
        pharmacy_name: medForm.pharmacy_name || null,
        notes: medForm.notes || null,
      });
      toast.success("Step 2 saved. Medication details updated.");
      setAddModalOpen(false);
      resetAddFlow();
      await reloadAll();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save medication details";
      toast.error(message);
    }
  }

  async function handleLogFill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMedicationId) {
      toast.error("Select a medication first.");
      return;
    }

    try {
      await logFillMutation.mutate(selectedMedicationId, {
        fill_date: fillForm.fill_date,
        quantity: Number(fillForm.quantity),
        days_supply: Number(fillForm.days_supply),
        cost_pkr: fillForm.cost_pkr ? Number(fillForm.cost_pkr) : null,
        pharmacy_name: fillForm.pharmacy_name || null,
        notes: fillForm.notes || null,
      });
      toast.success("Refill logged.");
      setFillModalOpen(false);
      await reloadAll();
      await fillsQuery.reload();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to log refill";
      toast.error(message);
    }
  }

  const overdueCount = summaryQuery.data?.overdue_count || 0;
  const dueSoonCount = summaryQuery.data?.due_for_refill_count || 0;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Medication Tracker</h1>
          <p className="text-muted-foreground mt-1">Track prescriptions, refill schedules, and monthly medication costs.</p>
        </div>
        <Button onClick={openAddMedicationModal}>
          <Plus className="w-4 h-4 mr-2" /> Add medication
        </Button>
      </div>

      {overdueCount > 0 ? (
        <Card className="border-destructive/40 bg-destructive/5 border-border/60 shadow-sm">
          <CardContent className="pt-5 text-destructive flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{overdueCount} medication(s) are overdue for refill.</span>
          </CardContent>
        </Card>
      ) : dueSoonCount > 0 ? (
        <Card className="border-amber-400/40 bg-amber-50 dark:bg-amber-950/20 border-border/60 shadow-sm">
          <CardContent className="pt-5 text-amber-700 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{dueSoonCount} medication(s) need refill in the next 3 days.</span>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Active medications</p>
            <p className="text-2xl font-bold mt-1">{summaryQuery.data?.active_medications_count || 0}</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">This month spend</p>
            <p className="text-2xl font-bold mt-1">{formatPKR(summaryQuery.data?.spend_this_month_pkr)}</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Due for refill</p>
            <p className="text-2xl font-bold mt-1">{summaryQuery.data?.due_for_refill_count || 0}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {medicationsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading medications...</p>
        ) : medicationsQuery.data.length === 0 ? (
            <Card className="border-dashed shadow-sm border-border/60">
              <EmptyState
                icon={<Pill />}
                title="No medications added"
                description="Add a medication with its days supply and LifeSync will remind you when it's time to refill."
                  primaryCta={{ label: "Add medication", onClick: openAddMedicationModal }}
              />
            </Card>
          ) : (
          medicationsQuery.data.map((medication) => (
            <Card key={medication.id} className="border-border/50 shadow-sm">
              <CardContent className="pt-6 space-y-3">
                <div className="flex flex-col md:flex-row justify-between md:items-start gap-3">
                  <div>
                    <h3 className="text-lg font-semibold flex items-center gap-2">
                      <Pill className="w-4 h-4" /> {medication.name}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">{medication.dosage}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Badge variant="outline">{FREQUENCY_OPTIONS.find((item) => item.value === medication.frequency)?.label || medication.frequency}</Badge>
                      {getRefillStatusBadge(medication.refill_status)}
                    </div>
                  </div>
                  <div className="text-sm text-muted-foreground md:text-right">
                    <p>{refillHint(medication.days_until_refill, medication.refill_status)}</p>
                    <p>Last cost: <span className="font-medium text-foreground">{formatPKR(medication.cost_per_fill_pkr)}</span></p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => openLogRefillModal(medication.id)}>
                    Log refill
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openHistoryDrawer(medication.id)}>
                    View history
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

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

      <Dialog
        open={addModalOpen}
        onOpenChange={(open) => {
          setAddModalOpen(open);
          if (!open) {
            resetAddFlow();
          }
        }}
      >
        <DialogContent className="h-[100dvh] w-[100vw] max-w-none rounded-none overflow-y-auto sm:h-auto sm:max-w-md sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Add medication</DialogTitle>
            <DialogDescription>
              {addStep === 1
                ? "Step 1: enter 2 fields to create immediately."
                : "Step 2: expand and save optional details."}
            </DialogDescription>
          </DialogHeader>
          {addStep === 1 ? (
            <form className="space-y-3" onSubmit={handleCreateMedicationStepOne}>
              <div className="space-y-2">
                <label className="text-sm font-medium">Medication name (Step 1)</label>
                <Input value={medForm.name} onChange={(event) => setMedForm((prev) => ({ ...prev, name: event.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Dosage (Step 1)</label>
                <Input value={medForm.dosage} onChange={(event) => setMedForm((prev) => ({ ...prev, dosage: event.target.value }))} required />
              </div>
              <DialogFooter>
                <Button type="submit" disabled={createMedicationMutation.isLoading}>
                  Create medication (Step 1)
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3" onSubmit={handleSaveMedicationStepTwo}>
              <div className="space-y-2">
                <label className="text-sm font-medium">Frequency</label>
                <select className={selectClassName} value={medForm.frequency} onChange={(event) => setMedForm((prev) => ({ ...prev, frequency: event.target.value }))}>
                  {FREQUENCY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Quantity per fill</label>
                  <Input type="number" min="1" value={medForm.quantity_per_fill} onChange={(event) => setMedForm((prev) => ({ ...prev, quantity_per_fill: event.target.value }))} required />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Days supply</label>
                  <Input type="number" min="1" value={medForm.days_supply} onChange={(event) => setMedForm((prev) => ({ ...prev, days_supply: event.target.value }))} required />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Estimated cost (optional)</label>
                <Input type="number" min="0" step="0.01" value={medForm.cost_per_fill_pkr} onChange={(event) => setMedForm((prev) => ({ ...prev, cost_per_fill_pkr: event.target.value }))} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Pharmacy (optional)</label>
                <Input value={medForm.pharmacy_name} onChange={(event) => setMedForm((prev) => ({ ...prev, pharmacy_name: event.target.value }))} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Notes (optional)</label>
                <textarea className="min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={medForm.notes} onChange={(event) => setMedForm((prev) => ({ ...prev, notes: event.target.value }))} />
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => { setAddModalOpen(false); resetAddFlow(); }}>
                  Finish with defaults
                </Button>
                <Button type="submit" disabled={updateMedicationMutation.isLoading}>Save details (Step 2)</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={fillModalOpen} onOpenChange={setFillModalOpen}>
        <DialogContent className="h-[100dvh] w-[100vw] max-w-none rounded-none overflow-y-auto sm:h-auto sm:max-w-md sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Log refill</DialogTitle>
            <DialogDescription>
              {selectedMedication ? `${selectedMedication.name} (${selectedMedication.dosage})` : "Record refill details."}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={handleLogFill}>
            <div className="space-y-2">
              <label className="text-sm font-medium">Fill date</label>
              <Input type="date" value={fillForm.fill_date} onChange={(event) => setFillForm((prev) => ({ ...prev, fill_date: event.target.value }))} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Quantity</label>
                <Input type="number" min="1" value={fillForm.quantity} onChange={(event) => setFillForm((prev) => ({ ...prev, quantity: event.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Days supply</label>
                <Input type="number" min="1" value={fillForm.days_supply} onChange={(event) => setFillForm((prev) => ({ ...prev, days_supply: event.target.value }))} required />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Cost PKR (optional)</label>
              <Input type="number" min="0" step="0.01" value={fillForm.cost_pkr} onChange={(event) => setFillForm((prev) => ({ ...prev, cost_pkr: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Pharmacy</label>
              <Input value={fillForm.pharmacy_name} onChange={(event) => setFillForm((prev) => ({ ...prev, pharmacy_name: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Notes</label>
              <textarea className="min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={fillForm.notes} onChange={(event) => setFillForm((prev) => ({ ...prev, notes: event.target.value }))} />
            </div>
            <div className="text-xs text-muted-foreground">
              Next refill due: <span className="font-medium text-foreground">{nextRefillPreview || "-"}</span>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={logFillMutation.isLoading}>Save refill</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="right" className="sm:max-w-xl w-full">
          <SheetHeader>
            <SheetTitle>Fill history</SheetTitle>
            <SheetDescription>{selectedMedication ? `${selectedMedication.name} (${selectedMedication.dosage})` : "No medication selected"}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4 overflow-auto">
            {!selectedMedicationId ? (
              <p className="text-sm text-muted-foreground">Select a medication first.</p>
            ) : fillsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading history...</p>
            ) : fillsQuery.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">No refill history yet.</p>
            ) : (
              <>
                {isMobile ? (
                <div className="space-y-4">
                  {fillsQuery.data.map((fill) => (
                    <MobileCard key={fill.id} className="hover:bg-secondary/20 transition-colors space-y-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{formatDatePK(fill.fill_date)}</p>
                          <p className="text-xs text-muted-foreground mt-1">
                            Pharmacy: {fill.pharmacy_name || "-"}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-medium text-primary">
                            {formatPKR(fill.cost_pkr)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span>Qty: {fill.quantity}</span>
                        <span>Days: {fill.days_supply}</span>
                        <span className="ml-auto">Next: {formatDatePK(fill.next_refill_date)}</span>
                      </div>
                    </MobileCard>
                  ))}
                </div>
                ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-secondary/40 text-left">
                      <tr>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="px-4 py-3 font-medium">Qty</th>
                        <th className="px-4 py-3 font-medium">Days</th>
                        <th className="px-4 py-3 font-medium">Cost</th>
                        <th className="px-4 py-3 font-medium">Pharmacy</th>
                        <th className="px-4 py-3 font-medium">Next refill</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fillsQuery.data.map((fill) => (
                        <tr key={fill.id} className="border-t hover:bg-secondary/20">
                          <td className="px-4 py-3">{formatDatePK(fill.fill_date)}</td>
                          <td className="px-4 py-3">{fill.quantity}</td>
                          <td className="px-4 py-3">{fill.days_supply}</td>
                          <td className="px-4 py-3">{formatPKR(fill.cost_pkr)}</td>
                          <td className="px-4 py-3">{fill.pharmacy_name || "-"}</td>
                          <td className="px-4 py-3">{formatDatePK(fill.next_refill_date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                )}
              </>
            )}
          </div>
          <SheetFooter className="border-t">
            <div className="flex items-center justify-end gap-2 w-full">
              <Button variant="outline" size="sm" onClick={() => setFillsPage((prev) => Math.max(1, prev - 1))} disabled={fillsPage <= 1}>
                Previous
              </Button>
              <Badge variant="outline">Page {fillsQuery.pages ? fillsPage : 0} / {fillsQuery.pages}</Badge>
              <Button variant="outline" size="sm" onClick={() => setFillsPage((prev) => prev + 1)} disabled={fillsQuery.pages === 0 || fillsPage >= fillsQuery.pages}>
                Next
              </Button>
            </div>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}

