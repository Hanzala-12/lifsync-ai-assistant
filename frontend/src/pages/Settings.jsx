import { useEffect, useState } from "react";
import { Mail, Loader2, CheckCircle } from "lucide-react";
import toast from "react-hot-toast";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";

import { getGmailAuthUrl, getGmailStatus, syncGmail } from "../api/gmail";
import { useAuth } from "../hooks/useAuth";

export default function Settings() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    // Check URL parameters for OAuth completion
    if (searchParams.get("gmail_connected") === "true") {
      toast.success("Gmail connected successfully!");
      setSearchParams({});
    } else if (searchParams.get("error") === "gmail_failed") {
      const detail = searchParams.get("error_detail");
      toast.error(detail || "Failed to connect Gmail. Please try again.");
      setSearchParams({});
    }

    loadStatus();
  }, [searchParams, setSearchParams]);

  const loadStatus = async () => {
    try {
      setIsLoading(true);
      const res = await getGmailStatus();
      setStatus(res);
    } catch (error) {
      console.error("Failed to load Gmail status:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnect = async () => {
    try {
      setIsConnecting(true);
      const res = await getGmailAuthUrl();
      if (res.url) {
        window.location.href = res.url;
      } else {
        toast.error(res.error || "Could not generate setup link");
      }
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Setup failed");
    } finally {
      setIsConnecting(false);
    }
  };

  const handleSync = async () => {
    try {
      setIsSyncing(true);
      toast("Syncing messages, this may take a moment...", { icon: "⏳" });
      const res = await syncGmail();
      toast.success(`Sync complete! Processed ${res.emails_processed} emails.`);
      loadStatus();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Sync failed");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-brand-ink">Settings</h1>

      <section className="rounded-2xl bg-white p-4 shadow-soft">
        <h2 className="text-lg font-semibold text-brand-ink">Profile</h2>
        <div className="mt-4 space-y-2 text-sm text-slate-700">
           <p><span className="font-semibold text-slate-900">Name:</span> {user?.full_name}</p>
           <p><span className="font-semibold text-slate-900">Email:</span> {user?.email}</p>
        </div>
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-soft">
        <div className="flex items-center gap-2">
          <Mail className="h-5 w-5 text-brand-clay" />
          <h2 className="text-lg font-semibold text-brand-ink">Gmail Connection</h2>
        </div>
        <p className="mt-2 text-sm text-slate-500">Connect Gmail to scan incoming life admin emails automatically.</p>
        
        <div className="mt-4">
          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking status...
            </div>
          ) : status?.connected ? (
             <div className="space-y-4">
                <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700">
                  <CheckCircle className="h-5 w-5" />
                  Connected since {status.connected_at ? format(new Date(status.connected_at), "PPP") : "recently"}.
                </div>
                <button 
                  className="rounded-xl bg-brand-ink px-4 py-2 font-semibold text-white disabled:opacity-50" 
                  onClick={handleSync}
                  disabled={isSyncing}
                  type="button"
                >
                  {isSyncing ? "Scanning emails..." : "Sync Last 50 Emails Now"}
                </button>
             </div>
          ) : (
             <button 
                className="rounded-xl bg-brand-ink px-4 py-2 font-semibold text-white disabled:opacity-50" 
                onClick={handleConnect}
                disabled={isConnecting}
                type="button"
              >
                {isConnecting ? "Redirecting..." : "Connect Gmail"}
              </button>
          )}
        </div>
      </section>
    </div>
  );
}
