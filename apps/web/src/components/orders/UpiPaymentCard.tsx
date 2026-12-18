'use client';

import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { formatInrFromPaise } from '@/lib/formatters';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';

export interface UpiPaymentCardProps {
  upiIntentUri: string;
  payeeName: string;
  amountPaise: number;
  locale: SupportedLocale;
}

/**
 * Renders a client-side UPI QR code (zero server payment collection) and an Android-friendly
 * `upi://pay` deep link so the customer pays the kirana store directly.
 */
export function UpiPaymentCard({
  upiIntentUri,
  payeeName,
  amountPaise,
  locale,
}: UpiPaymentCardProps) {
  const tr = createTranslator(locale);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!upiIntentUri.startsWith('upi://pay?')) {
      setQrDataUrl(null);
      return;
    }

    void QRCode.toDataURL(upiIntentUri, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [upiIntentUri]);

  if (!upiIntentUri.startsWith('upi://pay?')) {
    return null;
  }

  return (
    <section
      aria-label={tr('orderTrack.upiTitle')}
      className="rounded-2xl border border-store-border bg-white p-5 shadow-sm"
    >
      <h2 className="text-base font-bold text-store-text">{tr('orderTrack.upiTitle')}</h2>
      <p className="mt-1 text-xs text-store-text-muted">
        {tr('orderTrack.upiPayee', { payee: payeeName })} ·{' '}
        {tr('orderTrack.upiAmount', { amount: formatInrFromPaise(amountPaise) })}
      </p>

      <div className="mt-4 flex flex-col items-center gap-3">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={tr('orderTrack.upiQrAlt', { payee: payeeName })}
            width={220}
            height={220}
            className="h-[220px] w-[220px] rounded-xl border border-store-border bg-white p-2"
          />
        ) : null}

        <a
          href={upiIntentUri}
          className="inline-flex min-h-[48px] w-full max-w-xs items-center justify-center rounded-xl bg-store-primary px-5 text-sm font-bold text-store-primary-fg hover:bg-store-accent"
        >
          {tr('orderTrack.upiOpenApp')}
        </a>

        <p className="text-center text-xs text-store-text-muted">{tr('orderTrack.upiHint')}</p>
      </div>
    </section>
  );
}
