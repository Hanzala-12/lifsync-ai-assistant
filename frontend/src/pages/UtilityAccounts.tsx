import { FormEvent, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Droplets,
  ExternalLink,
  Eye,
  Flame,
  Loader2,
  Plus,
  RefreshCcw,
  Trash2,
  Wifi,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { formatCurrencyPKR, formatDatePK, formatDateTimePK } from "@/lib/format";
import {
  createUtilityAccount,
  deleteUtilityAccount,
  downloadUtilityBillPdf,
  downloadUtilityOriginalBillPdf,
  fetchUtilityNow,
  getUtilityAnalytics,
  getUtilityTaxonomy,
  listUtilityAccounts,
  markUtilityBillPaid,
  restoreUtilityAccount,
  UtilityAccount,
  UtilityAnalytics,
  UtilityTaxonomy,
  updateUtilityAccount,
} from "@/lib/services";

const iconMap: Record<string, ComponentType<{ className?: string }>> = {
  zap: Zap,
  flame: Flame,
  wifi: Wifi,
  droplets: Droplets,
};

const categoryOrder = ["Electricity", "Gas", "Internet", "Water"];
const providerCycleDefaults: Record<string, "monthly" | "bimonthly" | "quarterly"> = {
  IESCO: "bimonthly",
};

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background " +
  "placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
  "focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

type AccountFormState = {
  reference_number: string;
  nickname: string;
  property_label: string;
  billing_cycle: "monthly" | "bimonthly" | "quarterly";
  budget_limit: string;
  split_count: string;
};

const initialFormState: AccountFormState = {
  reference_number: "",
  nickname: "",
  property_label: "",
  billing_cycle: "monthly",
  budget_limit: "",
  split_count: "1",
};

function toCurrency(value: number | null | undefined) {
  if (value == null) {
    return "N/A";
  }
  return formatCurrencyPKR(value);
}

function getDueDateLabel(dueDate: string | null) {
  if (!dueDate) {
    return "No due date";
  }
  return formatDatePK(dueDate);
}

function getDateTimeLabel(value: string | null) {
  if (!value) {
    return "Not checked yet";
  }
  return formatDateTimePK(value);
}

function getBillSignature(account: UtilityAccount) {
  const bill = account.latest_bill;
  if (!bill) {
    return "";
  }

  return `${bill.id}|${bill.billing_month_key}|${bill.payable_amount ?? ""}|${bill.due_date ?? ""}`;
}

function triggerBrowserNotification(title: string, body: string) {
  if (!("Notification" in window)) {
    return;
  }

  if (Notification.permission !== "granted") {
    return;
  }

  try {
    new Notification(title, { body });
  } catch {
    // Ignore local notification failures in unsupported browsers/contexts.
  }
}

export function UtilityAccounts() {
  const [isLoading, setIsLoading] = useState(true);
  const [taxonomy, setTaxonomy] = useState<UtilityTaxonomy["taxonomy"]>({});
  const [accounts, setAccounts] = useState<UtilityAccount[]>([]);
  const [analytics, setAnalytics] = useState<UtilityAnalytics | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [markingBillId, setMarkingBillId] = useState<string | null>(null);
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, { amount: string; paidAt: string }>>({});
  const [downloadingOriginalPdfBillId, setDownloadingOriginalPdfBillId] = useState<string | null>(null);
  const [downloadingSnapshotBillId, setDownloadingSnapshotBillId] = useState<string | null>(null);
  const [viewingAccountId, setViewingAccountId] = useState<string | null>(null);
  const addAccountFormRef = useRef<HTMLDivElement | null>(null);

  const [selectedProvider, setSelectedProvider] = useState("");
  const [pendingAccountId, setPendingAccountId] = useState<string | null>(null);
  const [form, setForm] = useState<AccountFormState>(initialFormState);

  const markPaidMutation = useMutation<
    { success: boolean },
    unknown,
    { billId: string; amount: string; paidAt: string },
    { previousAccounts: UtilityAccount[] }
  >({
    mutationFn: async ({ billId, amount, paidAt }) => {
      return markUtilityBillPaid(billId, {
        paid_amount_pkr: amount ? Number(amount) : undefined,
        paid_at: paidAt ? `${paidAt}T00:00:00Z` : undefined,
      });
    },
    onMutate: ({ billId, amount, paidAt }) => {
      const optimisticPaidAt = paidAt ? `${paidAt}T00:00:00Z` : new Date().toISOString();
      const optimisticAmount = amount ? Number(amount) : null;

      setMarkingBillId(billId);
      setAccounts((prev) =>
        prev.map((account) => {
          if (!account.latest_bill || account.latest_bill.id !== billId) {
            return account;
          }
          return {
            ...account,
            latest_bill: {
              ...account.latest_bill,
              bill_status: "paid",
              paid_at: optimisticPaidAt,
              paid_amount_pkr: optimisticAmount ?? account.latest_bill.payable_amount,
            },
          };
        })
      );
      window.dispatchEvent(new CustomEvent("lifesync:outstanding-updated", { detail: { delta: -1 } }));
      return { previousAccounts: accounts };
    },
    onError: (error, _variables, context) => {
      if (context?.previousAccounts) {
        setAccounts(context.previousAccounts);
      }
      window.dispatchEvent(new CustomEvent("lifesync:outstanding-updated", { detail: { delta: 1 } }));
      const message = error instanceof ApiError ? error.message : "Failed to update bill";
      toast.error(message);
    },
    onSuccess: async (_result, variables) => {
      closeMarkPaidDraft(variables.billId);
      toast.success("Bill marked as paid.");
      await refreshAccountsAndAnalytics();
    },
    onSettled: () => {
      setMarkingBillId(null);
    },
  });

  const seenBillsRef = useRef<Record<string, string>>({});
  const initializedBillMapRef = useRef(false);

  const viewingAccount = useMemo(() => accounts.find((account) => account.id === viewingAccountId) || null, [accounts, viewingAccountId]);
  const viewingBill = viewingAccount?.latest_bill || null;
  const pendingAccount = useMemo(() => accounts.find((account) => account.id === pendingAccountId) || null, [accounts, pendingAccountId]);

  const groupedAccounts = useMemo(() => {
    const grouped: Record<string, UtilityAccount[]> = {};
    for (const account of accounts) {
      if (!grouped[account.category]) {
        grouped[account.category] = [];
      }
      grouped[account.category].push(account);
    }
    return grouped;
  }, [accounts]);

  const paidAccounts = useMemo(
    () => accounts.filter((account) => account.latest_bill?.bill_status === "paid"),
    [accounts]
  );

  const categories = useMemo(() => {
    const known = categoryOrder.filter((category) => taxonomy[category] || groupedAccounts[category]?.length);
    const remaining = Object.keys(taxonomy)
      .filter((category) => !known.includes(category))
      .sort();

    for (const existingCategory of Object.keys(groupedAccounts)) {
      if (!known.includes(existingCategory) && !remaining.includes(existingCategory)) {
        remaining.push(existingCategory);
      }
    }

    return [...known, ...remaining];
  }, [taxonomy, groupedAccounts]);

  const providerOptions = useMemo(() => {
    const flattened: Array<{ id: string; name: string; region: string; category: string }> = [];
    for (const [categoryName, categoryData] of Object.entries(taxonomy)) {
      for (const provider of categoryData.providers || []) {
        flattened.push({ ...provider, category: categoryName });
      }
    }
    return flattened.sort((a, b) => a.name.localeCompare(b.name));
  }, [taxonomy]);

  const upcomingDueTotal = useMemo(() => {
    return (analytics?.upcoming_due || []).reduce((sum, due) => sum + (due.amount || 0), 0);
  }, [analytics]);

  const clusteredTotal = useMemo(() => {
    return (analytics?.clustered_due_dates || []).reduce((sum, cluster) => sum + (cluster.total || 0), 0);
  }, [analytics]);

  function announceBillArrivals(nextAccounts: UtilityAccount[], detectArrivals: boolean) {
    const nextMap: Record<string, string> = {};
    const arrivals: Array<{ account: UtilityAccount; billId: string }> = [];

    for (const account of nextAccounts) {
      const signature = getBillSignature(account);
      nextMap[account.id] = signature;

      if (!detectArrivals || !initializedBillMapRef.current || !signature || !account.latest_bill) {
        continue;
      }

      const previousSignature = seenBillsRef.current[account.id] || "";
      if (previousSignature !== signature) {
        arrivals.push({ account, billId: account.latest_bill.id });
      }
    }

    seenBillsRef.current = nextMap;
    if (!initializedBillMapRef.current) {
      initializedBillMapRef.current = true;
      return;
    }

    if (!detectArrivals || arrivals.length === 0) {
      return;
    }

    const uniqueArrivals = new Map<string, UtilityAccount>();
    for (const arrival of arrivals) {
      uniqueArrivals.set(arrival.billId, arrival.account);
    }

    for (const account of uniqueArrivals.values()) {
      const bill = account.latest_bill;
      if (!bill) {
        continue;
      }

      const label = account.nickname || account.provider_name;
      const body = `${label}: ${toCurrency(bill.payable_amount)} for ${bill.billing_month}`;
      toast.success(`New bill arrived. ${body}`);
      triggerBrowserNotification("New utility bill arrived", body);
    }
  }

  async function loadFullState() {
    try {
      setIsLoading(true);
      const [taxonomyResponse, accountsResponse, analyticsResponse] = await Promise.all([
        getUtilityTaxonomy(),
        listUtilityAccounts(),
        getUtilityAnalytics(),
      ]);
      const nextAccounts = accountsResponse.items || [];
      setTaxonomy(taxonomyResponse.taxonomy || {});
      setAccounts(nextAccounts);
      setAnalytics(analyticsResponse);
      announceBillArrivals(nextAccounts, false);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load utility data";
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }

  async function refreshAccountsAndAnalytics(options?: { detectArrivals?: boolean; silentError?: boolean }) {
    const detectArrivals = options?.detectArrivals ?? false;
    const silentError = options?.silentError ?? false;

    try {
      const [accountsResponse, analyticsResponse] = await Promise.all([listUtilityAccounts(), getUtilityAnalytics()]);
      const nextAccounts = accountsResponse.items || [];
      setAccounts(nextAccounts);
      announceBillArrivals(nextAccounts, detectArrivals);
      setAnalytics(analyticsResponse);
    } catch (error) {
      if (!silentError) {
        const message = error instanceof ApiError ? error.message : "Failed to refresh utility data";
        toast.error(message);
      }
      throw error;
    }
  }

  useEffect(() => {
    loadFullState();
  }, []);

  useEffect(() => {
    setForm((prev) => {
      if (!selectedProvider) {
        return prev;
      }
      return {
        ...prev,
        billing_cycle: providerCycleDefaults[selectedProvider] || "monthly",
      };
    });
  }, [selectedProvider]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      refreshAccountsAndAnalytics({ detectArrivals: true, silentError: true }).catch(() => {
        // Polling errors are intentionally suppressed to avoid noisy toasts.
      });
    }, 60000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  async function handleCreateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const provider = providerOptions.find((entry) => entry.id === selectedProvider);
    if (!provider || !form.reference_number.trim()) {
      toast.error("Select a provider and enter a reference number.");
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        category: provider.category,
        provider_id: selectedProvider,
        reference_number: form.reference_number.trim(),
        nickname: null,
        property_label: null,
        billing_cycle: form.billing_cycle,
        budget_limit: null,
        split_count: 1,
      };

      const response = await createUtilityAccount(payload);
      if ("status" in response) {
        toast.success(response.message || "Step 1 complete. Account created.");
      } else {
        toast.success("Step 1 complete. Account created.");
      }

      await refreshAccountsAndAnalytics();
      const created = accounts
        .filter(
          (account) =>
            account.provider_id === provider.id &&
            account.reference_number.trim() === form.reference_number.trim()
        )
        .sort((a, b) => b.id.localeCompare(a.id))[0];

      if (created) {
        setPendingAccountId(created.id);
      } else {
        const refreshed = await listUtilityAccounts();
        const fallback = (refreshed.items || [])
          .filter(
            (account) =>
              account.provider_id === provider.id &&
              account.reference_number.trim() === form.reference_number.trim()
          )
          .sort((a, b) => b.id.localeCompare(a.id))[0];
        setPendingAccountId(fallback?.id || null);
      }
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save utility account";
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSaveStepTwoDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingAccountId) {
      return;
    }

    try {
      setIsSubmitting(true);
      await updateUtilityAccount(pendingAccountId, {
        nickname: form.nickname.trim() || null,
        property_label: form.property_label.trim() || null,
        billing_cycle: form.billing_cycle,
        budget_limit: form.budget_limit ? Number(form.budget_limit) : null,
        split_count: Number(form.split_count || 1),
      });
      toast.success("Step 2 saved. Account details updated.");
      setPendingAccountId(null);
      setSelectedProvider("");
      setForm(initialFormState);
      await refreshAccountsAndAnalytics();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save account details";
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  function scrollToAddAccountForm() {
    addAccountFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleFetchNow(accountId: string) {
    try {
      setRefreshingId(accountId);
      const response = await fetchUtilityNow(accountId);
      if (response.success) {
        toast.success(response.new_bill ? "New bill found." : "Latest bill refreshed.");
      } else {
        toast.error(response.error || "Failed to fetch bill.");
      }
      await refreshAccountsAndAnalytics();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to fetch latest bill";
      toast.error(message);
    } finally {
      setRefreshingId(null);
    }
  }

  async function handleDeleteAccount(accountId: string) {
    const confirmed = window.confirm("Delete this utility account?");
    if (!confirmed) {
      return;
    }

    try {
      setDeletingId(accountId);
      await deleteUtilityAccount(accountId);
      setAccounts((prev) => prev.filter((account) => account.id !== accountId));
      if (viewingAccountId === accountId) {
        setViewingAccountId(null);
      }
      toast.success("Account removed.", {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            void (async () => {
              try {
                await restoreUtilityAccount(accountId);
                toast.success("Account restored.");
                await refreshAccountsAndAnalytics();
              } catch (error) {
                const message = error instanceof ApiError ? error.message : "Failed to restore account";
                toast.error(message);
              }
            })();
          },
        },
      });
      await refreshAccountsAndAnalytics();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to delete account";
      toast.error(message);
    } finally {
      setDeletingId(null);
    }
  }

  function openMarkPaidDraft(billId: string, defaultAmount: number | null) {
    const today = new Date().toISOString().slice(0, 10);
    setPaymentDrafts((prev) => ({
      ...prev,
      [billId]: {
        amount: defaultAmount != null ? String(Math.round(defaultAmount)) : "",
        paidAt: today,
      },
    }));
  }

  function closeMarkPaidDraft(billId: string) {
    setPaymentDrafts((prev) => {
      const next = { ...prev };
      delete next[billId];
      return next;
    });
  }

  function handleMarkBillPaid(billId: string, amount: string, paidAt: string) {
    markPaidMutation.mutate({ billId, amount, paidAt });
  }

  function handleOpenOriginalBill(account: UtilityAccount) {
    const bill = account.latest_bill;
    if (!bill) {
      toast.error("No bill available yet.");
      return;
    }

    if (!bill.bill_source_url) {
      toast.error("Original provider page URL is not available yet. Please fetch again.");
      return;
    }

    window.open(bill.bill_source_url, "_blank", "noopener,noreferrer");
  }

  async function handleDownloadOriginalPdf(account: UtilityAccount) {
    const bill = account.latest_bill;
    if (!bill) {
      toast.error("No bill available to download yet.");
      return;
    }

    try {
      setDownloadingOriginalPdfBillId(bill.id);
      const blob = await downloadUtilityOriginalBillPdf(bill.id);
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${account.provider_id}_${account.reference_number}_${bill.billing_month_key}_original.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
      toast.success("Original provider bill PDF downloaded.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to download original provider bill PDF";
      toast.error(message);
    } finally {
      setDownloadingOriginalPdfBillId(null);
    }
  }

  async function handleDownloadBillPdf(account: UtilityAccount) {
    const bill = account.latest_bill;
    if (!bill) {
      toast.error("No bill available to download yet.");
      return;
    }

    try {
      setDownloadingSnapshotBillId(bill.id);
      const blob = await downloadUtilityBillPdf(bill.id);
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${account.provider_id}_${account.reference_number}_${bill.billing_month_key}_snapshot.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
      toast.success("Snapshot PDF downloaded.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to download snapshot PDF";
      toast.error(message);
    } finally {
      setDownloadingSnapshotBillId(null);
    }
  }

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading utility accounts...</div>;
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Utility Accounts</h1>
          <p className="text-muted-foreground mt-1">Manage your recurring bills and utility providers. Accounts auto-refresh every minute while this tab is open.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="border-border/50 shadow-sm">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Total this month</p>
            <p className="text-2xl font-bold mt-1">{toCurrency(analytics?.total_this_month)}</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Overdue bills</p>
            <p className="text-2xl font-bold mt-1">{analytics?.bills_overdue || 0}</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Upcoming (7 days)</p>
            <p className="text-2xl font-bold mt-1">{toCurrency(upcomingDueTotal)}</p>
            <p className="text-xs text-muted-foreground mt-1">{analytics?.upcoming_due?.length || 0} bill(s)</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Due-date clusters</p>
            <p className="text-2xl font-bold mt-1">{analytics?.clustered_due_dates?.length || 0}</p>
            <p className="text-xs text-muted-foreground mt-1">{toCurrency(clusteredTotal)} impacted</p>
          </CardContent>
        </Card>
      </div>

      <div ref={addAccountFormRef}>
        <Card className="border-border/50 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="w-4 h-4" /> Add Utility Account
            </CardTitle>
            <CardDescription>
              Step 1: provider + reference creates account immediately. Step 2: expand inline for optional details.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 md:grid-cols-2" onSubmit={handleCreateAccount}>
              <div className="space-y-2">
                <label className="text-sm font-medium">Provider (Step 1)</label>
                <select
                  className={selectClassName}
                  value={selectedProvider}
                  onChange={(event) => setSelectedProvider(event.target.value)}
                >
                  <option value="">Select provider</option>
                  {providerOptions.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name} ({provider.category})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Reference Number (Step 1)</label>
                <Input
                  value={form.reference_number}
                  onChange={(event) => setForm((prev) => ({ ...prev, reference_number: event.target.value }))}
                  placeholder="As shown on your utility bill"
                  required
                />
                {selectedProvider === "IESCO" ? (
                  <p className="text-xs text-muted-foreground">Smart default: IESCO billing cycle is set to bi-monthly.</p>
                ) : null}
              </div>

              <div className="md:col-span-2 flex justify-end">
                <Button type="submit" disabled={isSubmitting || !selectedProvider || !form.reference_number.trim()}>
                  {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Create account (Step 1)
                </Button>
              </div>
            </form>

            {pendingAccount ? (
              <form className="mt-4 grid gap-4 md:grid-cols-2 rounded-lg border border-primary/30 bg-primary/5 p-4" onSubmit={handleSaveStepTwoDetails}>
                <div className="md:col-span-2 text-sm text-muted-foreground">
                  Step 2: Complete optional details for <span className="font-medium text-foreground">{pendingAccount.provider_name} ({pendingAccount.reference_number})</span>.
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Nickname</label>
                  <Input
                    value={form.nickname}
                    onChange={(event) => setForm((prev) => ({ ...prev, nickname: event.target.value }))}
                    placeholder="Home, Office, etc."
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Property Label</label>
                  <Input
                    value={form.property_label}
                    onChange={(event) => setForm((prev) => ({ ...prev, property_label: event.target.value }))}
                    placeholder="Apartment, Building, Unit"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Billing Cycle</label>
                  <select
                    className={selectClassName}
                    value={form.billing_cycle}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        billing_cycle: event.target.value as "monthly" | "bimonthly" | "quarterly",
                      }))
                    }
                  >
                    <option value="monthly">Monthly</option>
                    <option value="bimonthly">Bi-monthly</option>
                    <option value="quarterly">Quarterly</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Budget Limit (PKR)</label>
                  <Input
                    type="number"
                    min={0}
                    value={form.budget_limit}
                    onChange={(event) => setForm((prev) => ({ ...prev, budget_limit: event.target.value }))}
                    placeholder="Optional"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Split Count</label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={form.split_count}
                    onChange={(event) => setForm((prev) => ({ ...prev, split_count: event.target.value }))}
                  />
                </div>

                <div className="md:col-span-2 flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setPendingAccountId(null)} disabled={isSubmitting}>
                    Skip for now
                  </Button>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Save details (Step 2)
                  </Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {accounts.length === 0 ? (
          <Card className="border-border/50 shadow-sm md:col-span-2">
            <CardContent className="p-8">
              <div className="flex flex-col items-center gap-3 text-center">
                <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                  <Zap className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium">No utility accounts yet</p>
                <p className="text-sm text-muted-foreground max-w-md">
                  Add your first electricity, gas, water, or internet account to start bill tracking and reminders.
                </p>
                <Button type="button" onClick={scrollToAddAccountForm}>
                  <Plus className="w-4 h-4 mr-2" /> Add utility account
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          categories.flatMap((category) => {
            const categoryAccounts = groupedAccounts[category] || [];
            const unpaidCategoryAccounts = categoryAccounts.filter((account) => account.latest_bill?.bill_status !== "paid");
            if (unpaidCategoryAccounts.length === 0) {
              return [];
            }

            return unpaidCategoryAccounts.map((account) => {
              const categoryIconName = taxonomy[account.category]?.icon || "zap";
              const Icon = iconMap[categoryIconName] || Zap;
              const hasIssue = account.latest_bill?.bill_status === "overdue";
              const latestBill = account.latest_bill;
              const paymentDraft = latestBill ? paymentDrafts[latestBill.id] : undefined;

              return (
                <Card key={account.id} className="border-border/50 shadow-sm hover:shadow-md transition-shadow">
                  <CardHeader className="flex flex-row items-start justify-between pb-2 gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${hasIssue ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <CardTitle className="text-lg truncate">{account.nickname || account.provider_name}</CardTitle>
                        <p className="text-sm text-muted-foreground truncate">{account.provider_id} • {account.reference_number}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      {latestBill?.new_bill ? (
                        <Badge variant="secondary" className="gap-1 bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border-none shrink-0">
                          <Zap className="w-3 h-3" /> New Bill
                        </Badge>
                      ) : null}
                      {latestBill?.bill_status === "paid" ? (
                        <Badge variant="secondary" className="gap-1 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 border-none shrink-0 animate-in zoom-in-95 duration-300">
                          <CheckCircle2 className="w-3 h-3" /> Paid
                        </Badge>
                      ) : hasIssue ? (
                        <Badge variant="destructive" className="gap-1 shrink-0">
                          <AlertCircle className="w-3 h-3" /> Overdue
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border-none shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> Active
                        </Badge>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent>
                    <div className="mt-2 grid grid-cols-2 gap-4 p-4 rounded-xl bg-secondary/30">
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Latest Bill</p>
                        <p className="text-lg font-semibold">{toCurrency(latestBill?.payable_amount)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Next Due</p>
                        <p className="text-sm font-medium mt-1">{getDueDateLabel(latestBill?.due_date || null)}</p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                      <p>Billing Month: <span className="text-foreground font-medium">{latestBill?.billing_month || "Not available"}</span></p>
                      <p>Customer: <span className="text-foreground font-medium">{latestBill?.customer_name || "Not available"}</span></p>
                      <p>Last Checked: <span className="text-foreground font-medium">{getDateTimeLabel(account.last_checked_at)}</span></p>
                    </div>

                    {latestBill?.anomaly_explanation ? (
                      <div className="mt-3 rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-sm text-amber-900">
                        <p className="font-medium">Anomaly detected</p>
                        <p className="mt-1">{latestBill.anomaly_explanation}</p>
                      </div>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{account.category}</span>
                        {account.property_label ? ` • ${account.property_label}` : ""}
                        {account.billing_cycle ? ` • ${account.billing_cycle}` : ""}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {latestBill && latestBill.bill_status !== "paid" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openMarkPaidDraft(latestBill.id, latestBill.payable_amount)}
                            disabled={markingBillId === latestBill.id}
                          >
                            {markingBillId === latestBill.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : null}
                            Mark Paid
                          </Button>
                        ) : null}
                        {latestBill ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setViewingAccountId(account.id)}
                          >
                            <Eye className="w-3.5 h-3.5 mr-2" />
                            View Bill
                          </Button>
                        ) : null}
                        {latestBill ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadOriginalPdf(account)}
                            disabled={downloadingOriginalPdfBillId === latestBill.id}
                          >
                            {downloadingOriginalPdfBillId === latestBill.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-2" />}
                            Original PDF
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleFetchNow(account.id)}
                          disabled={refreshingId === account.id}
                        >
                          {refreshingId === account.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <RefreshCcw className="w-3.5 h-3.5 mr-2" />}
                          Fetch
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteAccount(account.id)}
                          disabled={deletingId === account.id}
                        >
                          {deletingId === account.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Trash2 className="w-3.5 h-3.5 mr-2" />}
                          Remove
                        </Button>
                      </div>
                    </div>

                    {latestBill && paymentDraft ? (
                      <div className="mt-3 rounded-lg border p-3 bg-background/70">
                        <p className="text-xs font-medium text-muted-foreground mb-2">Confirm payment details</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <Input
                            type="number"
                            min={0}
                            value={paymentDraft.amount}
                            onChange={(event) =>
                              setPaymentDrafts((prev) => ({
                                ...prev,
                                [latestBill.id]: {
                                  ...prev[latestBill.id],
                                  amount: event.target.value,
                                },
                              }))
                            }
                            placeholder="Paid amount (PKR)"
                          />
                          <Input
                            type="date"
                            value={paymentDraft.paidAt}
                            onChange={(event) =>
                              setPaymentDrafts((prev) => ({
                                ...prev,
                                [latestBill.id]: {
                                  ...prev[latestBill.id],
                                  paidAt: event.target.value,
                                },
                              }))
                            }
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => handleMarkBillPaid(latestBill.id, paymentDraft.amount, paymentDraft.paidAt)}
                              disabled={markingBillId === latestBill.id}
                            >
                              {markingBillId === latestBill.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : null}
                              Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => closeMarkPaidDraft(latestBill.id)}
                              disabled={markingBillId === latestBill.id}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            });
          })
        )}
      </div>

      {paidAccounts.length > 0 ? (
        <Card className="border-border/50 shadow-sm">
          <CardHeader>
            <CardTitle>Paid This Month</CardTitle>
            <CardDescription>Recently settled utility bills.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {paidAccounts.map((account) => (
              <div key={account.id} className="rounded-lg border p-3 bg-secondary/20 flex items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{account.nickname || account.provider_name}</p>
                  <p className="text-xs text-muted-foreground">{account.latest_bill?.billing_month || "Current cycle"}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-emerald-700">{toCurrency(account.latest_bill?.paid_amount_pkr ?? account.latest_bill?.payable_amount)}</p>
                  <p className="text-xs text-muted-foreground">Paid: {getDueDateLabel(account.latest_bill?.paid_at ?? null)}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Dialog
        open={Boolean(viewingAccount && viewingBill)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingAccountId(null);
          }
        }}
      >
        <DialogContent className="h-[100dvh] w-[100vw] max-w-none rounded-none overflow-y-auto sm:h-auto sm:max-w-xl sm:rounded-lg">
          <DialogHeader>
            <DialogTitle>Bill Details</DialogTitle>
            <DialogDescription>
              {viewingAccount ? `${viewingAccount.provider_name} • ${viewingAccount.reference_number}` : ""}
            </DialogDescription>
          </DialogHeader>

          {viewingAccount && viewingBill ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg border p-3 bg-secondary/20 col-span-1 sm:col-span-2 break-words">
                <p className="text-xs text-muted-foreground">Customer</p>
                <p className="font-medium mt-1">{viewingBill.customer_name || "Not available"}</p>
              </div>
              <div className="rounded-lg border p-3 bg-secondary/20">
                <p className="text-xs text-muted-foreground">Billing Month</p>
                <p className="font-medium mt-1">{viewingBill.billing_month}</p>
              </div>
              <div className="rounded-lg border p-3 bg-secondary/20">
                <p className="text-xs text-muted-foreground">Issue Date</p>
                <p className="font-medium mt-1">{getDueDateLabel(viewingBill.issue_date)}</p>
              </div>
              <div className="rounded-lg border p-3 bg-secondary/20">
                <p className="text-xs text-muted-foreground">Due Date</p>
                <p className="font-medium mt-1">{getDueDateLabel(viewingBill.due_date)}</p>
              </div>
              <div className="rounded-lg border p-3 bg-secondary/20">
                <p className="text-xs text-muted-foreground">Payable</p>
                <p className="font-medium mt-1">{toCurrency(viewingBill.payable_amount)}</p>
              </div>
              <div className="rounded-lg border p-3 bg-secondary/20">
                <p className="text-xs text-muted-foreground">After Due</p>
                <p className="font-medium mt-1">{toCurrency(viewingBill.after_due_amount)}</p>
              </div>
              <div className="rounded-lg border p-3 bg-secondary/20">
                <p className="text-xs text-muted-foreground">Units</p>
                <p className="font-medium mt-1">{viewingBill.units_consumed ?? "N/A"}</p>
              </div>
              {viewingBill.anomaly_explanation ? (
                <div className="rounded-lg border border-amber-300/60 bg-amber-50 p-3 text-amber-900 col-span-1 sm:col-span-2">
                  <p className="text-xs text-amber-700">Anomaly explanation</p>
                  <p className="font-medium mt-1">{viewingBill.anomaly_explanation}</p>
                </div>
              ) : null}
              <div className="rounded-lg border p-3 bg-secondary/20 col-span-1 sm:col-span-2 break-words">
                <p className="text-xs text-muted-foreground">Fetched At</p>
                <p className="font-medium mt-1">{getDateTimeLabel(viewingBill.fetched_at)}</p>
              </div>
            </div>
          ) : null}

          <DialogFooter showCloseButton>
            {viewingAccount && viewingBill ? (
              <Button
                variant="outline"
                onClick={() => handleDownloadOriginalPdf(viewingAccount)}
                disabled={downloadingOriginalPdfBillId === viewingBill.id}
              >
                {downloadingOriginalPdfBillId === viewingBill.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
                Download Original PDF
              </Button>
            ) : null}
            {viewingAccount && viewingBill ? (
              <Button
                variant="outline"
                onClick={() => handleDownloadBillPdf(viewingAccount)}
                disabled={downloadingSnapshotBillId === viewingBill.id}
              >
                {downloadingSnapshotBillId === viewingBill.id ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
                Download Bill Summary PDF
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
