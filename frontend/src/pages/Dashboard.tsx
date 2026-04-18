import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowUpRight, Clock, FileText, Fuel, Package, Pill, Zap, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import { formatPKR, formatPKRCompact, formatDatePK, formatMonthShortPK } from "@/lib/format";
import {
  DashboardUpcomingResponse,
  DocumentItem,
  getDashboardUpcoming,
  getItemsSummary,
  getLatestReport,
  getUtilityAnalytics,
  getGmailStatus,
  getOutlookStatus,
  ItemsSummary,
  listDocuments,
  listItems,
  seedDemoData,
  UtilityAnalytics,
} from "@/lib/services";

const DEMO_STATUS_EVENT = "lifesync:demo-status-changed";

function buildDocumentTrend(documents: DocumentItem[]) {
  const now = new Date();
  const months: Array<{ key: string; label: string }> = [];
  for (let i = 5; i >= 0; i -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: formatMonthShortPK(date),
    });
  }

  const counts = new Map(months.map((month) => [month.key, 0]));
  for (const doc of documents) {
    const date = new Date(doc.created_at);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (counts.has(key)) {
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }

  return months.map((month) => ({ name: month.label, total: counts.get(month.key) || 0 }));
}

export function Dashboard() {
  const [isLoading, setIsLoading] = useState(true);
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const [summary, setSummary] = useState<ItemsSummary | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [openItems, setOpenItems] = useState<number>(0);
  const [utilityAnalytics, setUtilityAnalytics] = useState<UtilityAnalytics | null>(null);
  const [upcomingAttention, setUpcomingAttention] = useState<DashboardUpcomingResponse | null>(null);
  const [lastMonthSummary, setLastMonthSummary] = useState<string>("");
  const [showIntegrationBanner, setShowIntegrationBanner] = useState(false);
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(false);

  const chartData = useMemo(() => buildDocumentTrend(documents), [documents]);
  const recentDocs = documents.slice(0, 4);



  const needsAttentionChips = useMemo(() => {
    const chips: { label: string; icon: any; iconColor: string; bgColor: string; to: string }[] = [];
    if (upcomingAttention) {
      const overdueCount = upcomingAttention.counts.overdue || 0;
      if (overdueCount > 0) chips.push({ label: `${overdueCount} Overdue Bill${overdueCount > 1 ? 's' : ''}`, icon: Zap, iconColor: 'text-red-700 dark:text-red-400', bgColor: 'bg-red-100/80 dark:bg-red-950/40', to: '/items?status=overdue' });

      const dueSoonCount = upcomingAttention.counts.due_soon || 0;
      if (dueSoonCount > 0) chips.push({ label: `${dueSoonCount} Bill${dueSoonCount > 1 ? 's' : ''} Due Soon`, icon: Clock, iconColor: 'text-amber-700 dark:text-amber-400', bgColor: 'bg-amber-100/80 dark:bg-amber-950/40', to: '/items?status=due_soon' });

      const medCount = upcomingAttention.items.filter(i => i.kind === 'medication').length;
      if (medCount > 0) chips.push({ label: `${medCount} Medication Refill${medCount > 1 ? 's' : ''}`, icon: Pill, iconColor: 'text-emerald-700 dark:text-emerald-400', bgColor: 'bg-emerald-100/80 dark:bg-emerald-950/40', to: '/medications' });
    }

    if (openItems > 0) {
      chips.push({ label: `${openItems} Review Item${openItems > 1 ? 's' : ''}`, icon: FileText, iconColor: 'text-purple-700 dark:text-purple-400', bgColor: 'bg-purple-100/80 dark:bg-purple-950/40', to: '/items?status=pending' });
    }

    if (utilityAnalytics?.recent_anomalies && utilityAnalytics.recent_anomalies.length > 0) {
      const anomalyCount = utilityAnalytics.recent_anomalies.length;
      chips.push({ label: `${anomalyCount} Anomal${anomalyCount > 1 ? 'ies' : 'y'}`, icon: AlertTriangle, iconColor: 'text-orange-700 dark:text-orange-400', bgColor: 'bg-orange-100/80 dark:bg-orange-950/40', to: '/utility' });
    }

    return chips;
  }, [upcomingAttention, utilityAnalytics, openItems]);





  const loadDashboard = useCallback(async () => {
    try {
      setIsLoading(true);
      const [summaryData, documentsData, itemsData, utilityData, upcomingData, latestReport, gmailData, outlookData] = await Promise.all([
        getItemsSummary(),
        listDocuments(1, 80),
        listItems({ resolved: false, requires_confirmation: false }),
        getUtilityAnalytics(),
        getDashboardUpcoming(),
        getLatestReport().catch(() => null),
        getGmailStatus().catch(() => null),
        getOutlookStatus().catch(() => null),
      ]);

      const hasAConnectedIntegration = gmailData?.connected || outlookData?.connected;
      const dismissedBannerRaw = localStorage.getItem("lifesync_integration_banner_dismissed");
      let shouldShowBanner = false;

      if (!hasAConnectedIntegration) {
        if (!dismissedBannerRaw) {
          shouldShowBanner = true;
        } else {
          try {
            const dismissedAt = new Date(dismissedBannerRaw).getTime();
            const now = Date.now();
            const sevenDaysInMs = 7 * 24 * 60 * 60 * 1000;
            if (now - dismissedAt > sevenDaysInMs) {
              shouldShowBanner = true;
            }
          } catch (e) {
            shouldShowBanner = true;
          }
        }
      }

      setShowIntegrationBanner(shouldShowBanner);

      const hasDismissedWelcome = localStorage.getItem("lifesync_welcome_banner_dismissed");
      setShowWelcomeBanner(documentsData.items.length === 0 && !hasDismissedWelcome);

      setSummary(summaryData);
      setDocuments(documentsData.items);
      setOpenItems(itemsData.total || itemsData.items.length);
      setUtilityAnalytics(utilityData);
      setUpcomingAttention(upcomingData);
      setLastMonthSummary(latestReport?.ai_summary || "No monthly summary available yet.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load dashboard";
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (cancelled) {
        return;
      }
      await loadDashboard();
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [loadDashboard]);

  useEffect(() => {
    function handleOutstandingUpdate(event: Event) {
      const detail = (event as CustomEvent<{ delta?: number }>).detail;
      const delta = Number(detail?.delta || 0);
      if (!Number.isFinite(delta) || delta === 0) {
        return;
      }
      setOpenItems((prev) => Math.max(0, prev + delta));
    }

    window.addEventListener("lifesync:outstanding-updated", handleOutstandingUpdate as EventListener);
    return () => {
      window.removeEventListener("lifesync:outstanding-updated", handleOutstandingUpdate as EventListener);
    };
  }, []);

  useEffect(() => {
    function handleDemoStatusChanged() {
      void loadDashboard();
    }

    window.addEventListener(DEMO_STATUS_EVENT, handleDemoStatusChanged);
    return () => {
      window.removeEventListener(DEMO_STATUS_EVENT, handleDemoStatusChanged);
    };
  }, [loadDashboard]);

  const hasAnyData = useMemo(() => {
    return (
      documents.length > 0 ||
      openItems > 0 ||
      (summary?.resolved || 0) > 0 ||
      (utilityAnalytics?.accounts_count || 0) > 0 ||
      (upcomingAttention?.items?.length || 0) > 0 ||
      (summary?.medications?.active_count || 0) > 0 ||
      (summary?.fuel?.total_spend_this_month || 0) > 0
    );
  }, [documents.length, openItems, summary?.fuel?.total_spend_this_month, summary?.medications?.active_count, summary?.resolved, upcomingAttention?.items?.length, utilityAnalytics?.accounts_count]);

  async function handleLoadDemoData() {
    try {
      setIsSeedingDemo(true);
      await seedDemoData();
      window.dispatchEvent(new CustomEvent(DEMO_STATUS_EVENT, { detail: { active: true } }));
      await loadDashboard();
      toast.success("Demo data loaded.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to load demo data";
      toast.error(message);
    } finally {
      setIsSeedingDemo(false);
    }
  }

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading dashboard...</div>;
  }

  function handleDismissBanner() {
    localStorage.setItem("lifesync_integration_banner_dismissed", new Date().toISOString());
    setShowIntegrationBanner(false);
  }

  function handleDismissWelcome() {
    localStorage.setItem("lifesync_welcome_banner_dismissed", new Date().toISOString());
    setShowWelcomeBanner(false);
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">LifeSync overview</h1>
          <p className="text-muted-foreground mt-1">Live status across your documents, items, reminders, and utilities.</p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" asChild>
            <Link to="/search">Run search</Link>
          </Button>
          <Button asChild>
            <Link to="/upload">Upload document</Link>
          </Button>
        </div>
      </div>

      {showIntegrationBanner && (
        <Card className="border-blue-200 bg-blue-50/50 shadow-sm dark:bg-blue-900/10 dark:border-blue-900/50">
          <CardContent className="p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start md:items-center gap-3">
              <Sparkles className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 md:mt-0" />
              <div>
                <h3 className="font-semibold text-blue-900 dark:text-blue-300">Connect Gmail or Outlook</h3>
                <p className="text-sm text-blue-700 dark:text-blue-400/80">
                  Connect your email to automatically find and extract bills, invoices, and important documents. Never miss a due date again.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700 text-white dark:bg-blue-600 dark:hover:bg-blue-700">
                <Link to="/settings" onClick={() => handleDismissBanner()}>Connect now</Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={handleDismissBanner} className="text-blue-700 hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-900/30">
                Dismiss
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {showWelcomeBanner ? (
          <Card className="border-dashed shadow-sm border-border/60 relative">
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-2 right-2 h-6 w-6 rounded-full text-muted-foreground hover:bg-secondary"
              onClick={handleDismissWelcome}
            >
              <span className="sr-only">Dismiss</span>
              &times;
            </Button>
            <EmptyState
              icon={<Sparkles />}
              title="Welcome to LifeSync"
              description="Start by uploading a document or connecting a utility account. LifeSync will extract and organise everything."
            >
              <Button asChild>
                <Link to="/upload">Upload a document</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/utility">Connect utility account</Link>
              </Button>
            </EmptyState>
          </Card>
        ) : null}

      {needsAttentionChips.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0 hide-scrollbar">
          {needsAttentionChips.map((chip, i) => (
            <Link
              key={i}
              to={chip.to}
              className={`flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors hover:opacity-80 ${chip.bgColor} ${chip.iconColor}`}
            >
              <chip.icon className="h-4 w-4" />
              {chip.label}
            </Link>
          ))}
        </div>
      )}


      {needsAttentionChips.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 -mx-4 px-4 md:mx-0 md:px-0 hide-scrollbar">
          {needsAttentionChips.map((chip, i) => (
            <Link
              key={i}
              to={chip.to}
              className={`flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors hover:opacity-80 ${chip.bgColor} ${chip.iconColor}`}
            >
              <chip.icon className="h-4 pl-0.5" />
              <span>{chip.label}</span>
            </Link>
          ))}
        </div>
      )}

        <Card className="border-border/50 shadow-sm border-border/60">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <CardTitle className="text-lg">Needs Attention</CardTitle>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="destructive">Overdue: {upcomingAttention?.counts?.overdue || 0}</Badge>
              <Badge variant="secondary">Due soon: {upcomingAttention?.counts?.due_soon || 0}</Badge>
              <Badge variant="outline">Upcoming: {upcomingAttention?.counts?.upcoming || 0}</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {(upcomingAttention?.items?.length || 0) === 0 ? (
            <p className="text-sm text-muted-foreground">No urgent or upcoming items right now.</p>
          ) : (
            upcomingAttention?.items?.slice(0, 8).map((entry) => (
              <Link
                key={`${entry.kind}-${entry.id}`}
                to={entry.path}
                className="flex items-center justify-between rounded-lg border bg-secondary/20 p-3 hover:bg-secondary/40 transition-colors"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{entry.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{entry.subtitle || entry.kind.toUpperCase()}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{entry.status.replace("_", " ")}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.due_date ? formatDatePK(entry.due_date) : "No due date"}
                  </p>
                </div>
              </Link>
            ))
          )}
        </CardContent>
      </Card>

      

      <div className="grid gap-4 md:grid-cols-6">
        <Card className="border-none shadow-sm bg-primary/5 border-border/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total Documents</CardTitle>
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
              <FileText className="w-4 h-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{documents.length}</div>
            <p className="text-xs text-muted-foreground mt-1">Recent imports from upload, Gmail, Outlook, and WhatsApp.</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50 border-border/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Open Items</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Package className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{openItems}</div>
            <p className="text-xs text-muted-foreground mt-1">{summary?.overdue || 0} overdue â€¢ {summary?.high_urgency || 0} high urgency</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50 border-border/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Utility Upcoming</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Zap className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{utilityAnalytics?.upcoming_due?.length || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">{utilityAnalytics?.bills_overdue || 0} overdue bills</p>              {utilityAnalytics?.recent_anomalies && utilityAnalytics.recent_anomalies.length > 0 ? (
                <div className="mt-2 inline-flex items-center rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-600/20">
                  {utilityAnalytics.recent_anomalies.length} anomal{utilityAnalytics.recent_anomalies.length === 1 ? 'y' : 'ies'} detected
                </div>
              ) : null}          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50 border-border/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Fuel this month</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Fuel className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{formatPKR(summary?.fuel?.total_spend_this_month || 0)}</div>
            <p className="text-xs mt-1 text-muted-foreground">{summary?.fuel?.anomaly_detected ? summary?.fuel?.anomaly_message || "Anomaly detected" : "On track this month"}</p>
            <div className="mt-2">
              <Button variant="ghost" size="sm" asChild>
                <Link to="/fuel">Open Fuel</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50 border-border/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Medications</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Pill className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{summary?.medications?.active_count || 0} active</div>
            <p className={`text-xs mt-1 ${((summary?.medications?.due_for_refill_count || 0) > 0) ? "text-destructive" : "text-emerald-600"}`}>
              {(summary?.medications?.due_for_refill_count || 0) > 0 ? "Refill due" : "All stocked"}
            </p>
            <div className="mt-2">
              <Button variant="ghost" size="sm" asChild>
                <Link to="/medications">Open Medications</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50 border-border/60">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Resolved</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <ArrowUpRight className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{summary?.resolved || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">Total completed action items</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/50 shadow-sm border-border/60">
        <CardHeader>
          <CardTitle className="text-base">AI monthly summary</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground whitespace-pre-wrap">{lastMonthSummary}</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-7">
        <Card className="md:col-span-4 border-border/50 shadow-sm border-border/60">
          <CardHeader>
            <CardTitle>Document uploads (last 6 months)</CardTitle>
          </CardHeader>
          <CardContent className="pl-0">
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--color-primary)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="var(--color-primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="name" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(value) => formatPKRCompact(value as number)} />
                  <Tooltip contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
                  <Area type="monotone" dataKey="total" stroke="var(--color-primary)" strokeWidth={2} fillOpacity={1} fill="url(#colorTotal)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-3 border-border/50 shadow-sm border-border/60">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Documents</CardTitle>
            <Button variant="ghost" size="sm" className="text-xs" asChild>
              <Link to="/documents">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="space-y-5">
              {recentDocs.length === 0 ? (
                <p className="text-sm text-muted-foreground">No documents yet. Upload your first file to get started.</p>
              ) : (
                recentDocs.map((doc) => (
                  <Link key={doc.id} to={`/documents/${doc.id}`} className="flex items-center justify-between group">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-secondary flex items-center justify-center group-hover:bg-primary/10 transition-colors shrink-0">
                        <FileText className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium leading-none truncate">{doc.title}</p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal uppercase">{doc.source}</Badge>
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {formatDatePK(doc.created_at)}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-medium shrink-0">
                      <span className="text-emerald-500 bg-emerald-500/10 px-2 py-1 rounded-full">
                        {doc.ai_processed ? "Processed" : "Pending"}
                      </span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}







