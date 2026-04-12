import { createContext, useCallback, useEffect, useMemo, useState } from "react";

import { apiRequest } from "@/lib/api";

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
  login: (nextToken: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchCurrentUser(): Promise<AuthUser> {
  return apiRequest<AuthUser>("/api/auth/me");
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("lifesync_token"));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const logout = useCallback(() => {
    localStorage.removeItem("lifesync_token");
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) {
      setUser(null);
      return;
    }
    const me = await fetchCurrentUser();
    setUser(me);
  }, [token]);

  const login = useCallback(async (nextToken: string) => {
    localStorage.setItem("lifesync_token", nextToken);
    setToken(nextToken);
    const me = await fetchCurrentUser();
    setUser(me);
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
