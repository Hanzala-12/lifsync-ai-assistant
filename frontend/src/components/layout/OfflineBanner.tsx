import { AlertTriangle, WifiOff } from "lucide-react";

type OfflineBannerProps = {
  isOnline: boolean;
  isStale: boolean;
  lastUpdatedLabel: string;
};

export function OfflineBanner({ isOnline, isStale, lastUpdatedLabel }: OfflineBannerProps) {
  if (!isOnline) {
    return (
      <div className="border-b border-destructive/30 bg-destructive/10 text-destructive">
        <div className="mx-auto flex w-full items-center gap-2 px-6 py-2 text-sm md:px-8">
          <WifiOff className="h-4 w-4" />
          <span>You are offline. Showing cached data from {lastUpdatedLabel}.</span>
        </div>
      </div>
    );
  }

  if (!isStale) {
    return null;
  }

  return (
    <div className="border-b border-amber-300/50 bg-amber-100/70 text-amber-900">
      <div className="mx-auto flex w-full items-center gap-2 px-6 py-2 text-sm md:px-8">
        <AlertTriangle className="h-4 w-4" />
        <span>Data is stale (last updated {lastUpdatedLabel}). Refresh to get the latest updates.</span>
      </div>
    </div>
  );
}
