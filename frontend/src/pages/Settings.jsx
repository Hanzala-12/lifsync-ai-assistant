import { useEffect, useState } from "react";
import { Mail, Loader2, CheckCircle } from "lucide-react";
import toast from "react-hot-toast";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";

import { getGmailAuthUrl, getGmailStatus, syncGmail } from "../api/gmail";
import { getOutlookAuthUrl, getOutlookStatus, syncOutlook } from "../api/outlook";
import { getVapidPublicKey, subscribePush, unsubscribePush } from "../api/push";
import { useAuth } from "../hooks/useAuth";
import { registerServiceWorker, requestPermission, subscribeToNotifications } from "../services/pushNotifications";

export default function Settings() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();
  const [gmailStatus, setGmailStatus] = useState(null);
  const [outlookStatus, setOutlookStatus] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isGmailConnecting, setIsGmailConnecting] = useState(false);
  const [isOutlookConnecting, setIsOutlookConnecting] = useState(false);
  const [isGmailSyncing, setIsGmailSyncing] = useState(false);
  const [isOutlookSyncing, setIsOutlookSyncing] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [isPushLoading, setIsPushLoading] = useState(false);

  useEffect(() => {
    const gmailConnected = searchParams.get("gmail_connected") === "true";
    const outlookConnected = searchParams.get("outlook_connected") === "true";
    const gmailFailed = searchParams.get("error") === "gmail_failed";
    const outlookFailed = searchParams.get("error") === "outlook_failed";

    if (gmailConnected) {
      toast.success("Gmail connected successfully!");
    } else if (outlookConnected) {
      toast.success("Outlook connected successfully!");
    } else if (gmailFailed) {
      const detail = searchParams.get("error_detail");
      toast.error(detail || "Failed to connect Gmail. Please try again.");
    } else if (outlookFailed) {
      const detail = searchParams.get("error_detail");
      toast.error(detail || "Failed to connect Outlook. Please try again.");
    }

    if (gmailConnected || outlookConnected || gmailFailed || outlookFailed) {
      setSearchParams({}, { replace: true });
    }

    loadStatus();
    loadPushStatus();
  }, [searchKey, setSearchParams]);

  const loadPushStatus = async () => {
    if (!("serviceWorker" in navigator)) {
      setPushEnabled(false);
      return;
    }

    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      setPushEnabled(Boolean(subscription));
    } catch {
      setPushEnabled(false);
    }
  };

  const loadStatus = async () => {
    const disconnected = { connected: false, connected_at: null };

    try {
      setIsLoading(true);
      const [gmailRes, outlookRes] = await Promise.allSettled([getGmailStatus(), getOutlookStatus()]);

      if (gmailRes.status === "fulfilled") {
        setGmailStatus(gmailRes.value);
      } else {
        console.error("Failed to load Gmail status:", gmailRes.reason);
        setGmailStatus(disconnected);
      }

      if (outlookRes.status === "fulfilled") {
        setOutlookStatus(outlookRes.value);
      } else {
        console.error("Failed to load Outlook status:", outlookRes.reason);
        setOutlookStatus(disconnected);
      }
    } catch (error) {
      console.error("Failed to load connection status:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleConnectGmail = async () => {
    try {
      setIsGmailConnecting(true);
      const res = await getGmailAuthUrl();
      if (res.url) {
        window.location.href = res.url;
      } else {
        toast.error(res.error || "Could not generate setup link");
      }
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Setup failed");
    } finally {
      setIsGmailConnecting(false);
    }
  };

  const handleConnectOutlook = async () => {
    try {
      setIsOutlookConnecting(true);
      const res = await getOutlookAuthUrl();
      if (res.url) {
        window.location.href = res.url;
      } else {
        toast.error(res.error || "Could not generate setup link");
      }
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Outlook setup failed");
    } finally {
      setIsOutlookConnecting(false);
    }
  };

  const handleGmailSync = async () => {
    try {
      setIsGmailSyncing(true);
      const res = await syncGmail();
      toast.success(`Gmail sync complete! Processed ${res.emails_processed} emails.`);
      loadStatus();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Gmail sync failed");
    } finally {
      setIsGmailSyncing(false);
    }
  };

  const handleOutlookSync = async () => {
    try {
      setIsOutlookSyncing(true);
      const res = await syncOutlook();
      toast.success(`Outlook sync complete! Processed ${res.emails_processed} emails.`);
      loadStatus();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Outlook sync failed");
    } finally {
      setIsOutlookSyncing(false);
    }
  };

  const handleSyncAll = async () => {
    const tasks = [];
    if (gmailStatus?.connected) tasks.push(syncGmail());
    if (outlookStatus?.connected) tasks.push(syncOutlook());
    if (tasks.length === 0) {
      toast.error("Connect Gmail or Outlook first");
      return;
    }

    try {
      setIsSyncingAll(true);
      const results = await Promise.allSettled(tasks);
      const success = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.length - success;
      if (success > 0) {
        toast.success(`Sync all completed. ${success} source(s) synced.`);
      }
      if (failed > 0) {
        toast.error(`${failed} source(s) failed to sync.`);
      }
      loadStatus();
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handlePushToggle = async () => {
    try {
      setIsPushLoading(true);

      if (!pushEnabled) {
        const permission = await requestPermission();
        if (permission !== "granted") {
          toast.error("Notification permission was not granted");
          return;
        }

        await registerServiceWorker();
        const keyResponse = await getVapidPublicKey();
        const payload = await subscribeToNotifications(keyResponse.public_key);
        await subscribePush(payload);
        setPushEnabled(true);
        toast.success("Push notifications enabled");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await unsubscribePush({ endpoint: subscription.endpoint });
        await subscription.unsubscribe();
      }
      setPushEnabled(false);
      toast.success("Push notifications disabled");
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Failed to update push notifications");
    } finally {
      setIsPushLoading(false);
    }
  };

  const renderConnectionBlock = ({
    title,
    status,
    isConnecting,
    isSyncing,
    onConnect,
    onSync,
  }) => (
    <section className="surface-card p-4">
      <div className="flex items-center gap-2">
        <Mail className="h-5 w-5 text-[var(--color-accent)]" />
        <h2 className="text-lg font-semibold text-[var(--color-text)]">{title}</h2>
      </div>
      <div className="mt-3">
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking status...
          </div>
        ) : status?.connected ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-[rgba(76,175,80,0.35)] bg-[rgba(76,175,80,0.14)] p-3 text-sm text-[var(--color-low)]">
              <CheckCircle className="h-5 w-5" />
              Connected since {status.connected_at ? format(new Date(status.connected_at), "PPP") : "recently"}.
            </div>
            <button
              className="btn-primary font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onSync}
              disabled={isSyncing || isSyncingAll}
              type="button"
            >
              {isSyncing ? "Syncing..." : "Sync Last 50 Emails"}
            </button>
          </div>
        ) : (
          <button
            className="btn-primary font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onConnect}
            disabled={isConnecting || isSyncingAll}
            type="button"
          >
            {isConnecting ? "Redirecting..." : `Connect ${title.replace(" Connection", "")}`}
          </button>
        )}
      </div>
    </section>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="text-2xl font-bold text-[var(--color-text)]">Settings</h1>

      <section className="surface-card p-4">
        <h2 className="text-lg font-semibold text-[var(--color-text)]">Profile</h2>
        <div className="mt-4 space-y-2 text-sm muted">
           <p><span className="font-semibold text-[var(--color-text)]">Name:</span> {user?.full_name}</p>
           <p><span className="font-semibold text-[var(--color-text)]">Email:</span> {user?.email}</p>
        </div>
      </section>

      <section className="surface-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-text)]">Email Integrations</h2>
            <p className="text-sm muted">Connect Gmail and Outlook. Use Sync all to ingest both sources in parallel.</p>
          </div>
          <button
            className="btn-primary font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            onClick={handleSyncAll}
            disabled={isSyncingAll || isLoading}
          >
            {isSyncingAll ? "Syncing all..." : "Sync all"}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {renderConnectionBlock({
          title: "Gmail Connection",
          status: gmailStatus,
          isConnecting: isGmailConnecting,
          isSyncing: isGmailSyncing,
          onConnect: handleConnectGmail,
          onSync: handleGmailSync,
        })}
        {renderConnectionBlock({
          title: "Outlook Connection",
          status: outlookStatus,
          isConnecting: isOutlookConnecting,
          isSyncing: isOutlookSyncing,
          onConnect: handleConnectOutlook,
          onSync: handleOutlookSync,
        })}
      </div>

      <section className="surface-card p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-text)]">Push notifications</h2>
            <p className="text-sm muted">Get browser reminders even when the tab is closed.</p>
          </div>
          <button
            type="button"
            onClick={handlePushToggle}
            disabled={isPushLoading}
            className={`rounded-xl px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
              pushEnabled ? "bg-[var(--color-low)]" : "bg-[var(--color-accent)]"
            }`}
          >
            {isPushLoading ? "Updating..." : pushEnabled ? "Enabled" : "Enable"}
          </button>
        </div>
      </section>
    </div>
  );
}
