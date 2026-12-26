import { createContext, useEffect } from "react";

import { syncLocalReminders } from "@/lib/localReminders";

export type AuthUser = {
  id: string;
  email: string;
  full_name: string | null;
};

type AuthContextValue = {
  user: AuthUser;
};

// One phone, one person: there is no account to sign in to.
const OWNER: AuthUser = { id: "00000000-0000-4000-8000-000000000000", email: "Saved on this phone", full_name: "My LifeSync" };

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    // Re-sync when the app is opened or sent to the background, so new reminders are picked up.
    const sync = () => void syncLocalReminders().catch(console.error);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  return <AuthContext.Provider value={{ user: OWNER }}>{children}</AuthContext.Provider>;
}
