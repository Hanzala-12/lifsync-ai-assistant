import { Capacitor } from "@capacitor/core";
import { AppLauncher } from "@capacitor/app-launcher";
import { toast } from "sonner";
import type { UtilityAccount } from "@/lib/services";
import { Button, Sheet } from "./kit";

const APPS = [
  { name: "Easypaisa", android: "pk.com.telenor.phoenix", ios: "https://apps.apple.com/pk/app/id1227725092" },
  { name: "JazzCash", android: "com.techlogix.mobilinkcustomer", ios: "https://apps.apple.com/pk/app/jazzcash/id1224617688" },
];

async function open(app: (typeof APPS)[number], reference: string) {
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
  return (
    <Sheet title="Pay this bill" onClose={onClose}>
      <p className="pb-4 text-dim">Your number is copied and the app opens. Check the amount there, then come back and mark it as paid.</p>
      <div className="space-y-2">
        {APPS.map((app) => <Button key={app.name} kind="soft" onClick={() => { onClose(); void open(app, account.reference_number); }}>Open {app.name}</Button>)}
      </div>
    </Sheet>
  );
}
