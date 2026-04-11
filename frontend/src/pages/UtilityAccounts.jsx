import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Droplets, Flame, Loader2, Wifi, Zap } from "lucide-react";
import toast from "react-hot-toast";

import { addAccount, getAccounts, getAnalytics, getTaxonomy } from "../api/utility";
import UtilityAccountCard from "../components/UtilityAccountCard";

const iconMap = {
  zap: Zap,
  flame: Flame,
  wifi: Wifi,
  droplets: Droplets,
};

const categoryOrder = ["Electricity", "Gas", "Internet", "Water"];

function toCurrency(value) {
  if (value == null) return "PKR 0";
  return `PKR ${Number(value).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export default function UtilityAccounts() {
  const [taxonomy, setTaxonomy] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [slowSubmit, setSlowSubmit] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [form, setForm] = useState({
    reference_number: "",
    nickname: "",
    property_label: "",
    budget_limit: "",
    split_count: 1,
  });

  const [collapsed, setCollapsed] = useState({
    Electricity: false,
    Gas: false,
    Internet: false,
    Water: false,
  });

  const step = selectedProvider ? 3 : selectedCategory ? 2 : 1;

  const groupedAccounts = useMemo(() => {
    const groups = {
      Electricity: [],
      Gas: [],
      Internet: [],
      Water: [],
    };
    accounts.forEach((account) => {
      if (!groups[account.category]) groups[account.category] = [];
      groups[account.category].push(account);
    });
    return groups;
  }, [accounts]);

  const selectedCategoryData = selectedCategory ? taxonomy?.[selectedCategory] : null;
  const selectedProviderData = useMemo(() => {
    if (!selectedCategoryData || !selectedProvider) return null;
    return selectedCategoryData.providers.find((provider) => provider.id === selectedProvider) || null;
  }, [selectedCategoryData, selectedProvider]);

  const splitPreview = useMemo(() => {
    const split = Number(form.split_count || 1);
    if (split <= 1) return null;
    const base = Number(form.budget_limit || 0);
    if (base > 0) {
      return `Your share will be approx. ${toCurrency(base / split)}/person`;
    }
    return `Your share will be approx. ${toCurrency(0)}/person`;
  }, [form.split_count, form.budget_limit]);

  const loadAll = async () => {
    try {
      setIsLoading(true);
      const [taxonomyRes, accountsRes, analyticsRes] = await Promise.all([
        getTaxonomy(),
        getAccounts(),
        getAnalytics(),
      ]);

      setTaxonomy(taxonomyRes.taxonomy || {});
      setAccounts(accountsRes || []);
      setAnalytics(analyticsRes || null);
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to load utility data");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedCategory || !selectedProvider) return;

    let slowTimer;
    try {
      setIsSubmitting(true);
      setSlowSubmit(false);
      slowTimer = setTimeout(() => setSlowSubmit(true), 10000);

      const payload = {
        category: selectedCategory,
        provider_id: selectedProvider,
        reference_number: form.reference_number,
        nickname: form.nickname || null,
        property_label: form.property_label || null,
        budget_limit: form.budget_limit ? Number(form.budget_limit) : null,
        split_count: Number(form.split_count || 1),
      };

      const response = await addAccount(payload);

      if (response.status === 202) {
        toast.success(response.data?.message || "Account saved. Bill will sync tonight.");
      } else {
        toast.success("Utility account saved");
      }

      setSelectedCategory("");
      setSelectedProvider("");
      setForm({
        reference_number: "",
        nickname: "",
        property_label: "",
        budget_limit: "",
        split_count: 1,
      });

      await loadAll();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to save utility account");
    } finally {
      clearTimeout(slowTimer);
      setIsSubmitting(false);
      setSlowSubmit(false);
    }
  };

  const handleAccountUpdated = (updated) => {
    setAccounts((prev) => prev.map((account) => (account.id === updated.id ? updated : account)));
    getAnalytics().then(setAnalytics).catch(() => {});
  };

  const handleAccountRemoved = (accountId) => {
    setAccounts((prev) => prev.filter((account) => account.id !== accountId));
    getAnalytics().then(setAnalytics).catch(() => {});
  };

  const toggleCategoryCollapse = (category) => {
    setCollapsed((prev) => ({ ...prev, [category]: !prev[category] }));
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">Utility Bill Tracker</h1>

      <section className="surface-card p-4">
        <h2 className="mb-3 text-lg font-semibold text-[var(--color-text)]">Add Utility Account</h2>

        <div className="mb-3 flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
          <span className={`h-2.5 w-2.5 rounded-full ${step >= 1 ? "bg-[var(--color-accent)]" : "bg-[var(--color-border)]"}`} />
          <span className={`h-2.5 w-2.5 rounded-full ${step >= 2 ? "bg-[var(--color-accent)]" : "bg-[var(--color-border)]"}`} />
          <span className={`h-2.5 w-2.5 rounded-full ${step >= 3 ? "bg-[var(--color-accent)]" : "bg-[var(--color-border)]"}`} />
          <span>Step {step} of 3</span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {categoryOrder.map((category) => {
            const categoryData = taxonomy?.[category];
            const Icon = iconMap[categoryData?.icon] || Zap;
            const selected = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                className={`rounded-xl border p-4 text-left transition ${
                  selected
                    ? "border-[var(--color-accent)] bg-[rgba(0,209,178,0.12)]"
                    : "border-[var(--color-border)] bg-[rgba(255,255,255,0.02)]"
                }`}
                onClick={() => {
                  setSelectedCategory(category);
                  setSelectedProvider("");
                }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon className="h-5 w-5 text-[var(--color-accent)]" />
                    <span className="font-semibold text-[var(--color-text)]">{categoryData?.label || category}</span>
                  </div>
                  <span className="rounded-full border border-[var(--color-border)] px-2 py-1 text-xs text-[var(--color-text-muted)]">
                    {categoryData?.providers?.length || 0}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {selectedCategoryData && (
          <div className="mt-4">
            <h3 className="mb-2 text-sm font-semibold text-[var(--color-text)]">Select Provider</h3>
            <div className="flex flex-wrap gap-2">
              {selectedCategoryData.providers.map((provider) => {
                const selected = selectedProvider === provider.id;
                return (
                  <button
                    key={provider.id}
                    type="button"
                    className={`rounded-xl border px-3 py-2 text-left ${
                      selected
                        ? "border-[var(--color-accent)] bg-[rgba(0,209,178,0.16)] text-[var(--color-text)]"
                        : "border-[var(--color-border)] text-[var(--color-text-muted)]"
                    }`}
                    onClick={() => setSelectedProvider(provider.id)}
                  >
                    <p className="text-sm font-semibold">{provider.name}</p>
                    <p className="text-xs opacity-80">{provider.region}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selectedProvider && (
          <form className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2" onSubmit={handleSubmit}>
            <label className="text-sm text-[var(--color-text-muted)] md:col-span-2">
              Reference Number
              <span className="ml-2 text-xs">(Find this on your existing bill)</span>
              <input
                className="mt-1 w-full"
                placeholder="Reference Number"
                required
                value={form.reference_number}
                onChange={(event) => setForm((prev) => ({ ...prev, reference_number: event.target.value }))}
              />
            </label>

            <label className="text-sm text-[var(--color-text-muted)]">
              Nickname
              <input
                className="mt-1 w-full"
                placeholder="e.g. Home, Office, Shop"
                value={form.nickname}
                onChange={(event) => setForm((prev) => ({ ...prev, nickname: event.target.value }))}
              />
            </label>

            <label className="text-sm text-[var(--color-text-muted)]">
              Property Label
              <input
                className="mt-1 w-full"
                placeholder="e.g. Main House, Apartment 3B"
                value={form.property_label}
                onChange={(event) => setForm((prev) => ({ ...prev, property_label: event.target.value }))}
              />
            </label>

            <label className="text-sm text-[var(--color-text-muted)]">
              Budget Alert (PKR)
              <input
                className="mt-1 w-full"
                placeholder="Alert me if bill exceeds PKR ___"
                type="number"
                min="0"
                value={form.budget_limit}
                onChange={(event) => setForm((prev) => ({ ...prev, budget_limit: event.target.value }))}
              />
            </label>

            <label className="text-sm text-[var(--color-text-muted)]">
              Split Bill
              <input
                className="mt-1 w-full"
                type="number"
                min="1"
                max="20"
                value={form.split_count}
                onChange={(event) => setForm((prev) => ({ ...prev, split_count: event.target.value }))}
              />
            </label>

            {Number(form.split_count || 1) > 1 && (
              <p className="text-sm text-[var(--color-accent)] md:col-span-2">{splitPreview}</p>
            )}

            <div className="flex flex-wrap gap-2 md:col-span-2">
              <button className="btn-primary px-4 py-2 text-sm" type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Connecting to {selectedProviderData?.name || selectedProvider}...
                  </>
                ) : (
                  "Save & Fetch Latest Bill"
                )}
              </button>
              <button
                className="rounded-xl border border-[var(--color-border)] px-4 py-2 text-sm font-semibold text-[var(--color-text)]"
                type="button"
                onClick={() => {
                  setSelectedProvider("");
                }}
              >
                Back
              </button>
            </div>

            {isSubmitting && slowSubmit && (
              <div className="md:col-span-2">
                <div className="h-1 w-full overflow-hidden rounded bg-[rgba(255,255,255,0.1)]">
                  <div className="h-full w-1/2 animate-pulse bg-[var(--color-accent)]" />
                </div>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">Still working... provider websites can be slow</p>
              </div>
            )}
          </form>
        )}
      </section>

      <section className="surface-card p-4">
        <h2 className="mb-3 text-lg font-semibold text-[var(--color-text)]">Analytics Summary</h2>
        {isLoading ? (
          <p className="text-sm muted">Loading analytics...</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-[var(--color-border)] p-3">
              <p className="text-xs uppercase text-[var(--color-text-muted)]">Total this month</p>
              <p className="text-xl font-bold text-[var(--color-text)]">{toCurrency(analytics?.total_this_month || 0)}</p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] p-3">
              <p className="text-xs uppercase text-[var(--color-text-muted)]">Overdue</p>
              <p className={`text-xl font-bold ${(analytics?.bills_overdue || 0) > 0 ? "text-[var(--color-overdue)]" : "text-[var(--color-text)]"}`}>
                {analytics?.bills_overdue || 0}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] p-3">
              <p className="text-xs uppercase text-[var(--color-text-muted)]">Upcoming due</p>
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {(analytics?.upcoming_due || []).length} bills due in 7 days - {toCurrency((analytics?.upcoming_due || []).reduce((sum, bill) => sum + (bill.amount || 0), 0))}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] p-3">
              <p className="text-xs uppercase text-[var(--color-text-muted)]">Due-date clusters</p>
              {(analytics?.clustered_due_dates || []).length > 0 ? (
                <p className="text-sm font-semibold text-[var(--color-high)]">
                  Warning: {(analytics?.clustered_due_dates || []).length} clustered date(s) - {toCurrency((analytics?.clustered_due_dates || []).reduce((sum, cluster) => sum + (cluster.total || 0), 0))}
                </p>
              ) : (
                <p className="text-sm font-semibold text-[var(--color-low)]">No clusters detected</p>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="space-y-4">
        {categoryOrder.map((category) => {
          const categoryAccounts = groupedAccounts[category] || [];
          const collapsedNow = collapsed[category];
          return (
            <div key={category} className="surface-card p-3">
              <button
                className="flex w-full items-center justify-between text-left"
                onClick={() => toggleCategoryCollapse(category)}
                type="button"
              >
                <div>
                  <h3 className="text-lg font-semibold text-[var(--color-text)]">{category}</h3>
                  <p className="text-sm muted">{categoryAccounts.length} account(s)</p>
                </div>
                {collapsedNow ? <ChevronDown className="h-5 w-5 text-[var(--color-text-muted)]" /> : <ChevronUp className="h-5 w-5 text-[var(--color-text-muted)]" />}
              </button>

              {!collapsedNow && (
                <div className="mt-3 space-y-3">
                  {categoryAccounts.length === 0 ? (
                    <p className="text-sm muted">No accounts in this category yet.</p>
                  ) : (
                    categoryAccounts.map((account) => (
                      <UtilityAccountCard
                        key={account.id}
                        account={account}
                        onAccountUpdated={handleAccountUpdated}
                        onAccountRemoved={handleAccountRemoved}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
