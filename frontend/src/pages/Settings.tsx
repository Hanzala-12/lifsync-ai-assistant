import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail, Save, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { ApiError } from "@/lib/api";
import { formatDatePK, formatDateTimePK } from "@/lib/format";
import {
  createKnownSender,
  deleteKnownSender,
  getGmailAuthUrl,
  getGmailStatus,
  getNotificationPreferences,
  getOutlookAuthUrl,
  getOutlookStatus,
  getVapidPublicKey,
  IntegrationStatus,
  KnownSenderRule,
  listKnownSenders,
  subscribePush,
  syncGmail,
  syncOutlook,
  unsubscribePush,
  updateNotificationPreferences,
  getAIUsage,
  AIUsageResponse,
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
  const [aiUsage, setAiUsage] = useState<AIUsageResponse | null>(null);
  const [aiUsageLoading, setAiUsageLoading] = useState(true);
  const [gmailStatus, setGmailStatus] = useState<IntegrationStatus>(disconnectedStatus);
  const [outlookStatus, setOutlookStatus] = useState<IntegrationStatus>(disconnectedStatus);

  const [isGmailConnecting, setIsGmailConnecting] = useState(false);
  const [isOutlookConnecting, setIsOutlookConnecting] = useState(false);
  const [isGmailSyncing, setIsGmailSyncing] = useState(false);
  const [isOutlookSyncing, setIsOutlookSyncing] = useState(false);
  const [isSyncingAll, setIsSyncingAll] = useState(false);

  const [pushEnabled, setPushEnabled] = useState(false);
  const [isPushLoading, setIsPushLoading] = useState(false);
  const [preferencesLoading, setPreferencesLoading] = useState(true);
  const [preferencesSaving, setPreferencesSaving] = useState(false);
  const [webPushEnabled, setWebPushEnabled] = useState(true);
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [knownSenders, setKnownSenders] = useState<KnownSenderRule[]>([]);
  const [knownSendersLoading, setKnownSendersLoading] = useState(true);
  const [savingKnownSender, setSavingKnownSender] = useState(false);
  const [deletingKnownSenderId, setDeletingKnownSenderId] = useState<string | null>(null);
  const [senderDomain, setSenderDomain] = useState("");
  const [senderDocumentType, setSenderDocumentType] = useState<KnownSenderRule["document_type"]>("utility_bill");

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
    void loadNotificationPreferences();
    void loadKnownSenderRules();
    void loadAIUsage();
  }, [searchKey, setSearchParams]);

  async function loadAIUsage() {
    try {
      setAiUsageLoading(true);
      const data = await getAIUsage();
      setAiUsage(data);
    } catch {
      setAiUsage(null);
    } finally {
      setAiUsageLoading(false);
    }
  }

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

  async function loadNotificationPreferences() {
    try {
      setPreferencesLoading(true);
      const response = await getNotificationPreferences();
      setWebPushEnabled(response.web_push_enabled);
      setWhatsappEnabled(response.whatsapp_enabled);
      setWhatsappNumber(response.whatsapp_number || "");
    } catch {
      setWebPushEnabled(true);
      setWhatsappEnabled(false);
      setWhatsappNumber("");
    } finally {
      setPreferencesLoading(false);
    }
  }

  async function loadKnownSenderRules() {
    try {
      setKnownSendersLoading(true);
      const response = await listKnownSenders();
      setKnownSenders(response);
    } catch {
      setKnownSenders([]);
    } finally {
      setKnownSendersLoading(false);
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

  async function handleSaveNotificationPreferences() {
    try {
      setPreferencesSaving(true);
      const response = await updateNotificationPreferences({
        web_push_enabled: webPushEnabled,
        whatsapp_enabled: whatsappEnabled,
        whatsapp_number: whatsappNumber || null,
      });
      setWebPushEnabled(response.web_push_enabled);
      setWhatsappEnabled(response.whatsapp_enabled);
      setWhatsappNumber(response.whatsapp_number || "");
      await loadStatuses();
      toast.success("Notification preferences saved.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save notification preferences";
      toast.error(message);
    } finally {
      setPreferencesSaving(false);
    }
  }

  async function handleAddKnownSender() {
    if (!senderDomain.trim()) {
      toast.error("Enter a sender domain first.");
      return;
    }

    try {
      setSavingKnownSender(true);
      const saved = await createKnownSender({
        sender_domain: senderDomain,
        document_type: senderDocumentType,
      });
      setKnownSenders((prev) => {
        const withoutExisting = prev.filter((entry) => entry.id !== saved.id && entry.sender_domain !== saved.sender_domain);
        return [...withoutExisting, saved].sort((a, b) => a.sender_domain.localeCompare(b.sender_domain));
      });
      setSenderDomain("");
      setSenderDocumentType("utility_bill");
      toast.success("Known sender rule saved.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save sender rule";
      toast.error(message);
    } finally {
      setSavingKnownSender(false);
    }
  }

  async function handleDeleteKnownSender(id: string) {
    try {
      setDeletingKnownSenderId(id);
      await deleteKnownSender(id);
      setKnownSenders((prev) => prev.filter((entry) => entry.id !== id));
      toast.success("Known sender rule removed.");
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to remove sender rule";
      toast.error(message);
    } finally {
      setDeletingKnownSenderId(null);
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground mt-1">Manage your account, integrations, and notification channels.</p>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList className="bg-secondary/50 p-1 rounded-xl w-full sm:w-fit">
          <TabsTrigger value="profile" className="rounded-lg px-1.5 text-xs sm:px-6 sm:text-sm">Profile</TabsTrigger>
          <TabsTrigger value="integrations" className="rounded-lg px-1.5 text-xs sm:px-6 sm:text-sm">Integrations</TabsTrigger>
          <TabsTrigger value="notifications" className="rounded-lg px-1.5 text-xs sm:px-6 sm:text-sm">Notifications</TabsTrigger>
          <TabsTrigger value="security" className="rounded-lg px-1.5 text-xs sm:px-6 sm:text-sm">Security</TabsTrigger>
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

          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle>Known Sender Rules</CardTitle>
              <CardDescription>
                Route trusted sender domains directly to the right document type before generic classification runs.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 md:grid-cols-[1.5fr_1fr_auto]">
                <Input
                  placeholder="iesco.com.pk"
                  value={senderDomain}
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) => setSenderDomain(event.target.value)}
                />
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={senderDocumentType}
                  onChange={(event) => setSenderDocumentType(event.target.value as KnownSenderRule["document_type"])}
                >
                  <option value="utility_bill">Utility bill</option>
                  <option value="medical_report">Medical report</option>
                  <option value="legal_notice">Legal notice</option>
                  <option value="appointment_notice">Appointment notice</option>
                  <option value="general">General</option>
                </select>
                <Button type="button" onClick={handleAddKnownSender} disabled={savingKnownSender}>
                  {savingKnownSender ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Save rule
                </Button>
              </div>

              {knownSendersLoading ? (
                <div className="text-sm text-muted-foreground">Loading known sender rules...</div>
              ) : knownSenders.length === 0 ? (
                <div className="rounded-lg border bg-secondary/20 p-3 text-sm text-muted-foreground">
                  No custom sender rules yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {knownSenders.map((rule) => (
                    <div key={rule.id} className="flex items-center justify-between gap-3 rounded-lg border bg-secondary/20 p-3">
                      <div>
                        <p className="font-medium">{rule.sender_domain}</p>
                        <p className="text-xs text-muted-foreground">{rule.document_type.replace(/_/g, " ")}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteKnownSender(rule.id)}
                        disabled={deletingKnownSenderId === rule.id}
                      >
                        {deletingKnownSenderId === rule.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-6">
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle>Delivery Preferences</CardTitle>
              <CardDescription>In-app notifications are always created. Choose the extra channels you want for reminders and alerts.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border p-3 bg-secondary/20">
                <div>
                  <p className="font-medium">In-app notifications</p>
                  <p className="text-sm text-muted-foreground">Always enabled as the fallback channel.</p>
                </div>
                <Badge className="bg-emerald-500/10 text-emerald-600 border-none">Enabled</Badge>
              </div>

              <label className="flex items-center justify-between rounded-lg border p-3 bg-secondary/20">
                <div>
                  <p className="font-medium">Browser push</p>
                  <p className="text-sm text-muted-foreground">Allow reminder alerts in supported browsers.</p>
                </div>
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={webPushEnabled}
                  onChange={(event) => setWebPushEnabled(event.target.checked)}
                  disabled={preferencesLoading}
                />
              </label>

              {/* WHATSAPP_HIDDEN: Unhide when WhatsApp service is confirmed working. */}
              {/* See: notification_service.py send_whatsapp() — verify Twilio config. */}
              <div className="flex items-center justify-between rounded-lg border p-3 bg-secondary/20 opacity-75">
                <div>
                  <p className="font-medium text-muted-foreground">WhatsApp notifications — coming soon</p>
                  <p className="text-sm text-muted-foreground">Coming soon for confirmed reminders.</p>
                </div>
                <Badge variant="outline" className="text-xs">In development</Badge>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSaveNotificationPreferences} disabled={preferencesSaving || preferencesLoading}>
                  {preferencesSaving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                  Save preferences
                </Button>
              </div>
            </CardContent>
          </Card>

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
