import { useRef, useState } from "react";
import { useEffect } from "react";
import { Bell, Check, Download, ExternalLink, Fingerprint, KeyRound, Lock, RectangleEllipsis, Upload } from "../ui/icons";
import { PinScreen } from "../ui/Pin";
import { canUseFingerprint, declineFingerprint, disableFingerprint, fingerprintOn, forgetLock, hasPin, lockEnabled, setLockEnabled } from "../ui/security";
import { accents, getAccent, getSize, setAccent, setSize } from "../ui/theme";
import { useNavigate } from "react-router-dom";
import { CircleHelp } from "../ui/icons";
import { lockVaultNow } from "../ui/security";
import { toast } from "sonner";
import { exportBackup, restoreBackup } from "@/local/backup";
import { DEFAULT_MODEL, generate, getApiKey, getModel, setAiSettings } from "@/local/ai";
import { canReadWebsites } from "@/local/http";
import { getLang, Lang, setLang, t } from "@/lib/i18n";
import { message, run } from "../ui/data";
import { Confirm, Form, Group, Row, Screen, Segments, Sheet, Button } from "../ui/kit";

export function Settings() {
  const navigate = useNavigate();
  const [, setSizeState] = useState(getSize());
  const [sheet, setSheet] = useState<"key" | null>(null);
  const [restore, setRestore] = useState<File | null>(null);
  const [hasKey, setHasKey] = useState(Boolean(getApiKey()));
  const input = useRef<HTMLInputElement>(null);

  // What to do once the PIN or fingerprint is confirmed.
  const [pick, setPick] = useState(false);
  const [check, setCheck] = useState<"on" | "off" | "finger-off" | "finger-on" | "change" | "new" | "export" | "restore" | null>(null);
  const [lock, setLock] = useState(lockEnabled());
  const [finger, setFinger] = useState(fingerprintOn());
  const [canFinger, setCanFinger] = useState(false);
  const [pinExists, setPinExists] = useState(false);
  const [accent, setAccentState] = useState(getAccent());
  useEffect(() => {
    void canUseFingerprint().then(setCanFinger);
    void hasPin().then(setPinExists);
  }, [check]);

  async function confirmed() {
    const wanted = check;
    if (wanted === "change") return setCheck("new");
    if (wanted === "export") void run(exportBackup, "Backup saved.");
    if (wanted === "restore") setPick(true);
    if (wanted === "on") setLockEnabled(true);
    if (wanted === "off") setLockEnabled(false);
    if (wanted === "finger-off") {
      await disableFingerprint();
      declineFingerprint();
    }
    if (wanted === "new") toast.success("PIN changed.");
    lockVaultNow();
    setLock(lockEnabled());
    setFinger(fingerprintOn());
    setCheck(null);
  }

  async function saveKey(values: Record<string, string>) {
    setAiSettings(values.key, values.model);
    setHasKey(Boolean(values.key.trim()));
    if (!values.key.trim()) return true;
    return run(() => generate([{ text: "Reply with the single word: ok" }], { endpoint: "settings.test" }), "Your key works.");
  }

  async function doRestore(file: File) {
    try {
      await restoreBackup(file);
      await forgetLock();
      window.location.reload();
    } catch (error) {
      toast.error(message(error));
    }
  }

  return (
    <Screen title={t("Settings")} back>
      <Group title={t("Language")}>
        <div className="p-3"><Segments<Lang> value={getLang()} options={[["en", "English"], ["ur", "اردو"]]} onChange={(lang) => { setLang(lang); window.location.reload(); }} /></div>
      </Group>
      <Group title="Text size">
        <div className="p-3"><Segments value={getSize()} options={[["100", "Normal"], ["115", "Big"], ["130", "Biggest"]]} onChange={(size) => { setSize(size); setSizeState(size); }} /></div>
      </Group>
      <Group>
        <Row icon={CircleHelp} title="Help" detail="Simple answers" chevron onClick={() => navigate("/help")} />
      </Group>
      <Group title="Security">
        <Row icon={Lock} title="App lock" detail={lock ? "Asks when you open the app" : "Anyone with the phone can look"} value={lock ? "On" : "Off"} onClick={() => setCheck(lock ? "off" : "on")} />
        {canFinger && pinExists ? <Row icon={Fingerprint} title="Fingerprint" detail="For the app and the vault" value={finger ? "On" : "Off"} onClick={() => setCheck(finger ? "finger-off" : "finger-on")} /> : null}
        {pinExists ? <Row icon={RectangleEllipsis} title="Change PIN" detail="Used by the app lock and vault" chevron onClick={() => setCheck("change")} /> : null}
      </Group>
      <Group title="Colour">
        <div className="flex justify-around p-3">
          {accents.map(([id, name, swatch]) => (
            <button key={id} type="button" aria-pressed={accent === id} onClick={() => { setAccent(id); setAccentState(id); }} className="flex min-h-12 flex-col items-center gap-1 text-[0.875rem] font-semibold">
              <span className="grid size-11 place-items-center rounded-full text-black ring-1 ring-dim/50" style={{ background: swatch }}>{accent === id ? <Check className="size-5" /> : null}</span>
              {name}
            </button>
          ))}
        </div>
      </Group>
      <Group title="AI (optional): lets the app read photos of papers">
        <Row icon={KeyRound} title="Gemini API key" detail={hasKey ? "Saved on this phone" : "Not added yet"} chevron onClick={() => setSheet("key")} />
        <Row icon={ExternalLink} title="Get a free key" detail="aistudio.google.com/apikey" onClick={() => window.open("https://aistudio.google.com/apikey", "_blank", "noopener")} />
      </Group>
      <Group title="Backup">
        <Row icon={Download} title={t("Save backup")} detail="Do this before updating or uninstalling" onClick={() => (pinExists ? setCheck("export") : void run(exportBackup, "Backup saved."))} />
        <Row icon={Upload} title={t("Restore backup")} onClick={() => (pinExists ? setCheck("restore") : input.current?.click())} />
      </Group>
      <input ref={input} type="file" hidden aria-label="Backup file" accept="application/json,.json" onChange={(e) => { setRestore(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      <Group title="About">
        <Row icon={Bell} title="Reminders" detail={canReadWebsites() ? "Sent as phone notifications" : "Shown inside the app in a browser"} />
      </Group>
      <p className="px-3 pt-3 text-[0.875rem] text-dim">Everything is saved on this phone. Text and photos you ask the AI to read are sent to Google. The key is not included in backups.</p>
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
      {check ? (
        <PinScreen
          key={check === "new" ? "new" : "confirm"}
          title={check === "on" ? "Turn on app lock" : "Confirm it's you"}
          start={check === "new" ? "new" : "auto"}
          enroll={check === "on" || check === "finger-on" ? "always" : undefined}
          onClose={() => setCheck(null)}
          onDone={() => void confirmed()}
        />
      ) : null}
      {restore ? <Confirm title="Restore this backup?" text="Everything now on this phone is replaced." action="Restore" onClose={() => setRestore(null)} onYes={() => void doRestore(restore)} /> : null}
      {pick ? (
        <Sheet title="Restore backup" onClose={() => setPick(false)}>
          <p className="pb-4 text-dim">Pick the backup file you saved earlier.</p>
          <Button onClick={() => { setPick(false); input.current?.click(); }}>Choose backup file</Button>
        </Sheet>
      ) : null}
    </Screen>
  );
}
