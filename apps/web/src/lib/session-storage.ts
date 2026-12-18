import { apiClient, isApiError } from './api-client';
import type { AuthenticatedUserSummary } from './api-types';
import type { StorageLike } from './cart-storage';

const SESSION_STORAGE_KEY = 'pk:session:v1';
const DEVICE_ID_STORAGE_KEY = 'pk:device-id:v1';

let inFlightRefreshPromise: Promise<StoredAuthSession | null> | null = null;

export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  deviceId: string;
  user: AuthenticatedUserSummary;
}

function getStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getOrCreateDeviceId(storage?: StorageLike | null): string {
  const store = getStorage(storage);
  if (store) {
    try {
      const existing = store.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && existing.trim().length >= 8) {
        return existing.trim();
      }
    } catch {
      // Fall through to generation.
    }
  }

  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `web-${crypto.randomUUID()}`
      : `web-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

  if (store) {
    try {
      store.setItem(DEVICE_ID_STORAGE_KEY, generated);
    } catch {
      // Ignore storage write failures.
    }
  }
  return generated;
}

export function readStoredSession(storage?: StorageLike | null): StoredAuthSession | null {
  const store = getStorage(storage);
  if (!store) {
    return null;
  }
  try {
    const raw = store.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.refreshToken === 'string' &&
      parsed.refreshToken.length > 0 &&
      typeof parsed.deviceId === 'string' &&
      parsed.deviceId.length > 0 &&
      typeof parsed.user === 'object' &&
      parsed.user !== null &&
      typeof parsed.user.id === 'string' &&
      typeof parsed.user.role === 'string'
    ) {
      return parsed as StoredAuthSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredSession(
  session: StoredAuthSession,
  storage?: StorageLike | null,
): void {
  const store = getStorage(storage);
  if (!store) {
    return;
  }
  try {
    store.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage write failures.
  }
}

export function clearStoredSession(storage?: StorageLike | null): void {
  const store = getStorage(storage);
  if (!store) {
    return;
  }
  try {
    store.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export async function refreshStoredSession(
  storage?: StorageLike | null,
): Promise<StoredAuthSession | null> {
  if (inFlightRefreshPromise && storage === undefined) {
    return inFlightRefreshPromise;
  }

  const run = async (): Promise<StoredAuthSession | null> => {
    const existing = readStoredSession(storage);
    if (!existing) {
      return null;
    }
    try {
      const refreshed = await apiClient.refreshSession({
        refreshToken: existing.refreshToken,
        deviceId: existing.deviceId,
      });
      const updated: StoredAuthSession = {
        ...existing,
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
      };
      writeStoredSession(updated, storage);
      return updated;
    } catch (error) {
      // Only revoke local session on auth rejection (401/403); keep 30-day session on transient network/5xx errors.
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        clearStoredSession(storage);
      }
      return null;
    }
  };

  if (storage !== undefined) {
    return run();
  }

  inFlightRefreshPromise = run().finally(() => {
    inFlightRefreshPromise = null;
  });
  return inFlightRefreshPromise;
}

/**
 * Runs an authenticated API call and retries once with a refreshed access token on 401.
 */
export async function runWithAuthRetry<T>(
  session: StoredAuthSession,
  fn: (accessToken: string) => Promise<T>,
  onSessionUpdate?: (next: StoredAuthSession | null) => void,
): Promise<T> {
  try {
    return await fn(session.accessToken);
  } catch (error) {
    if (isApiError(error) && error.status === 401) {
      const refreshed = await refreshStoredSession();
      if (!refreshed) {
        onSessionUpdate?.(null);
        throw error;
      }
      onSessionUpdate?.(refreshed);
      return fn(refreshed.accessToken);
    }
    throw error;
  }
}
