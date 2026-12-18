'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { PhoneOtpModal } from '@/components/auth/PhoneOtpModal';
import { isAdminRole } from '@/lib/admin-api';
import { apiClient, isApiError } from '@/lib/api-client';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import {
  clearStoredSession,
  readStoredSession,
  runWithAuthRetry,
  type StoredAuthSession,
} from '@/lib/session-storage';

export interface AdminContextValue {
  session: StoredAuthSession;
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
  signOut: () => Promise<void>;
  runAdminRequest: <T>(fn: (accessToken: string) => Promise<T>) => Promise<T>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export function useAdminContext(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error('useAdminContext must be used inside AdminAuthProvider');
  }
  return ctx;
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const tr = createTranslator(locale);

  const [session, setSession] = useState<StoredAuthSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setSession(readStoredSession());
    setHydrated(true);
  }, []);

  const isNonAdminSignedIn = Boolean(hydrated && session && !isAdminRole(session.user.role));

  // Redirect non-admin users away from /admin/** automatically.
  useEffect(() => {
    if (!isNonAdminSignedIn) {
      return;
    }
    const timer = window.setTimeout(() => {
      router.replace('/');
    }, 1_500);
    return () => window.clearTimeout(timer);
  }, [isNonAdminSignedIn, router]);

  const signOut = useCallback(async () => {
    if (session) {
      await runWithAuthRetry(
        session,
        (token) =>
          apiClient.logout({ refreshToken: session.refreshToken }, { accessToken: token }),
        undefined,
      ).catch(() => undefined);
    }
    clearStoredSession();
    setSession(null);
  }, [session]);

  const runAdminRequest = useCallback(
    async <T,>(fn: (accessToken: string) => Promise<T>): Promise<T> => {
      if (!session || !isAdminRole(session.user.role)) {
        throw new Error('ADMIN_AUTH_REQUIRED');
      }
      try {
        return await runWithAuthRetry(session, fn, setSession);
      } catch (error) {
        if (isApiError(error) && error.status === 403) {
          router.replace('/');
        }
        throw error;
      }
    },
    [session, router],
  );

  const contextValue = useMemo<AdminContextValue | null>(() => {
    if (!session || !isAdminRole(session.user.role)) {
      return null;
    }
    return {
      session,
      locale,
      setLocale,
      signOut,
      runAdminRequest,
    };
  }, [session, locale, signOut, runAdminRequest]);

  if (!hydrated) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12 text-center text-sm text-slate-600">
        {tr('app.loading')}
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-10">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-900">{tr('admin.title')}</h1>
          <p className="mt-1 text-sm text-slate-600">{tr('admin.auth.loginSubtitle')}</p>
        </div>
        <PhoneOtpModal
          isOpen
          inline
          locale={locale}
          purpose="LOGIN"
          roleHint="ADMIN"
          showNameField={false}
          onAuthenticated={(newSession) => setSession(newSession)}
        />
      </main>
    );
  }

  if (!isAdminRole(session.user.role) || !contextValue) {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <section className="rounded-2xl border border-rose-300 bg-rose-50 p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-rose-950">{tr('admin.auth.forbiddenTitle')}</h1>
          <p className="mt-2 text-sm text-rose-900">
            {tr('admin.auth.forbiddenBody', { role: session.user.role })}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-rose-700 px-5 text-sm font-bold text-white hover:bg-rose-800"
            >
              {tr('admin.auth.goHome')}
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-rose-300 bg-white px-5 text-sm font-semibold text-rose-900 hover:bg-rose-100"
            >
              {tr('account.signOutCta')}
            </button>
          </div>
        </section>
      </main>
    );
  }

  return <AdminContext.Provider value={contextValue}>{children}</AdminContext.Provider>;
}
