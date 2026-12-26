import { createContext, useCallback, useEffect, useMemo, useState } from "react";

import { apiRequest } from "@/lib/api";
import { getToken, setStoredToken } from "@/lib/token";
import { clearLocalReminders, syncLocalReminders } from "@/lib/localReminders";

export type AuthUser = {
  id: string;
  email: string;
  full_name: string | null;
  gmail_connected_at: string | null;
  created_at: string;
  updated_at: string;
};

type AuthContextValue = {
  token: string | null;
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchCurrentUser(): Promise<AuthUser> {
  return apiRequest<AuthUser>("/api/auth/me");
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(getToken);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const logout = useCallback(async () => {
    if (getToken()) {
      try {
        await apiRequest("/api/auth/logout", { method: "POST" });
      } catch (err) {
        console.error("Logout API call failed", err);
      }
    }
    clearLocalReminders().catch(console.error);
    setStoredToken(null);
    setToken(null);
    setUser(null);
    if ('caches' in window) {
      try {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(name => caches.delete(name)));
      } catch (err) {
        console.error('Failed to clear service worker caches on logout', err);
      }
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) {
      setUser(null);
      return;
    }
    const me = await fetchCurrentUser();
    setUser(me);
  }, [token]);

  const login = useCallback(async (email: string, password: string) => {
    const { access_token } = await apiRequest<{ access_token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      auth: false,
    });
    setStoredToken(access_token);
    setUser(await fetchCurrentUser());
    setToken(access_token);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      if (!token) {
        if (!cancelled) {
          setUser(null);
          setIsLoading(false);
        }
        return;
      }

      try {
        const me = await fetchCurrentUser();
        if (!cancelled) {
          setUser(me);
        }
      } catch {
        if (!cancelled) {
          logout();
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    setIsLoading(true);
    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [token, logout]);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    // Re-sync when the app is opened or sent to the background, so new reminders are picked up.
    const sync = () => void syncLocalReminders().catch(console.error);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [userId]);

  useEffect(() => {
    function handleUnauthorized() {
      logout();
    }

    window.addEventListener("lifesync:unauthorized", handleUnauthorized as EventListener);
    return () => {
      window.removeEventListener("lifesync:unauthorized", handleUnauthorized as EventListener);
    };
  }, [logout]);

  const value = useMemo<AuthContextValue>(
    () => ({ token, user, isLoading, login, logout, refreshUser }),
    [token, user, isLoading, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
