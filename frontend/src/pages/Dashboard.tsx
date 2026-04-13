import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, Clock, FileText, Fuel, Package, Pill, Zap } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError } from "@/lib/api";
import {
  DocumentItem,
  getItemsSummary,
  getLatestReport,
  getUtilityAnalytics,
  ItemsSummary,
  listDocuments,
  listItems,
  UtilityAnalytics,
} from "@/lib/services";

function buildDocumentTrend(documents: DocumentItem[]) {
  const now = new Date();
  const months: Array<{ key: string; label: string }> = [];
  for (let i = 5; i >= 0; i -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`,
      label: date.toLocaleString("en-US", { month: "short" }),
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
  const [summary, setSummary] = useState<ItemsSummary | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [openItems, setOpenItems] = useState<number>(0);
  const [utilityAnalytics, setUtilityAnalytics] = useState<UtilityAnalytics | null>(null);
  const [lastMonthSummary, setLastMonthSummary] = useState<string>("");

  const chartData = useMemo(() => buildDocumentTrend(documents), [documents]);
  const recentDocs = documents.slice(0, 4);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboard() {
      try {
        setIsLoading(true);
        const [summaryData, documentsData, itemsData, utilityData, latestReport] = await Promise.all([
          getItemsSummary(),
          listDocuments(1, 80),
          listItems({ resolved: false }),
          getUtilityAnalytics(),
          getLatestReport().catch(() => null),
        ]);

        if (cancelled) {
          return;
        }

        setSummary(summaryData);
        setDocuments(documentsData.items);
        setOpenItems(itemsData.items.length);
        setUtilityAnalytics(utilityData);
        setLastMonthSummary(latestReport?.ai_summary || "No monthly summary available yet.");
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof ApiError ? error.message : "Failed to load dashboard";
          toast.error(message);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading dashboard...</div>;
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

      <div className="grid gap-4 md:grid-cols-6">
        <Card className="border-none shadow-sm bg-primary/5">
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

        <Card className="border-none shadow-sm bg-secondary/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Open Items</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Package className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{openItems}</div>
            <p className="text-xs text-muted-foreground mt-1">{summary?.overdue || 0} overdue • {summary?.high_urgency || 0} high urgency</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Utility Upcoming</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Zap className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{utilityAnalytics?.upcoming_due?.length || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">{utilityAnalytics?.bills_overdue || 0} overdue bills</p>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Fuel this month</CardTitle>
            <div className="w-8 h-8 rounded-full bg-background flex items-center justify-center shadow-sm">
              <Fuel className="w-4 h-4 text-foreground" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">PKR {(summary?.fuel?.total_spend_this_month || 0).toLocaleString()}</div>
            <p className="text-xs mt-1 text-muted-foreground">{summary?.fuel?.anomaly_detected ? summary?.fuel?.anomaly_message || "Anomaly detected" : "On track this month"}</p>
            <div className="mt-2">
              <Button variant="ghost" size="sm" asChild>
                <Link to="/fuel">Open Fuel</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-none shadow-sm bg-secondary/50">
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

        <Card className="border-none shadow-sm bg-secondary/50">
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

      <Card className="border-border/50 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">AI monthly summary</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground whitespace-pre-wrap">{lastMonthSummary}</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-7">
        <Card className="md:col-span-4 border-border/50 shadow-sm">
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
                  <YAxis stroke="#888888" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={{ borderRadius: "8px", border: "none", boxShadow: "0 4px 12px rgba(0,0,0,0.1)" }} />
                  <Area type="monotone" dataKey="total" stroke="var(--color-primary)" strokeWidth={2} fillOpacity={1} fill="url(#colorTotal)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="md:col-span-3 border-border/50 shadow-sm">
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
                            <Clock className="w-3 h-3" /> {formatDistanceToNow(new Date(doc.created_at), { addSuffix: true })}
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
