import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Delete, Fingerprint, Lock } from "./icons";
import { toast } from "sonner";
import { message, tap } from "./data";
import { canUseFingerprint, changePin, createPin, declineFingerprint, disableFingerprint, fingerprintDeclined, enableFingerprint, eraseEverything, eraseVault, fingerprintOn, hasPin, lockEnabled, unlockWithFingerprint, unlockWithPin } from "./security";
import { App as NativeApp } from "@capacitor/app";
import { Button, useSheetEntry } from "./kit";

type Mode = "unlock" | "create" | "new";

type Props = {
  title: string;
  /** Called once the person has proved who they are (and a key to the vault is open). */
  onDone: () => void;
  /** Without it there is no way out except the PIN or fingerprint. */
  onClose?: () => void;
  /** "new" replaces the PIN after the person has already been checked. */
  start?: "auto" | "new";
  /** This screen is the app lock, so a forgotten PIN may only erase everything. */
  gate?: boolean;
  /** Offer fingerprint after a correct PIN: once, or every time the person asked for it. */
  enroll?: "once" | "always";
};

/** Full-screen keypad with fingerprint, used for the app lock and the vault. */
export function PinScreen({ title, onDone, onClose, start = "auto", gate, enroll }: Props) {
  const [mode, setMode] = useState<Mode | null>(start === "new" ? "new" : null);
  const [pin, setPin] = useState("");
  const [first, setFirst] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [canFinger, setCanFinger] = useState(false);
  const [offer, setOffer] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  // With the app lock on, a forgotten PIN may never remove the lock on its own.
  const eraseAll = gate || lockEnabled();
  const asked = useRef(false);
  useSheetEntry(onClose ?? (() => void NativeApp.exitApp().catch(() => {})));

  async function finger() {
    try {
      await unlockWithFingerprint(title);
      onDone();
    } catch {
      // Cancelled or not recognised: the keypad is still there.
    }
  }

  useEffect(() => {
    void (async () => {
      const available = await canUseFingerprint();
      setCanFinger(available);
      if (start === "new") return;
      const exists = await hasPin();
      setMode(exists ? "unlock" : "create");
      if (exists && available && fingerprintOn() && !asked.current) {
        asked.current = true;
        void finger();
      }
    })();
  }, []);

  async function submit(value: string) {
    setError("");
    if (mode !== "unlock" && !first) {
      setFirst(value);
      setPin("");
      return;
    }
    if (first && value !== first) {
      setFirst("");
      setPin("");
      setError("The PINs did not match. Try again.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "unlock") {
        await unlockWithPin(value);
        if (enroll && canFinger && !fingerprintOn() && (enroll === "always" || !fingerprintDeclined())) setOffer(value);
        else onDone();
      } else {
        if (mode === "create") await createPin(value);
        else await changePin(value);
        if (canFinger && !fingerprintOn() && (enroll === "always" || !fingerprintDeclined())) setOffer(value);
        else onDone();
      }
    } catch (e) {
      setError(message(e));
      setPin("");
    }
    setBusy(false);
  }

  function press(digit: string) {
    if (busy || pin.length >= 6) return;
    tap();
    setError("");
    setPin(pin + digit);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter" && pin.length >= 4 && !busy) void submit(pin);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function forgotPin() {
    if (canFinger && fingerprintOn()) {
      try {
        await unlockWithFingerprint("Prove it is you to set a new PIN");
        setMode("new");
        setPin("");
        setError("");
        return;
      } catch {
        // Cancelled, or Android dropped the key: erasing is still offered below.
        toast.error("Fingerprint not confirmed.");
      }
    }
    setForgot(true);
  }

  const heading = offer ? "Use your fingerprint?" : first ? "Enter it again" : mode === "create" ? "Create a PIN" : mode === "new" ? "Choose a new PIN" : title;
  const hint = offer ? "Unlock with a touch. Your PIN still works." : error || (mode === "unlock" ? "Enter your PIN" : "4 to 6 digits. Then press the tick.");
  const warn = mode === "create" && !offer;
  const key = "grid h-16 place-items-center rounded-full text-title font-semibold active:bg-fill";

  if (forgot) {
    return createPortal(
      <div role="dialog" aria-modal="true" aria-label="Forgot PIN" className={`fixed inset-0 flex flex-col items-center justify-center gap-3 bg-bg px-8 text-center ${gate ? "z-[80]" : "z-[60]"}`}>
        <h2 className="text-title font-bold">{eraseAll ? "Erase everything?" : "Erase the vault?"}</h2>
        <p className="max-w-xs text-dim">
          {eraseAll
            ? "Without your PIN or fingerprint the only way in is to start again. All bills, tasks and files on this phone are deleted. You can restore a backup afterwards."
            : "Without your PIN or fingerprint nobody can read the vault. Every file in it is deleted and the app lock is turned off."}
        </p>
        <div className="mt-4 w-full max-w-xs space-y-2">
          <Button kind="danger" onClick={() => void (eraseAll ? eraseEverything() : eraseVault()).then(() => window.location.reload())}>{eraseAll ? "Erase everything" : "Erase vault"}</Button>
          <Button kind="soft" onClick={() => setForgot(false)}>Keep trying</Button>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={heading} className={`fixed inset-0 flex flex-col items-center overflow-y-auto bg-bg px-8 ${gate ? "z-[80]" : "dim-in z-[60]"}`} style={{ paddingTop: "calc(var(--safe-t) + 32px)", paddingBottom: "calc(var(--safe-b) + 16px)" }}>
      <span aria-hidden className="mt-4 shrink-0 text-dim">{offer ? <Fingerprint className="size-12" /> : <Lock className="size-10" />}</span>
      <h2 className="mt-4 text-center text-title font-bold">{heading}</h2>
      <p role="status" className={`mt-1 min-h-5 text-center text-sm ${error ? "font-bold text-ink" : "text-dim"}`}>{busy ? "Checking…" : hint}</p>
      {warn ? <p className="mt-2 max-w-xs text-center text-sm font-semibold text-ink">Remember it. A forgotten PIN cannot be recovered, and the vault has to be erased.</p> : null}
      {offer ? (
        <div className="mt-auto w-full max-w-xs space-y-2">
          <Button onClick={() => void enableFingerprint(offer).then(onDone).catch((e) => { void disableFingerprint(); toast.error(message(e)); onDone(); })}><Fingerprint className="size-5" /> Use fingerprint</Button>
          <Button kind="soft" onClick={() => { declineFingerprint(); onDone(); }}>Not now</Button>
        </div>
      ) : (
        <>
          <div className="my-6 flex h-4 items-center gap-4" aria-label={`${pin.length} digits entered`}>
            {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`size-3.5 rounded-full border-2 ${i < pin.length ? "border-brand bg-brand" : "border-dim"}`} />)}
          </div>
          <div dir="ltr" className="mt-auto grid w-full max-w-xs grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} type="button" className={key} onClick={() => press(d)}>{d}</button>)}
            <button type="button" aria-label="Delete digit" className={key} onClick={() => setPin(pin.slice(0, -1))}><Delete className="size-6" /></button>
            <button type="button" className={key} onClick={() => press("0")}>0</button>
            {pin.length >= 4 ? (
              <button type="button" aria-label="Done" className={`${key} bg-brand text-on-brand`} onClick={() => void submit(pin)}><Check className="size-7" /></button>
            ) : canFinger && fingerprintOn() && mode === "unlock" ? (
              <button type="button" aria-label="Use fingerprint" className={`${key}`} onClick={() => void finger()}><Fingerprint className="size-8" /></button>
            ) : <span />}
          </div>
          <div className="mt-2 flex min-h-12 gap-6">
            {mode === "unlock" ? <button type="button" className="min-h-12 px-3 text-sm font-semibold text-ink underline" onClick={() => void forgotPin()}>Forgot PIN?</button> : null}
            {onClose ? <button type="button" className="min-h-12 px-3 text-sm font-semibold text-dim" onClick={onClose}>Cancel</button> : null}
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
