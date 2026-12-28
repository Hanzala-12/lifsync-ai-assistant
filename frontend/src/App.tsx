import { DATA_UPDATED_EVENT } from "@/lib/api";
import { t as tr } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Camera, CircleCheckBig, FileUp, Fuel, House, ListTodo, MessageCircle, Pill, Plus, ReceiptText, TextCursorInput, Zap } from "./ui/icons";
import { syncLocalReminders } from "@/lib/localReminders";
import { PinScreen } from "./ui/Pin";
import { lockEnabled, lockOffered, lockVaultNow, setLockEnabled } from "./ui/security";
import { vault } from "./ui/vaultToken";
import { Button } from "./ui/kit";
import { tap } from "./ui/data";
import { closeTopSheet, Group, Row, Sheet } from "./ui/kit";
import { AddAccount, AddFuel, AddMedicine, AddTask } from "./ui/forms";
import { Help } from "./screens/Help";
import { Home } from "./screens/Home";
import { Bills } from "./screens/Bills";
import { BillDetail } from "./screens/BillDetail";
import { Tasks } from "./screens/Tasks";
import { FileView, Files } from "./screens/Files";
import { Add } from "./screens/Add";
import { Vehicles } from "./screens/Vehicles";
import { Medicines } from "./screens/Medicines";
import { Chat } from "./screens/Chat";
import { Search } from "./screens/Search";
import { Alerts } from "./screens/Alerts";
import { Settings } from "./screens/Settings";
import { Spending } from "./screens/Spending";

const tabs = [
  { to: "/dashboard", label: "Home", icon: House },
  { to: "/bills", label: "Bills", icon: ReceiptText },
  null,
  { to: "/tasks", label: "Tasks", icon: CircleCheckBig },
  { to: "/chat", label: "Ask", icon: MessageCircle },
];

/** Android's back button: close the sheet, else go back, else leave the app. */
function useBackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = NativeApp.addListener("backButton", () => {
      if (closeTopSheet()) return;
      if (window.history.state?.idx > 0 && pathname !== "/dashboard") navigate(-1);
      else if (pathname !== "/dashboard") navigate("/dashboard", { replace: true });
      else void NativeApp.exitApp();
    });
    return () => void listener.then((l) => l.remove());
  }, [navigate, pathname]);
}

function useSystemLook() {
  useEffect(() => {
    // The app is always dark, so the clock and battery stay light.
    if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: SystemBarsStyle.Dark }).catch(() => {});
  }, []);
  useEffect(() => {
    // Re-schedule phone reminders when the app is opened or put away.
    const sync = () => void syncLocalReminders().catch(console.error);
    sync();
    document.addEventListener("visibilitychange", sync);
    // And after any change, while the app is still awake to finish the job.
    let timer = 0;
    const changed = () => { clearTimeout(timer); timer = window.setTimeout(sync, 800); };
    window.addEventListener(DATA_UPDATED_EVENT, changed);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener(DATA_UPDATED_EVENT, changed);
    };
  }, []);
}

const AWAY_MS = 30_000;

/** Locks the app when it opens and after time away; offers to set that up the first time. */
function useAppLock() {
  const { pathname } = useLocation();
  const [locked, setLocked] = useState(lockEnabled);
  const [setup, setSetup] = useState<"offer" | "pin" | null>(() => (lockOffered() ? null : "offer"));
  // Bumped when the vault locks by itself, so screens stop showing what was in it.
  const [, setAway] = useState(0);
  const path = useRef(pathname);
  path.current = pathname;

  // Leaving the vault closes it, so it asks again next time.
  useEffect(() => {
    if (!/^\/(files|add)/.test(pathname)) {
      vault.viewing = false;
      lockVaultNow();
    }
  }, [pathname]);

  useEffect(() => {
    let leftAt = 0;
    const onChange = () => {
      if (document.visibilityState === "hidden") leftAt = Date.now();
      else if (leftAt && Date.now() - leftAt > AWAY_MS) {
        // A file being added must survive a slow trip to the camera.
        const picking = vault.picking;
        // One return only: a cancelled camera must not keep the vault open next time.
        vault.picking = 0;
        if (!(picking && Date.now() - picking < 5 * 60_000)) {
          lockVaultNow();
          setAway((n) => n + 1);
        }
        if (lockEnabled()) setLocked(true);
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // Nothing behind the lock can be reached by keyboard or screen reader.
  useEffect(() => {
    document.getElementById("root")!.inert = locked;
  }, [locked]);

  const unlocked = () => {
    if (!path.current.startsWith("/add")) lockVaultNow();
    setLocked(false);
  };

  if (locked) return <PinScreen title="LifeSync is locked" gate onDone={unlocked} />;
  if (setup === "pin") {
    const later = () => { setLockEnabled(false); setSetup(null); };
    return <PinScreen title="Turn on app lock" enroll="always" onClose={later} onDone={() => { setLockEnabled(true); lockVaultNow(); setSetup(null); }} />;
  }
  if (setup === "offer") {
    const later = () => { setLockEnabled(false); setSetup(null); };
    return (
      <Sheet title="Lock LifeSync?" onClose={later}>
        <p className="pb-4 text-dim">Ask for your fingerprint or a PIN, so nobody else holding your phone can see your bills and files.</p>
        <div className="space-y-2">
          <Button onClick={() => setSetup("pin")}>Turn on lock</Button>
          <Button kind="soft" onClick={later}>Not now</Button>
        </div>
      </Sheet>
    );
  }
  return null;
}

/** The bottom bar makes room for the keyboard while someone types. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    let full = view.height;
    let width = view.width;
    const check = () => {
      if (view.width !== width) { width = view.width; full = view.height; }
      full = Math.max(full, view.height);
      setOpen(full - view.height > 140);
    };
    view.addEventListener("resize", check);
    return () => view.removeEventListener("resize", check);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle("typing", open); }, [open]);
  return open;
}

type Adding = "menu" | "bill" | "fuel" | "medicine" | "task" | null;

export default function App() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [adding, setAdding] = useState<Adding>(null);
  useBackButton();
  const lockScreen = useAppLock();
  useSystemLook();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const keyboard = useKeyboardOpen();
  const isTab = !keyboard && tabs.some((t) => t?.to === pathname);
  const go = (path: string) => { setAdding(null); navigate(path); };

  return (
    <>
      <main>
        <Routes>
          <Route path="/dashboard" element={<Home />} />
          <Route path="/bills" element={<Bills />} />
          <Route path="/bills/:id" element={<BillDetail />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/files" element={<Files />} />
          <Route path="/files/:id" element={<FileView />} />
          <Route path="/add/:mode" element={<Add />} />
          <Route path="/vehicles" element={<Vehicles />} />
          <Route path="/medicines" element={<Medicines />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/search" element={<Search />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/spending" element={<Spending />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/help" element={<Help />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </main>

      {isTab ? (
        <nav className="fixed inset-x-0 bottom-0 z-30 bg-bg px-4 pt-2" style={{ paddingBottom: "calc(var(--safe-b) + 0.75rem)" }}>
          <div className="mx-auto grid h-[4.25rem] max-w-xl grid-cols-5 rounded-full border border-line bg-surface px-2">
            {tabs.map((t) =>
              t ? (
                <NavLink key={t.to} to={t.to} replace onClick={tap} className="flex flex-col items-center justify-center gap-0.5 text-xs font-bold">
                  {({ isActive }) => (
                    <>
                      <t.icon aria-hidden weight={isActive ? "fill" : "regular"} className={`size-6 ${isActive ? "text-brand" : "text-dim"}`} />
                      <span className={isActive ? "text-ink" : "text-dim"}>{tr(t.label)}</span>
                    </>
                  )}
                </NavLink>
              ) : (
                <button key="add" type="button" aria-label="Add" onClick={() => { tap(); setAdding("menu"); }} className="m-auto grid size-13 place-items-center rounded-full bg-ink text-bg transition-transform active:scale-95">
                  <Plus weight="bold" className="size-6" />
                </button>
              ),
            )}
          </div>
        </nav>
      ) : null}

      {lockScreen}

      {adding === "menu" ? (
        <Sheet title="Add" onClose={() => setAdding(null)}>
          <Group title="Type it in">
            <Row icon={Zap} title="Bill" detail="Electricity, gas, internet, water" onClick={() => setAdding("bill")} />
            <Row icon={Pill} title="Medicine" onClick={() => setAdding("medicine")} />
            <Row icon={ListTodo} title="My own task" detail="School fee, birthday, anything" onClick={() => setAdding("task")} />
            <Row icon={Fuel} title="Fuel fill-up" onClick={() => setAdding("fuel")} />
          </Group>
          <Group title="Papers and messages">
            <Row icon={Camera} title="Take a photo" detail="Bill, letter or prescription" onClick={() => go("/add/photo")} />
            <Row icon={FileUp} title="Photo or PDF from phone" onClick={() => go("/add/file")} />
            <Row icon={TextCursorInput} title="Paste a message" onClick={() => go("/add/text")} />
            <Row icon={MessageCircle} title="WhatsApp chat export" onClick={() => go("/add/whatsapp")} />
          </Group>
        </Sheet>
      ) : null}
      {adding === "bill" ? <AddAccount onClose={() => setAdding(null)} onAdded={(path) => navigate(path)} /> : null}
      {adding === "fuel" ? <AddFuel onClose={() => setAdding(null)} /> : null}
      {adding === "medicine" ? <AddMedicine onClose={() => setAdding(null)} /> : null}
      {adding === "task" ? <AddTask onClose={() => setAdding(null)} /> : null}
    </>
  );
}
