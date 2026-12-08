import type { Metadata } from 'next';
import './globals.css';
import en from '../messages/en.json';

export const metadata: Metadata = {
  title: en['app.title'],
  description: en['app.description'],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
