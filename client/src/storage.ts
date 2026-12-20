const memoryLocal = new Map<string, string>();
const memorySession = new Map<string, string>();

export function safeLocalGet(key: string): string | null {
  if (typeof window === 'undefined') return memoryLocal.get(key) ?? null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryLocal.get(key) ?? null;
  }
}

export function safeLocalSet(key: string, value: string): void {
  memoryLocal.set(key, value);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function safeLocalRemove(key: string): void {
  memoryLocal.delete(key);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function safeSessionGet(key: string): string | null {
  if (typeof window === 'undefined') return memorySession.get(key) ?? null;
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return memorySession.get(key) ?? null;
  }
}

export function safeSessionSet(key: string, value: string): void {
  memorySession.set(key, value);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export function safeSessionRemove(key: string): void {
  memorySession.delete(key);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}
