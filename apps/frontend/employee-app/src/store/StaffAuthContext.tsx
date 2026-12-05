import React, { createContext, useCallback, useEffect, useState } from "react";
import { authApi } from "../services/auth.api";
import { StaffUser } from "../types";
import { queryClient } from "../lib/queryClient";

interface StaffAuthContextValue {
  user: StaffUser | null;
  loading: boolean;
  isAdmin: boolean;
  login: (payload: { email: string; password: string }) => Promise<StaffUser>;
  logout: () => Promise<void>;
}

export const StaffAuthContext = createContext<StaffAuthContextValue | null>(null);

export function StaffAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    try {
      const current = await authApi.me();
      if (current.role === "manager" || current.role === "employee") {
        setUser(current);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const login = async (payload: { email: string; password: string }) => {
    const staff = await authApi.login(payload);
    queryClient.clear();
    setUser(staff);
    return staff;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      queryClient.clear();
      setUser(null);
    }
  };

  return (
    <StaffAuthContext.Provider
      value={{
        user,
        loading,
        isAdmin: user?.role === "manager",
        login,
        logout,
      }}
    >
      {children}
    </StaffAuthContext.Provider>
  );
}
