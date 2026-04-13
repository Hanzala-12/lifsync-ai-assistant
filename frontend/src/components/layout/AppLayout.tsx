import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { FileText, LayoutDashboard, Package, Plus, UploadCloud, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { DATA_UPDATED_EVENT } from "@/lib/api";
import { clearDemoData, getDemoStatus } from "@/lib/services";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { AIAssistant } from "../AIAssistant";
import { OfflineBanner } from "./OfflineBanner";
import { cn } from "@/lib/utils";

const DEMO_STATUS_EVENT = "lifesync:demo-status-changed";
const LAST_SYNC_STORAGE_KEY = "lifesync:last_synced_at";

function formatLastUpdatedLabel(value: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    return "just now";
  }

  const diffMs = Date.now() - parsed.getTime();
  if (diffMs < 60_000) {
    return "just now";
  }

  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) {
    return `${diffMinutes} minute(s) ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} hour(s) ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day(s) ago`;
}

const mobileNavItems = [
  { name: "Home", href: "/dashboard", icon: LayoutDashboard },
  { name: "Docs", href: "/documents", icon: FileText },
  { name: "Upload", href: "/upload", icon: UploadCloud },
  { name: "Items", href: "/items", icon: Package },
  { name: "Utility", href: "/utility", icon: Zap },
];

export function AppLayout() {
  const location = useLocation();
  const isMailRoute = location.pathname.startsWith("/mail");
  const [demoActive, setDemoActive] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    if (typeof window === "undefined") {
      return new Date().toISOString();
    }
    return window.localStorage.getItem(LAST_SYNC_STORAGE_KEY) || new Date().toISOString();
  });
  const [clockTick, setClockTick] = useState(() => Date.now());

  const isStale = useMemo(() => {
    const parsed = new Date(lastSyncedAt);
    if (!Number.isFinite(parsed.getTime())) {
      return false;
    }
    return Date.now() - parsed.getTime() > 3_600_000;
  }, [lastSyncedAt, clockTick]);

  const lastUpdatedLabel = useMemo(() => formatLastUpdatedLabel(lastSyncedAt), [lastSyncedAt, clockTick]);

  useEffect(() => {
    let cancelled = false;

    async function refreshDemoStatus() {
      try {
        const status = await getDemoStatus();
        if (!cancelled) {
          setDemoActive(Boolean(status.active));
        }
      } catch {
        if (!cancelled) {
          setDemoActive(false);
        }
      }
    }

    function handleDemoStatusChanged(event: Event) {
      const detail = (event as CustomEvent<{ active?: boolean }>).detail;
      if (typeof detail?.active === "boolean") {
        setDemoActive(detail.active);
        return;
      }
      void refreshDemoStatus();
    }

    void refreshDemoStatus();
    window.addEventListener(DEMO_STATUS_EVENT, handleDemoStatusChanged as EventListener);

    return () => {
      cancelled = true;
      window.removeEventListener(DEMO_STATUS_EVENT, handleDemoStatusChanged as EventListener);
    };
  }, []);

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
    }

    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    function handleDataUpdated(event: Event) {
      const detail = (event as CustomEvent<{ last_synced_at?: string }>).detail;
      const nextValue = typeof detail?.last_synced_at === "string" ? detail.last_synced_at : new Date().toISOString();
      setLastSyncedAt(nextValue);
      window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, nextValue);
    }

    window.addEventListener(DATA_UPDATED_EVENT, handleDataUpdated as EventListener);
    return () => {
      window.removeEventListener(DATA_UPDATED_EVENT, handleDataUpdated as EventListener);
    };
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setClockTick(Date.now());
    }, 60000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  async function handleClearDemo() {
    try {
      setClearingDemo(true);
      await clearDemoData();
      setDemoActive(false);
      window.dispatchEvent(new CustomEvent(DEMO_STATUS_EVENT, { detail: { active: false } }));
      toast.success("Demo data cleared.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to clear demo data";
      toast.error(message);
    } finally {
      setClearingDemo(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground selection:bg-primary/20">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Header />
        <OfflineBanner isOnline={isOnline} isStale={isStale} lastUpdatedLabel={lastUpdatedLabel} />
        {demoActive ? (
          <div className="border-b border-amber-300/60 bg-amber-100/70 text-amber-900">
            <div className="mx-auto flex w-full items-center justify-between gap-3 px-6 py-2 md:px-8">
              <p className="text-sm">
                Demo mode is active. Sample records are shown across dashboard modules.
              </p>
              <Button variant="secondary" size="sm" onClick={handleClearDemo} disabled={clearingDemo}>
                {clearingDemo ? "Clearing..." : "Clear demo"}
              </Button>
            </div>
          </div>
        ) : null}
        <main className={cn(
          "flex-1 overflow-y-auto w-full pb-24 md:pb-0",
          !isMailRoute && "p-6 md:p-8"
        )}>
          <div className={cn("w-full mx-auto", !isMailRoute && "max-w-6xl")}>
            <div className="mb-3 flex justify-end text-xs text-muted-foreground">
              Last updated {lastUpdatedLabel}
            </div>
            <Outlet />
          </div>
        </main>

        <Button
          asChild
          size="icon"
          className="fixed bottom-24 left-4 z-40 h-12 w-12 rounded-full shadow-xl md:hidden"
        >
          <Link to="/upload" aria-label="Quick add">
            <Plus className="w-5 h-5" />
          </Link>
        </Button>

        <nav className="fixed bottom-0 left-0 right-0 z-30 border-t bg-background/95 backdrop-blur md:hidden">
          <div className="grid grid-cols-5">
            {mobileNavItems.map((item) => (
              <NavLink
                key={item.href}
                to={item.href}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium text-muted-foreground",
                    isActive && "text-primary"
                  )
                }
              >
                <item.icon className="w-4 h-4" />
                <span>{item.name}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
      <AIAssistant />
    </div>
  );
}
