import { create } from 'zustand';
import {
  fetchMe,
  loginAccount,
  registerAccount,
  type AuthUser,
  type Entitlement,
} from '@/api/authBilling';

const TOKEN_KEY = 'banana-auth-token';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  entitlement: Entitlement | null;
  loading: boolean;
  error: string | null;
  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: readToken(),
  user: null,
  entitlement: null,
  loading: false,
  error: null,

  hydrate: async () => {
    const token = readToken();
    set({ token });
    if (!token) {
      set({ user: null, entitlement: null });
      return;
    }
    try {
      set({ loading: true, error: null });
      const res = await fetchMe();
      if (!res.success || !res.data) {
        writeToken(null);
        set({ token: null, user: null, entitlement: null });
        return;
      }
      set({
        user: res.data.user,
        entitlement: res.data.entitlement,
      });
    } catch {
      writeToken(null);
      set({ token: null, user: null, entitlement: null });
    } finally {
      set({ loading: false });
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const res = await loginAccount(email, password);
      if (!res.success || !res.data?.token) {
        throw new Error(res.error || res.message || '登录失败');
      }
      writeToken(res.data.token);
      set({
        token: res.data.token,
        user: res.data.user,
        entitlement: res.data.entitlement,
      });
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.message ||
        '登录失败';
      set({ error: msg });
      throw err;
    } finally {
      set({ loading: false });
    }
  },

  register: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const res = await registerAccount(email, password);
      if (!res.success || !res.data?.token) {
        throw new Error(res.error || res.message || '注册失败');
      }
      writeToken(res.data.token);
      set({
        token: res.data.token,
        user: res.data.user,
        entitlement: res.data.entitlement,
      });
    } catch (err: any) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.message ||
        '注册失败';
      set({ error: msg });
      throw err;
    } finally {
      set({ loading: false });
    }
  },

  logout: () => {
    writeToken(null);
    set({ token: null, user: null, entitlement: null, error: null });
  },

  refreshMe: async () => {
    if (!get().token) return;
    const res = await fetchMe();
    if (res.success && res.data) {
      set({ user: res.data.user, entitlement: res.data.entitlement });
    }
  },
}));

export function getAuthToken(): string | null {
  return useAuthStore.getState().token || readToken();
}
