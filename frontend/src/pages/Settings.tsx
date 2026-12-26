import { useEffect, useState } from "react";
import { Download, KeyRound, ShieldCheck, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { exportBackup, restoreBackup } from "@/local/backup";
import { DEFAULT_MODEL, generate, getApiKey, getModel, setAiSettings } from "@/local/ai";
import { canReadWebsites } from "@/local/http";
import { getAIUsage, AIUsageResponse } from "@/lib/services";

export function Settings() {
  const [apiKey, setApiKey] = useState(getApiKey);
  const [model, setModel] = useState(() => (getModel() === DEFAULT_MODEL ? "" : getModel()));
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [usage, setUsage] = useState<AIUsageResponse | null>(null);

  useEffect(() => {
    getAIUsage().then(setUsage).catch(() => setUsage(null));
  }, []);

  async function saveAndTest(event: React.FormEvent) {
    event.preventDefault();
    setAiSettings(apiKey, model);
    if (!apiKey.trim()) {
      toast.success("API key removed from this phone.");
      return;
    }
    setTesting(true);
    try {
      await generate([{ text: "Reply with the single word: ok" }], { endpoint: "settings.test" });
      toast.success("Your key works. AI features are ready.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not check the key.");
    } finally {
      setTesting(false);
    }
  }

  async function handleExport() {
    try {
      await exportBackup();
    } catch {
      toast.error("Could not create the backup.");
    }
  }

  async function handleRestore(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!window.confirm("Restoring replaces everything now on this phone with the backup. Continue?")) return;
    try {
      await restoreBackup(file);
      window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not restore the backup.");
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground">Everything is stored on this phone.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="w-4 h-4" /> Gemini API key</CardTitle>
          <CardDescription>
            Needed to read documents and to chat. Get a free key at{" "}
            <a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">aistudio.google.com/apikey</a>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={saveAndTest}>
            <div className="flex gap-2">
              <Input aria-label="Gemini API key" type={showKey ? "text" : "password"} autoComplete="off" spellCheck={false} placeholder="Paste your key here" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
              <Button type="button" variant="outline" onClick={() => setShowKey((v) => !v)}>{showKey ? "Hide" : "Show"}</Button>
            </div>
            <label className="block text-sm text-muted-foreground">
              Model (leave empty for {DEFAULT_MODEL})
              <Input className="mt-1" value={model} onChange={(e) => setModel(e.target.value)} />
            </label>
            <Button type="submit" disabled={testing}>{testing ? "Checking..." : "Save and test"}</Button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            The key stays on this phone and is not included in backups. When you use an AI feature, that text, photo or PDF is sent to Google.
          </p>
          {usage && <p className="mt-1 text-xs text-muted-foreground">AI tokens used this month: {usage.current_month_tokens.toLocaleString()}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="w-4 h-4" /> Backup</CardTitle>
          <CardDescription>Uninstalling the app or clearing browser data deletes everything. Save a backup now and then.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button onClick={handleExport}><Download className="w-4 h-4 mr-2" /> Save backup</Button>
          <label className="inline-flex cursor-pointer items-center rounded-lg border px-4 py-2 text-sm font-medium">
            <Upload className="w-4 h-4 mr-2" /> Restore backup
            <input type="file" accept="application/json,.json" className="hidden" onChange={handleRestore} />
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reminders and live data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          {canReadWebsites() ? (
            <p>Reminders appear as phone notifications. Bills are checked when you open the app.</p>
          ) : (
            <p>In the browser, reminders show inside the app, and live bills, fuel and grocery prices are not available. The Android app has both.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
