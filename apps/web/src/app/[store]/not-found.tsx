import Link from 'next/link';
import { createTranslator } from '@/lib/i18n';

export default function StorefrontNotFoundPage() {
  const tr = createTranslator('en');

  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-bold text-slate-900">{tr('storefront.notFound.heading')}</h1>
      <p className="mt-3 text-base text-slate-600">{tr('storefront.notFound.description')}</p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-700 px-6 text-sm font-semibold text-white hover:bg-emerald-800"
      >
        {tr('storefront.notFound.backHome')}
      </Link>
    </main>
  );
}
