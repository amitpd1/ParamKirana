'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { type MessageKey, createTranslator } from '@/lib/i18n';
import { useAdminContext } from './AdminAuthContext';

const ADMIN_NAV_ITEMS: ReadonlyArray<{ href: string; labelKey: MessageKey }> = [
  { href: '/admin/stores', labelKey: 'admin.nav.stores' },
  { href: '/admin/catalog', labelKey: 'admin.nav.catalog' },
  { href: '/admin/flags', labelKey: 'admin.nav.flags' },
  { href: '/admin/orders', labelKey: 'admin.nav.orders' },
  { href: '/admin/audit', labelKey: 'admin.nav.audit' },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { session, locale, setLocale, signOut } = useAdminContext();
  const tr = createTranslator(locale);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto max-w-6xl px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-slate-900">{tr('admin.title')}</h1>
              <p className="text-xs text-slate-600">
                {tr('admin.auth.signedInAs', { phoneMasked: session.user.phoneMasked })}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label={tr('app.language.switchLabel')}
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setLocale('en')}
                  aria-pressed={locale === 'en'}
                  className={
                    locale === 'en'
                      ? 'min-h-[40px] rounded-md bg-emerald-700 px-2.5 text-xs font-semibold text-white'
                      : 'min-h-[40px] rounded-md px-2.5 text-xs font-medium text-slate-800'
                  }
                >
                  {tr('app.language.en')}
                </button>
                <button
                  type="button"
                  onClick={() => setLocale('kn')}
                  aria-pressed={locale === 'kn'}
                  className={
                    locale === 'kn'
                      ? 'min-h-[40px] rounded-md bg-emerald-700 px-2.5 text-xs font-semibold text-white'
                      : 'min-h-[40px] rounded-md px-2.5 text-xs font-medium text-slate-800'
                  }
                >
                  {tr('app.language.kn')}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                {tr('account.signOutCta')}
              </button>
            </div>
          </div>

          <nav
            aria-label={tr('admin.title')}
            className="mt-3 flex gap-1.5 overflow-x-auto pb-1"
          >
            {ADMIN_NAV_ITEMS.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={
                    isActive
                      ? 'inline-flex min-h-[44px] shrink-0 items-center rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white'
                      : 'inline-flex min-h-[44px] shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100'
                  }
                >
                  {tr(item.labelKey)}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
