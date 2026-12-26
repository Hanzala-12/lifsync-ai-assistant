import { useRef, useState } from "react";
import { Bell, Download, ExternalLink, KeyRound, Upload } from "lucide-react";
import { toast } from "sonner";
import { exportBackup, restoreBackup } from "@/local/backup";
import { DEFAULT_MODEL, generate, getApiKey, getModel, setAiSettings } from "@/local/ai";
import { canReadWebsites } from "@/local/http";
import { message, run } from "../ui/data";
import { Confirm, Form, Group, Row, Screen } from "../ui/kit";

export function Settings() {
  const [sheet, setSheet] = useState<"key" | null>(null);
  const [restore, setRestore] = useState<File | null>(null);
  const [hasKey, setHasKey] = useState(Boolean(getApiKey()));
  const input = useRef<HTMLInputElement>(null);

  async function saveKey(values: Record<string, string>) {
    setAiSettings(values.key, values.model);
    setHasKey(Boolean(values.key.trim()));
    if (!values.key.trim()) return true;
    return run(() => generate([{ text: "Reply with the single word: ok" }], { endpoint: "settings.test" }), "Your key works.");
  }

  async function doRestore(file: File) {
    try {
      await restoreBackup(file);
      window.location.reload();
    } catch (error) {
      toast.error(message(error));
    }
  }

  return (
    <Screen title="Settings" back>
      <Group title="AI">
        <Row icon={KeyRound} title="Gemini API key" detail={hasKey ? "Saved on this phone" : "Not added yet"} chevron onClick={() => setSheet("key")} />
        <Row icon={ExternalLink} title="Get a free key" detail="aistudio.google.com/apikey" onClick={() => window.open("https://aistudio.google.com/apikey", "_blank", "noopener")} />
      </Group>
      <Group title="Backup">
        <Row icon={Download} title="Save backup" detail="Do this before updating or uninstalling" onClick={() => void run(exportBackup)} />
        <Row icon={Upload} title="Restore backup" onClick={() => input.current?.click()} />
      </Group>
      <input ref={input} type="file" hidden aria-label="Backup file" accept="application/json,.json" onChange={(e) => { setRestore(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      <Group title="About">
        <Row icon={Bell} title="Reminders" detail={canReadWebsites() ? "Sent as phone notifications" : "Shown inside the app in a browser"} />
      </Group>
      <p className="px-3 pt-3 text-[13px] text-dim">Everything is saved on this phone. Text and photos you ask the AI to read are sent to Google. The key is not included in backups.</p>
      {sheet === "key" ? (
        <Form
          title="Gemini API key"
          submit="Save and test"
          onClose={() => setSheet(null)}
          onSubmit={saveKey}
          fields={[
            { name: "key", label: "Key", type: "password", value: getApiKey(), placeholder: "Paste your key", optional: true },
            { name: "model", label: `Model (empty means ${DEFAULT_MODEL})`, value: getModel() === DEFAULT_MODEL ? "" : getModel(), optional: true },
          ]}
        />
      ) : null}
      {restore ? <Confirm title="Restore this backup?" text="Everything now on this phone is replaced." action="Restore" onClose={() => setRestore(null)} onYes={() => void doRestore(restore)} /> : null}
    </Screen>
  );
}
