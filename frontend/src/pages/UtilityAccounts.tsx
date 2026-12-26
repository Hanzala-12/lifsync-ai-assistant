import { FormEvent, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Droplets,
  Eye,
  Flame,
  Loader2,
  Plus,
  RefreshCcw,
  Sparkles,
  Trash2,
  Wifi,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { MobileCard } from "@/components/ui/mobile-card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { formatPKR, formatDatePK, formatDateTimePK } from "@/lib/format";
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

const ACCOUNT_PAGE_LIMIT = 100;
const MAX_ACCOUNT_PAGES = 50;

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

function buildReferenceCandidates(referenceNumber: string): Set<string> {
  const trimmed = (referenceNumber || "").trim();
  const digits = trimmed.replace(/\D/g, "");
  const candidates = new Set<string>();

  if (trimmed) {
    candidates.add(trimmed);
  }
  if (digits) {
    candidates.add(digits);
    if (digits.length === 13) {
      candidates.add(`0${digits}`);
    }
    if (digits.length === 14 && digits.startsWith("0")) {
      candidates.add(digits.slice(1));
    }
  }

  return candidates;
}

function toCurrency(value: number | null | undefined) {
  if (value == null) {
    return "N/A";
  }
  return formatPKR(value);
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

import { useIsMobile } from "../hooks/useIsMobile";

export function UtilityAccounts() {
  const isMobile = useIsMobile();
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
  const [highlightAccountId, setHighlightAccountId] = useState<string | null>(null);
  const addAccountFormRef = useRef<HTMLDivElement | null>(null);

  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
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

  const filteredProviderOptions = useMemo(() => {
    if (!selectedCategory) {
      return [];
    }
    return providerOptions.filter((provider) => provider.category === selectedCategory);
  }, [providerOptions, selectedCategory]);


  const aiInsights = useMemo(() => {
    return accounts
      .filter((a) => a.latest_bill?.anomaly_detected && a.latest_bill?.anomaly_explanation && a.latest_bill.anomaly_explanation.trim().length > 0)
      .map((a) => ({
        account: a,
        explanation: a.latest_bill!.anomaly_explanation,
      }));
  }, [accounts]);

  const upcomingDueTotal = useMemo(() => {
    return (analytics?.upcoming_due || []).reduce((sum, due) => sum + (due.amount || 0), 0);
  }, [analytics]);

  const adjustedUpcomingDueTotal = useMemo(() => {
    const upcomingItems = analytics?.upcoming_due || [];
    return upcomingItems.reduce((sum, due) => {
      // Find the account for this provider to get split_count
      const account = accounts.find((acc) => acc.provider_name === due.provider);
      if (account && account.split_count > 1) {
        return sum + ((due.amount || 0) / account.split_count);
      }
      return sum + (due.amount || 0);
    }, 0);
  }, [analytics, accounts]);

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
      const [taxonomyResponse, allAccounts, analyticsResponse] = await Promise.all([
        getUtilityTaxonomy(),
        fetchAllUtilityAccounts(),
        getUtilityAnalytics(),
      ]);
      setTaxonomy(taxonomyResponse.taxonomy || {});
      setAccounts(allAccounts);
      setAnalytics(analyticsResponse);
      announceBillArrivals(allAccounts, false);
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
      const [allAccounts, analyticsResponse] = await Promise.all([fetchAllUtilityAccounts(), getUtilityAnalytics()]);
      setAccounts(allAccounts);
      announceBillArrivals(allAccounts, detectArrivals);
      setAnalytics(analyticsResponse);
    } catch (error) {
      if (!silentError) {
        const message = error instanceof ApiError ? error.message : "Failed to refresh utility data";
        toast.error(message);
      }
      throw error;
    }
  }

  async function fetchAllUtilityAccounts(): Promise<UtilityAccount[]> {
    let page = 1;
    let total = Number.POSITIVE_INFINITY;
    const all: UtilityAccount[] = [];

    while (page <= MAX_ACCOUNT_PAGES && all.length < total) {
      const response = await listUtilityAccounts(page, ACCOUNT_PAGE_LIMIT);
      const rows = response.items || [];
      total = typeof response.total === "number" ? response.total : rows.length;
      all.push(...rows);

      if (rows.length < ACCOUNT_PAGE_LIMIT) {
        break;
      }
      page += 1;
    }

    const deduped = new Map<string, UtilityAccount>();
    for (const account of all) {
      deduped.set(account.id, account);
    }
    return Array.from(deduped.values());
  }

  async function revealExistingAccount(providerId: string, referenceNumber: string) {
    const [nextAccounts, analyticsResponse] = await Promise.all([fetchAllUtilityAccounts(), getUtilityAnalytics()]);
    setAccounts(nextAccounts);
    setAnalytics(analyticsResponse);

    const referenceCandidates = buildReferenceCandidates(referenceNumber);
    const match = nextAccounts.find(
      (account) =>
        account.provider_id === providerId &&
        referenceCandidates.has((account.reference_number || "").trim())
    );

    if (!match) {
      toast.info("That account is already tracked, but it was not found in the current list response.");
      return;
    }

    setHighlightAccountId(match.id);
    window.setTimeout(() => {
      setHighlightAccountId((current) => (current === match.id ? null : current));
    }, 4000);

    window.setTimeout(() => {
      const accountNode = document.getElementById(`utility-account-${match.id}`);
      accountNode?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 0);

    toast.info(`Already tracked: ${match.provider_name} ${match.reference_number}`);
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
    if (!selectedProvider) {
      return;
    }
    const isValidForCategory = providerOptions.some(
      (provider) => provider.id === selectedProvider && provider.category === selectedCategory
    );
    if (!isValidForCategory) {
      setSelectedProvider("");
    }
  }, [providerOptions, selectedCategory, selectedProvider]);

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

    const provider = providerOptions.find(
      (entry) => entry.id === selectedProvider && entry.category === selectedCategory
    );
    if (!selectedCategory || !provider || !form.reference_number.trim()) {
      toast.error("Select utility category, provider, and enter a reference number.");
      return;
    }

    try {
      setIsSubmitting(true);
      const payload = {
        category: selectedCategory,
        provider_id: selectedProvider,
        reference_number: form.reference_number.trim(),
        nickname: form.nickname.trim() || null,
        property_label: form.property_label.trim() || null,
        billing_cycle: form.billing_cycle,
        budget_limit: form.budget_limit ? Number(form.budget_limit) : null,
        split_count: Math.max(1, Number(form.split_count || 1)),
      };

      const response = await createUtilityAccount(payload);
      if ("status" in response) {
        toast.success(response.message || "Utility account added.");
      } else {
        toast.success("Utility account added.");
      }

      await refreshAccountsAndAnalytics();
      setSelectedCategory("");
      setSelectedProvider("");
      setForm(initialFormState);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          await revealExistingAccount(selectedProvider, form.reference_number.trim());
        } catch {
          toast.error("This account already exists, but locating it failed. Please refresh the page.");
        }
        return;
      }

      const message = error instanceof ApiError ? error.message : "Failed to save utility account";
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
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Total this month</p>
            <p className="text-2xl font-bold mt-1">{toCurrency(analytics?.total_this_month)}</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Overdue bills</p>
            <p className="text-2xl font-bold mt-1">{analytics?.bills_overdue || 0}</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Upcoming (7 days)</p>
            <p className="text-2xl font-bold mt-1">{toCurrency(adjustedUpcomingDueTotal)}</p>
            <p className="text-xs text-muted-foreground mt-1">{analytics?.upcoming_due?.length || 0} bill(s)</p>
          </CardContent>
        </Card>
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardContent className="pt-6">
            <p className="text-xs uppercase text-muted-foreground">Due-date clusters</p>
            <p className="text-2xl font-bold mt-1">{analytics?.clustered_due_dates?.length || 0}</p>
            <p className="text-xs text-muted-foreground mt-1">{toCurrency(clusteredTotal)} impacted</p>
          </CardContent>
        </Card>
      </div>

      <div ref={addAccountFormRef}>
        <Card className="border-border/50 shadow-sm border-border/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="w-4 h-4" /> Add Utility Account
            </CardTitle>
            <CardDescription>
              Select utility type, choose provider, then add reference and optional custom label in one flow.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-6 md:grid-cols-2" onSubmit={handleCreateAccount}>
              <div className="space-y-2">
                <label className="text-sm font-medium">Utility Type</label>
                <select
                  className={selectClassName}
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                >
                  <option value="">Select utility type</option>
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Provider</label>
                <select
                  className={selectClassName}
                  value={selectedProvider}
                  onChange={(event) => setSelectedProvider(event.target.value)}
                  disabled={!selectedCategory}
                >
                  <option value="">Select provider</option>
                  {filteredProviderOptions.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Reference Number</label>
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

              <div className="space-y-2">
                <label className="text-sm font-medium">Custom Name (optional)</label>
                <Input
                  value={form.nickname}
                  onChange={(event) => setForm((prev) => ({ ...prev, nickname: event.target.value }))}
                  placeholder="Home meter, Office PTCL, etc."
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Property Label (optional)</label>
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
                <label className="text-sm font-medium">Budget Limit (PKR, optional)</label>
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

              <div className="md:col-span-2 flex justify-end">
                <Button type="submit" disabled={isSubmitting || !selectedCategory || !selectedProvider || !form.reference_number.trim()}>
                  {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Add utility account
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-0 md:gap-4 -mx-4 px-4 md:mx-0 md:px-0">
        {accounts.length === 0 ? (
            <Card className="border-border/50 shadow-sm md:col-span-2 mt-4 md:mt-0 border-border/60">
              <EmptyState
                icon={<Zap />}
                title="No utility accounts connected"
                description="Connect your IESCO, PTCL, or other accounts to track bills and get reminders before due dates."
                ctaLabel="Connect an account"
                onCta={scrollToAddAccountForm}
              />
            </Card>
          ) : (
          categories.flatMap((category) => {
            const categoryAccounts = groupedAccounts[category] || [];
            if (categoryAccounts.length === 0) {
              return [];
            }

            return categoryAccounts.map((account) => {
              const categoryIconName = taxonomy[account.category]?.icon || "zap";
              const Icon = iconMap[categoryIconName] || Zap;
              const hasIssue = account.latest_bill?.bill_status === "overdue";
              const latestBill = account.latest_bill;
              const paymentDraft = latestBill ? paymentDrafts[latestBill.id] : undefined;
              const isHighlighted = account.id === highlightAccountId;

              return (
                <div key={account.id} className="contents relative group">
                  {/* Mobile Layout */}
                  <div
                    id={`utility-account-mobile-${account.id}`}
                    className={`${isMobile ? "flex" : "hidden"} flex-col py-4 px-4 -mx-4 border-b border-border/40 ${isHighlighted ? "bg-primary/5" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${hasIssue ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-base truncate">{account.nickname || account.provider_name}</p>
                          <p className="text-sm text-muted-foreground truncate">{account.provider_id} • {account.reference_number}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {latestBill?.new_bill ? (
                          <Badge variant="secondary" className="gap-1 bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border-none">
                            <Zap className="w-3 h-3" /> New Bill
                          </Badge>
                        ) : null}
                        {latestBill?.bill_status === "paid" ? (
                          <Badge variant="secondary" className="gap-1 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 border-none">
                            <CheckCircle2 className="w-3 h-3" /> Paid
                          </Badge>
                        ) : hasIssue ? (
                          <Badge variant="destructive" className="gap-1">
                            <AlertCircle className="w-3 h-3" /> Overdue
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="gap-1 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border-none">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </Badge>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 p-3 rounded-lg bg-secondary/30 mb-3">
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Latest Bill</p>
                        <p className="text-sm font-semibold">{toCurrency(latestBill?.payable_amount)}</p>
                          {latestBill && account.split_count > 1 ? (
                            <div className="mt-2">
                              <p className="text-xs text-foreground">Your share: {toCurrency((latestBill.payable_amount || 0) / account.split_count)}</p>
                              <p className="text-xs text-muted-foreground">Split {account.split_count} ways</p>
                            </div>
                          ) : null}
                      </div>
                    </div>

                    {latestBill?.anomaly_explanation ? (
                      <div className="mb-3 rounded-lg border border-amber-300/60 bg-amber-50 p-2 text-xs text-amber-900">
                        <p className="font-medium">Anomaly detected</p>
                        <p className="mt-0.5">{latestBill.anomaly_explanation}</p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                      {latestBill && latestBill.bill_status !== "paid" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1 text-xs h-8"
                          onClick={() => openMarkPaidDraft(latestBill.id, latestBill.payable_amount)}
                          disabled={markingBillId === latestBill.id}
                        >
                          {markingBillId === latestBill.id ? <Loader2 className="w-3 h-3 mr-1.5 animate-spin" /> : null}
                          Mark Paid
                        </Button>
                      ) : null}
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-xs h-8"
                        onClick={() => handleFetchNow(account.id)}
                        disabled={refreshingId === account.id}
                      >
                        {refreshingId === account.id ? <Loader2 className="w-3 h-3 mr-1.5 animate-spin" /> : <RefreshCcw className="w-3 h-3 mr-1.5" />}
                        Fetch
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1 text-xs h-8"
                        onClick={() => {
                          if (!latestBill) {
                            toast.error("No bill available yet.");
                            return;
                          }
                          setViewingAccountId(account.id);
                        }}
                      >
                        <Eye className="w-3 h-3 mr-1.5" />
                        View
                      </Button>
                      <div className="flex flex-1 gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1 text-xs h-8 px-0"
                          onClick={() => handleDownloadOriginalPdf(account)}
                          disabled={latestBill ? downloadingOriginalPdfBillId === latestBill.id : false}
                        >
                          {latestBill && downloadingOriginalPdfBillId === latestBill.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1 text-xs h-8 px-0 text-destructive border-transparent hover:text-destructive hover:bg-destructive/10"
                          onClick={() => handleDeleteAccount(account.id)}
                          disabled={deletingId === account.id}
                        >
                          {deletingId === account.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                        </Button>
                      </div>
                    </div>

                    {latestBill && paymentDraft ? (
                      <div className="mt-3 rounded-lg border p-3 bg-background/50">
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
                            placeholder="Amount (PKR)"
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
                          <div className="flex gap-2 mt-1">
                            <Button
                              size="sm"
                              className="flex-1 h-9"
                              onClick={() => handleMarkBillPaid(latestBill.id, paymentDraft.amount, paymentDraft.paidAt)}
                              disabled={markingBillId === latestBill.id}
                            >
                              {markingBillId === latestBill.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : null}
                              Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="flex-1 h-9"
                              onClick={() => closeMarkPaidDraft(latestBill.id)}
                              disabled={markingBillId === latestBill.id}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Desktop Layout */}
                  <Card
                    id={`utility-account-${account.id}`}
                    className={`${isMobile ? "hidden" : "block"} border-border/50 shadow-sm hover:shadow-md transition-shadow mb-4 md:mb-0 ${isHighlighted ? "ring-2 ring-primary/60 bg-primary/5" : ""}`}
                  >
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
                          {latestBill && account.split_count > 1 ? (
                            <div className="mt-2">
                              <p className="text-xs text-foreground">Your share: {toCurrency((latestBill.payable_amount || 0) / account.split_count)}</p>
                              <p className="text-xs text-muted-foreground">Split {account.split_count} ways</p>
                            </div>
                          ) : null}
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
                          onClick={() => {
                            if (!latestBill) {
                              toast.error("No bill available yet.");
                              return;
                            }
                            setViewingAccountId(account.id);
                          }}
                        >
                          <Eye className="w-3.5 h-3.5 mr-2" />
                          View
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadOriginalPdf(account)}
                          disabled={latestBill ? downloadingOriginalPdfBillId === latestBill.id : false}
                        >
                          {latestBill && downloadingOriginalPdfBillId === latestBill.id ? <Loader2 className="w-3.5 h-3.5 mr-2 animate-spin" /> : <Download className="w-3.5 h-3.5 mr-2" />}
                          Download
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
                </div>
              );
            });
          })
        )}
      </div>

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
                {viewingAccount && viewingAccount.split_count > 1 ? (
                  <div className="mt-2">
                    <p className="text-xs text-foreground">Your share: {toCurrency((viewingBill.payable_amount || 0) / viewingAccount.split_count)}</p>
                    <p className="text-xs text-muted-foreground">Split {viewingAccount.split_count} ways</p>
                  </div>
                ) : null}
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


