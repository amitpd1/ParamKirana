import en from '../messages/en.json';

export default function HomePage() {
  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-bold text-teal-800">{en['app.title']}</h1>
      <p className="mt-3 text-base text-slate-600">{en['app.description']}</p>
    </main>
  );
}
