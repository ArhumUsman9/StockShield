'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './api-client';
import type {
  AuthTokenResponse,
  BootstrapStatus,
  UserProfile,
  UserRole,
} from './api-types';

interface AuthContextValue {
  token: string | null;
  user: UserProfile | null;
  bootstrapStatus: BootstrapStatus | undefined;
  isLoadingAuth: boolean;
  authError: string | null;
  refreshBootstrap: () => Promise<void>;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  loginAsGuest: () => Promise<void>;
  bootstrap: (payload: {
    organization_name: string;
    full_name: string;
    email: string;
    password: string;
    load_sample_data: boolean;
  }) => Promise<void>;
  register: (payload: {
    organization_name: string;
    full_name: string;
    email: string;
    password: string;
    load_sample_data: boolean;
  }) => Promise<void>;
  logout: () => void;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);

  const bootstrapQuery = useQuery({
    queryKey: ['auth', 'bootstrap-status'],
    queryFn: () => apiRequest<BootstrapStatus>('/auth/bootstrap-status'),
    retry: 5,
    retryDelay: 2000,
    staleTime: 30_000,
  });

  const refreshBootstrap = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth', 'bootstrap-status'] });
  }, [queryClient]);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const me = await apiRequest<UserProfile>('/auth/me', { token });
    setUser(me);
  }, [token]);

  const applyAuthSession = useCallback(
    (resp: AuthTokenResponse) => {
      setToken(resp.access_token);
      setUser(resp.user);
      queryClient.setQueryData<BootstrapStatus>(['auth', 'bootstrap-status'], (prev) => ({
        needs_bootstrap: false,
        auth_mode: prev?.auth_mode ?? 'hybrid',
        cognito_enabled: prev?.cognito_enabled ?? false,
        guest_preview_enabled: prev?.guest_preview_enabled ?? true,
      }));
    },
    [queryClient]
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const resp = await apiRequest<AuthTokenResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      applyAuthSession(resp);
    },
    [applyAuthSession]
  );

  const loginAsGuest = useCallback(async () => {
    const resp = await apiRequest<AuthTokenResponse>('/auth/guest', {
      method: 'POST',
    });
    applyAuthSession(resp);
  }, [applyAuthSession]);

  const bootstrap = useCallback(
    async (payload: {
      organization_name: string;
      full_name: string;
      email: string;
      password: string;
      load_sample_data: boolean;
    }) => {
      const resp = await apiRequest<AuthTokenResponse>('/auth/bootstrap', {
        method: 'POST',
        body: payload,
      });
      applyAuthSession(resp);
    },
    [applyAuthSession]
  );

  const register = useCallback(
    async (payload: {
      organization_name: string;
      full_name: string;
      email: string;
      password: string;
      load_sample_data: boolean;
    }) => {
      const resp = await apiRequest<AuthTokenResponse>('/auth/register', {
        method: 'POST',
        body: payload,
      });
      applyAuthSession(resp);
    },
    [applyAuthSession]
  );

  const logout = useCallback(() => {
    if (token) {
      void apiRequest('/auth/logout', { method: 'POST', token }).catch(() => undefined);
    }
    setToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient, token]);

  const hasRole = useCallback(
    (...roles: UserRole[]) => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      bootstrapStatus: bootstrapQuery.data,
      isLoadingAuth: bootstrapQuery.isLoading,
      authError: bootstrapQuery.error instanceof Error ? bootstrapQuery.error.message : null,
      refreshBootstrap,
      refreshUser,
      login,
      loginAsGuest,
      bootstrap,
      register,
      logout,
      hasRole,
    }),
    [
      token,
      user,
      bootstrapQuery.data,
      bootstrapQuery.isLoading,
      bootstrapQuery.error,
      refreshBootstrap,
      refreshUser,
      login,
      loginAsGuest,
      bootstrap,
      register,
      logout,
      hasRole,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
