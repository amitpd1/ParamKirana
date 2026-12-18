import { createTranslator } from '@/lib/i18n';

export default function HomePage() {
  const tr = createTranslator('en');

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-bold text-store-primary">{tr('app.title')}</h1>
      <p className="mt-3 text-base text-slate-600">{tr('app.description')}</p>
      <p className="mt-6 text-sm font-medium text-slate-700">{tr('payment.trustNotice')}</p>
    </main>
  );
}
