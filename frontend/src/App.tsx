import { useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { App as NativeApp } from "@capacitor/app";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Camera, CircleCheckBig, Ellipsis, FileUp, Fuel, House, MessageCircle, Pill, Plus, Receipt, TextCursorInput, Zap } from "lucide-react";
import { syncLocalReminders } from "@/lib/localReminders";
import { PinScreen } from "./ui/Pin";
import { lockEnabled, lockOffered, lockVaultNow, setLockEnabled } from "./ui/security";
import { vault } from "./ui/vaultToken";
import { Button } from "./ui/kit";
import { tap } from "./ui/data";
import { closeTopSheet, Group, Row, Sheet } from "./ui/kit";
import { AddAccount, AddFuel, AddMedicine } from "./ui/forms";
import { Home } from "./screens/Home";
import { Bills } from "./screens/Bills";
import { Tasks } from "./screens/Tasks";
import { More } from "./screens/More";
import { FileView, Files } from "./screens/Files";
import { Add } from "./screens/Add";
import { Vehicles } from "./screens/Vehicles";
import { Medicines } from "./screens/Medicines";
import { Chat } from "./screens/Chat";
import { Search } from "./screens/Search";
import { Alerts } from "./screens/Alerts";
import { Settings } from "./screens/Settings";

const tabs = [
  { to: "/dashboard", label: "Home", icon: House },
  { to: "/bills", label: "Bills", icon: Receipt },
  null,
  { to: "/tasks", label: "Tasks", icon: CircleCheckBig },
  { to: "/more", label: "More", icon: Ellipsis },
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
    if (Capacitor.isNativePlatform()) {
      const dark = window.matchMedia("(prefers-color-scheme: dark)");
      const apply = () => void SystemBars.setStyle({ style: dark.matches ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
      apply();
      dark.addEventListener("change", apply);
      return () => dark.removeEventListener("change", apply);
    }
  }, []);
  useEffect(() => {
    // Re-schedule phone reminders when the app is opened or put away.
    const sync = () => void syncLocalReminders().catch(console.error);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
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
        if (!path.current.startsWith("/add")) {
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

type Adding = "menu" | "bill" | "fuel" | "medicine" | null;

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
  const isTab = tabs.some((t) => t?.to === pathname);
  const go = (path: string) => { setAdding(null); navigate(path); };

  return (
    <>
      <main>
        <Routes>
          <Route path="/dashboard" element={<Home />} />
          <Route path="/bills" element={<Bills />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/more" element={<More />} />
          <Route path="/files" element={<Files />} />
          <Route path="/files/:id" element={<FileView />} />
          <Route path="/add/:mode" element={<Add />} />
          <Route path="/vehicles" element={<Vehicles />} />
          <Route path="/medicines" element={<Medicines />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/search" element={<Search />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </main>

      {isTab ? (
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface" style={{ paddingBottom: "var(--safe-b)" }}>
          <div className="mx-auto grid h-[68px] max-w-xl grid-cols-5">
            {tabs.map((t) =>
              t ? (
                <NavLink key={t.to} to={t.to} replace onClick={tap} className="flex flex-col items-center justify-center gap-1 text-xs font-medium">
                  {({ isActive }) => (
                    <>
                      <span className={`grid h-7 w-14 place-items-center rounded-full ${isActive ? "bg-tint text-brand" : "text-dim"}`}><t.icon className="size-[22px]" /></span>
                      <span className={isActive ? "text-ink" : "text-dim"}>{t.label}</span>
                    </>
                  )}
                </NavLink>
              ) : (
                <button key="add" type="button" aria-label="Add" onClick={() => { tap(); setAdding("menu"); }} className="mx-auto grid size-14 -translate-y-4 place-items-center rounded-[20px] bg-brand text-on-brand shadow-lg active:brightness-90">
                  <Plus className="size-7" />
                </button>
              ),
            )}
          </div>
        </nav>
      ) : null}

      {lockScreen}

      {adding === "menu" ? (
        <Sheet title="Add" onClose={() => setAdding(null)}>
          <Group title="Let the AI read it">
            <Row icon={Camera} title="Take a photo" detail="Bill, letter or prescription" onClick={() => go("/add/photo")} />
            <Row icon={FileUp} title="Photo or PDF from phone" onClick={() => go("/add/file")} />
            <Row icon={TextCursorInput} title="Paste a message" onClick={() => go("/add/text")} />
            <Row icon={MessageCircle} title="WhatsApp chat export" onClick={() => go("/add/whatsapp")} />
          </Group>
          <Group title="Type it in">
            <Row icon={Zap} title="Bill reference number" onClick={() => setAdding("bill")} />
            <Row icon={Fuel} title="Fuel fill-up" onClick={() => setAdding("fuel")} />
            <Row icon={Pill} title="Medicine" onClick={() => setAdding("medicine")} />
          </Group>
        </Sheet>
      ) : null}
      {adding === "bill" ? <AddAccount onClose={() => setAdding(null)} /> : null}
      {adding === "fuel" ? <AddFuel onClose={() => setAdding(null)} /> : null}
      {adding === "medicine" ? <AddMedicine onClose={() => setAdding(null)} /> : null}
    </>
  );
}
