import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { AppLauncher } from "@capacitor/app-launcher";
import { toast } from "sonner";
import type { UtilityAccount } from "@/lib/services";
import { Button, Sheet } from "./kit";

type PayApp = { name: string; android: string; ios?: string };

/** Easypaisa and JazzCash are always offered; the others only when they are on the phone. */
const APPS: PayApp[] = [
  { name: "Easypaisa", android: "pk.com.telenor.phoenix", ios: "https://apps.apple.com/pk/app/id1227725092" },
  { name: "JazzCash", android: "com.techlogix.mobilinkcustomer", ios: "https://apps.apple.com/pk/app/jazzcash/id1224617688" },
  { name: "SadaPay", android: "com.sadapay.app" },
  { name: "NayaPay", android: "com.nayapay.app" },
  { name: "HBL Mobile", android: "com.hbl.android.hblmobilebanking" },
  { name: "Meezan", android: "invo8.meezan.mb" },
  { name: "UBL Digital", android: "app.com.brd" },
  { name: "MCB Live", android: "com.mcb.mcblive" },
  { name: "myABL", android: "com.ofss.digx.mobile.android.allied" },
  { name: "Alfa", android: "com.base.bankalfalah" },
];
const ALWAYS = APPS.slice(0, 2);

async function onThisPhone(): Promise<PayApp[]> {
  const found = await Promise.all(APPS.map((app) => AppLauncher.canOpenUrl({ url: app.android }).then((r) => r.value, () => false)));
  return APPS.filter((app, i) => found[i] || ALWAYS.includes(app));
}

async function open(app: PayApp, reference: string) {
  await navigator.clipboard.writeText(reference).then(() => toast.success("Number copied. Paste it under bill payment."), () => toast.error("Could not copy the number."));
  const store = `https://play.google.com/store/apps/details?id=${app.android}`;
  if (Capacitor.isNativePlatform()) {
    const opened = await AppLauncher.openUrl({ url: app.android }).then((r) => r.completed, () => false);
    if (!opened) window.open(store, "_blank", "noopener");
  } else {
    window.open(/iPhone|iPad|iPod/.test(navigator.userAgent) ? app.ios : store, "_blank", "noopener");
  }
}

/** LifeSync never moves money: it copies the number and opens the person's own payment app. */
export function PaySheet({ account, onClose }: { account: UtilityAccount; onClose: () => void }) {
  const [apps, setApps] = useState(ALWAYS);
  useEffect(() => {
    if (Capacitor.isNativePlatform()) void onThisPhone().then(setApps);
  }, []);
  return (
    <Sheet title="Pay this bill" onClose={onClose}>
      <p className="pb-4 text-dim">Your number is copied and the app opens. Check the amount there, then come back and mark it as paid.</p>
      <div className="space-y-2">
        {apps.map((app) => <Button key={app.name} kind="soft" onClick={() => { onClose(); void open(app, account.reference_number); }}>Open {app.name}</Button>)}
      </div>
    </Sheet>
  );
}
