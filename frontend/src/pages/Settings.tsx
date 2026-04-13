import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail, ShieldCheck, Smartphone } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";
import { formatDatePK, formatDateTimePK } from "@/lib/format";
import {
  getGmailAuthUrl,
  getGmailStatus,
  getOutlookAuthUrl,
  getOutlookStatus,
  getVapidPublicKey,
  IntegrationStatus,
  subscribePush,
  syncGmail,
  syncOutlook,
  unsubscribePush,
} from "@/lib/services";
import { registerServiceWorker, requestNotificationPermission, subscribeToNotifications } from "@/services/pushNotifications";

const disconnectedStatus: IntegrationStatus = {
  connected: false,
  connected_at: null,
};

function formatConnectedAt(value: string | null) {
  if (!value) {
    return "Not connected yet";
  }
  return formatDateTimePK(value);
}

export function Settings() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();

  const [isLoading, setIsLoading] = useState(true);
  const [gmailStatus, setGmailStatus] = useState<IntegrationStatus>(disconnectedStatus);
  const [outlookStatus, setOutlookStatus] = useState<IntegrationStatus>(disconnectedStatus);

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
      toast.success("Gmail connected successfully.");
    } else if (outlookConnected) {
      toast.success("Outlook connected successfully.");
    } else if (gmailFailed) {
      toast.error(searchParams.get("error_detail") || "Failed to connect Gmail.");
    } else if (outlookFailed) {
      toast.error(searchParams.get("error_detail") || "Failed to connect Outlook.");
    }

    if (gmailConnected || outlookConnected || gmailFailed || outlookFailed) {
      setSearchParams({}, { replace: true });
    }

    loadStatuses();
    loadPushStatus();
  }, [searchKey, setSearchParams]);

  async function loadStatuses() {
    try {
      setIsLoading(true);
      const [gmailResult, outlookResult] = await Promise.allSettled([getGmailStatus(), getOutlookStatus()]);

      if (gmailResult.status === "fulfilled") {
        setGmailStatus(gmailResult.value);
      } else {
        setGmailStatus(disconnectedStatus);
      }

      if (outlookResult.status === "fulfilled") {
        setOutlookStatus(outlookResult.value);
      } else {
        setOutlookStatus(disconnectedStatus);
      }
    } finally {
      setIsLoading(false);
    }
  }

  async function loadPushStatus() {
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
  }

  async function handleConnectGmail() {
    try {
      setIsGmailConnecting(true);
      const response = await getGmailAuthUrl();
      window.location.href = response.url;
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to start Gmail setup";
      toast.error(message);
    } finally {
      setIsGmailConnecting(false);
    }
  }

  async function handleConnectOutlook() {
    try {
      setIsOutlookConnecting(true);
      const response = await getOutlookAuthUrl();
      window.location.href = response.url;
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to start Outlook setup";
      toast.error(message);
    } finally {
      setIsOutlookConnecting(false);
    }
  }

  async function handleGmailSync() {
    try {
      setIsGmailSyncing(true);
      const response = await syncGmail();
      toast.success(`Gmail sync complete. Processed ${response.emails_processed} email(s).`);
      await loadStatuses();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Gmail sync failed";
      toast.error(message);
    } finally {
      setIsGmailSyncing(false);
    }
  }

  async function handleOutlookSync() {
    try {
      setIsOutlookSyncing(true);
      const response = await syncOutlook();
      toast.success(`Outlook sync complete. Processed ${response.emails_processed} email(s).`);
      await loadStatuses();
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Outlook sync failed";
      toast.error(message);
    } finally {
      setIsOutlookSyncing(false);
    }
  }

  async function handleSyncAll() {
    const tasks: Array<Promise<{ message: string; emails_processed: number }>> = [];
    if (gmailStatus.connected) {
      tasks.push(syncGmail());
    }
    if (outlookStatus.connected) {
      tasks.push(syncOutlook());
    }

    if (tasks.length === 0) {
      toast.error("Connect Gmail or Outlook first.");
      return;
    }

    try {
      setIsSyncingAll(true);
      const results = await Promise.allSettled(tasks);
      const success = results.filter((result) => result.status === "fulfilled");
      const failure = results.filter((result) => result.status === "rejected");
      const totalProcessed = success.reduce((sum, result) => {
        if (result.status === "fulfilled") {
          return sum + (result.value.emails_processed || 0);
        }
        return sum;
      }, 0);

      if (success.length > 0) {
        toast.success(`Synced ${success.length} source(s), processed ${totalProcessed} email(s).`);
      }
      if (failure.length > 0) {
        toast.error(`${failure.length} source(s) failed during sync.`);
      }

      await loadStatuses();
    } finally {
      setIsSyncingAll(false);
    }
  }

  async function handlePushToggle() {
    try {
      setIsPushLoading(true);

      if (!pushEnabled) {
        const permission = await requestNotificationPermission();
        if (permission !== "granted") {
          toast.error("Notification permission was not granted.");
          return;
        }

        await registerServiceWorker();
        const keyResponse = await getVapidPublicKey();
        const payload = await subscribeToNotifications(keyResponse.public_key);
        await subscribePush(payload);
        setPushEnabled(true);
        toast.success("Push notifications enabled.");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPushEnabled(false);
      toast.success("Push notifications disabled.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to update push notifications";
      toast.error(message);
    } finally {
      setIsPushLoading(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground mt-1">Manage your account, integrations, and notification channels.</p>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="bg-secondary/50 p-1 rounded-xl">
          <TabsTrigger value="profile" className="rounded-lg px-6">Profile</TabsTrigger>
          <TabsTrigger value="integrations" className="rounded-lg px-6">Integrations</TabsTrigger>
          <TabsTrigger value="notifications" className="rounded-lg px-6">Notifications</TabsTrigger>
          <TabsTrigger value="security" className="rounded-lg px-6">Security</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-6">
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle>Profile Information</CardTitle>
              <CardDescription>Read-only account info from your current authenticated session.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between border rounded-lg p-3 bg-secondary/20">
                <span className="text-muted-foreground">Full Name</span>
                <span className="font-medium">{user?.full_name || "Not set"}</span>
              </div>
              <div className="flex items-center justify-between border rounded-lg p-3 bg-secondary/20">
                <span className="text-muted-foreground">Email</span>
                <span className="font-medium">{user?.email || "Unknown"}</span>
              </div>
              <div className="flex items-center justify-between border rounded-lg p-3 bg-secondary/20">
                <span className="text-muted-foreground">Account Created</span>
                <span className="font-medium">{user?.created_at ? formatDatePK(user.created_at) : "Unknown"}</span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integrations" className="space-y-6">
          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>Email Integrations</CardTitle>
                <CardDescription>Connect Gmail/Outlook and sync recent emails into documents.</CardDescription>
              </div>
              <Button onClick={handleSyncAll} disabled={isSyncingAll || isLoading}>
                {isSyncingAll ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Sync All
              </Button>
            </CardHeader>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="border-border/50 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Mail className="w-4 h-4" /> Gmail
                </CardTitle>
                <CardDescription>Connected: {formatConnectedAt(gmailStatus.connected_at)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {isLoading ? (
                  <div className="text-sm text-muted-foreground flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Checking Gmail status...
                  </div>
                ) : gmailStatus.connected ? (
                  <div className="space-y-3">
                    <Badge className="bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border-none gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Connected
                    </Badge>
                    <Button onClick={handleGmailSync} disabled={isGmailSyncing || isSyncingAll}>
                      {isGmailSyncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      Sync Last 50 Emails
                    </Button>
                  </div>
                ) : (
                  <Button onClick={handleConnectGmail} disabled={isGmailConnecting || isSyncingAll}>
                    {isGmailConnecting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Connect Gmail
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="border-border/50 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Mail className="w-4 h-4" /> Outlook
                </CardTitle>
                <CardDescription>Connected: {formatConnectedAt(outlookStatus.connected_at)}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {isLoading ? (
                  <div className="text-sm text-muted-foreground flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Checking Outlook status...
                  </div>
                ) : outlookStatus.connected ? (
                  <div className="space-y-3">
                    <Badge className="bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 border-none gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Connected
                    </Badge>
                    <Button onClick={handleOutlookSync} disabled={isOutlookSyncing || isSyncingAll}>
                      {isOutlookSyncing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      Sync Last 50 Emails
                    </Button>
                  </div>
                ) : (
                  <Button onClick={handleConnectOutlook} disabled={isOutlookConnecting || isSyncingAll}>
                    {isOutlookConnecting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Connect Outlook
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-6">
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="w-4 h-4" /> Push Notifications
              </CardTitle>
              <CardDescription>Receive reminder alerts in the browser, even when the tab is not focused.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <Badge variant={pushEnabled ? "secondary" : "outline"} className={pushEnabled ? "bg-emerald-500/10 text-emerald-600 border-none" : ""}>
                {pushEnabled ? "Enabled" : "Disabled"}
              </Badge>
              <Button onClick={handlePushToggle} disabled={isPushLoading}>
                {isPushLoading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                {pushEnabled ? "Disable Push" : "Enable Push"}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="space-y-6">
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" /> Session Security
              </CardTitle>
              <CardDescription>This build uses JWT-based session auth with protected routes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>Token-based authentication is active for all API calls in authenticated routes.</p>
              <p>Unauthorized responses automatically clear the saved session token and return you to login.</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
