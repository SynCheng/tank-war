import type {
  AuthMeResponse,
  AuthMutationResponse,
  EquipCosmeticsResponse,
  LoginPreviewResponse,
  RedeemCodeResponse,
} from '@tank-war/shared';

function getApiBase(): string {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured && configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  return window.location.origin;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${getApiBase()}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({ ok: false, message: '服务响应异常' }))) as T;
  return data;
}

let inFlightGuestPromise: Promise<AuthMeResponse> | null = null;

export const accountApi = {
  getMe: () => apiFetch<AuthMeResponse>('/api/me', { method: 'GET' }),

  ensureGuest: (displayName?: string): Promise<AuthMeResponse> => {
    if (inFlightGuestPromise) return inFlightGuestPromise;
    inFlightGuestPromise = apiFetch<AuthMeResponse>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify(displayName ? { displayName } : {}),
    }).finally(() => {
      inFlightGuestPromise = null;
    });
    return inFlightGuestPromise;
  },

  register: (payload: {
    username: string;
    password: string;
    displayName?: string;
    rememberMe?: boolean;
  }) =>
    apiFetch<AuthMutationResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginPreview: (payload: {
    username: string;
    password: string;
    rememberMe?: boolean;
  }) =>
    apiFetch<LoginPreviewResponse>('/api/auth/login-preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginConfirm: (payload: {
    username: string;
    password: string;
    rememberMe?: boolean;
  }) =>
    apiFetch<AuthMutationResponse>('/api/auth/login-confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => apiFetch<AuthMutationResponse>('/api/auth/logout', { method: 'POST' }),

  logoutAll: () => apiFetch<AuthMutationResponse>('/api/auth/logout-all', { method: 'POST' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<AuthMutationResponse>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  bindEmail: (currentPassword: string, email: string) =>
    apiFetch<AuthMutationResponse>('/api/auth/email/bind', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, email }),
    }),

  verifyEmail: (token: string) =>
    apiFetch<AuthMutationResponse>('/api/auth/email/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  forgotPassword: (identifier: string) =>
    apiFetch<AuthMutationResponse>('/api/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),

  resetPassword: (token: string, newPassword: string) =>
    apiFetch<AuthMutationResponse>('/api/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    }),

  equipCosmetics: (payload: {
    posterId?: string;
    boardId?: string;
    displayName?: string;
    expectedVersion?: number;
  }) =>
    apiFetch<EquipCosmeticsResponse>('/api/cosmetics/equip', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  redeemCode: (code: string, displayName?: string) =>
    apiFetch<RedeemCodeResponse>('/api/cosmetics/redeem', {
      method: 'POST',
      body: JSON.stringify({ code, displayName }),
    }),
};
