'use client';

import { maskPhone } from '@paramkirana/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { apiClient, isApiError } from '@/lib/api-client';
import { type SupportedLocale, createTranslator } from '@/lib/i18n';
import { normalizeIndianPhoneInput } from '@/lib/order-helpers';
import {
  getOrCreateDeviceId,
  type StoredAuthSession,
  writeStoredSession,
} from '@/lib/session-storage';
import { useDialogFocusTrap } from '@/lib/use-dialog-focus-trap';

export interface PhoneOtpModalProps {
  isOpen: boolean;
  inline?: boolean;
  locale: SupportedLocale;
  purpose: 'LOGIN' | 'CHECKOUT';
  roleHint?: 'CUSTOMER' | 'OWNER' | 'STAFF' | 'ADMIN';
  showNameField?: boolean;
  onAuthenticated: (session: StoredAuthSession) => void;
  onClose?: () => void;
}

const CONSENT_VERSION = '1.0';

interface WebOtpCredential {
  code?: string;
}

export function PhoneOtpModal({
  isOpen,
  inline = false,
  locale,
  purpose,
  roleHint = 'CUSTOMER',
  showNameField = true,
  onAuthenticated,
  onClose,
}: PhoneOtpModalProps) {
  const tr = createTranslator(locale);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const [step, setStep] = useState<'PHONE' | 'CODE'>('PHONE');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [isAge18Plus, setIsAge18Plus] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [showPrivacySummary, setShowPrivacySummary] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [expiresMinutes, setExpiresMinutes] = useState(5);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useDialogFocusTrap(!inline && isOpen, dialogRef, () => onClose?.());

  // Best-effort WebOTP API auto-fill on Android Chrome when waiting for SMS OTP.
  useEffect(() => {
    if (!isOpen || step !== 'CODE' || typeof window === 'undefined') {
      return;
    }
    if (!('OTPCredential' in window) || !navigator.credentials) {
      return;
    }

    const controller = new AbortController();
    const requestOptions = {
      otp: { transport: ['sms'] },
      signal: controller.signal,
    } as unknown as CredentialRequestOptions;

    void navigator.credentials
      .get(requestOptions)
      .then((cred) => {
        const maybeOtp = cred as WebOtpCredential | null;
        if (maybeOtp?.code && /^\d{6}$/.test(maybeOtp.code)) {
          setOtpCode(maybeOtp.code);
        }
      })
      .catch(() => undefined);

    return () => {
      controller.abort();
    };
  }, [isOpen, step]);

  if (!isOpen) {
    return null;
  }

  const handleRequestOtp = async (event?: FormEvent) => {
    event?.preventDefault();
    setErrorMessage(null);

    const parsedPhone = normalizeIndianPhoneInput(phoneInput);
    if (!parsedPhone) {
      setErrorMessage(tr('auth.otp.invalidPhone'));
      return;
    }
    if (!isAge18Plus || !privacyAccepted) {
      setErrorMessage(tr('auth.otp.consentRequired'));
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiClient.requestOtp({
        phone: parsedPhone,
        purpose,
        roleHint,
      });
      setNormalizedPhone(parsedPhone);
      setExpiresMinutes(Math.max(1, Math.round(response.expiresInSeconds / 60)));
      setStep('CODE');
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!normalizedPhone) {
      setStep('PHONE');
      return;
    }
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setErrorMessage(tr('auth.otp.invalidCode'));
      return;
    }

    setIsSubmitting(true);
    try {
      const deviceId = getOrCreateDeviceId();
      const verified = await apiClient.verifyOtp({
        phone: normalizedPhone,
        code: cleanCode,
        purpose,
        deviceId,
        platform: 'WEB',
        consentVersion: CONSENT_VERSION,
        language: locale,
        isAge18Plus: true,
        ...(nameInput.trim().length > 0 ? { name: nameInput.trim() } : {}),
      });

      const session: StoredAuthSession = {
        accessToken: verified.accessToken,
        refreshToken: verified.refreshToken,
        deviceId,
        user: verified.user,
      };
      writeStoredSession(session);
      onAuthenticated(session);
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const cardContent = (
    <div
      ref={dialogRef}
      tabIndex={inline ? undefined : -1}
      role={inline ? undefined : 'dialog'}
      aria-modal={inline ? undefined : true}
      aria-labelledby="phone-otp-title"
      className={
        inline
          ? 'w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm'
          : 'w-full max-w-md rounded-t-2xl bg-white p-5 shadow-2xl focus:outline-none sm:rounded-2xl'
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="phone-otp-title" className="text-lg font-bold text-slate-900">
            {tr('auth.otp.title')}
          </h2>
          <p className="mt-1 text-xs text-slate-600">{tr('auth.otp.subtitle')}</p>
        </div>
        {!inline && onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('auth.otp.close')}
            className="inline-flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-slate-200 text-lg font-bold text-slate-700 hover:bg-slate-100"
          >
            ×
          </button>
        ) : null}
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
        >
          {errorMessage}
        </p>
      ) : null}

      {step === 'PHONE' ? (
        <form onSubmit={(event) => void handleRequestOtp(event)} className="mt-4 space-y-4">
          <div>
            <label htmlFor="otp-phone-input" className="block text-xs font-semibold text-slate-800">
              {tr('auth.otp.phoneLabel')}
            </label>
            <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/20">
              <span className="pl-3.5 text-sm font-semibold text-slate-600">+91</span>
              <input
                id="otp-phone-input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                value={phoneInput}
                onChange={(event) => setPhoneInput(event.target.value)}
                placeholder={tr('auth.otp.phonePlaceholder')}
                className="min-h-[48px] w-full rounded-r-xl bg-transparent px-3 text-sm text-slate-900 focus:outline-none"
                required
              />
            </div>
          </div>

          {showNameField ? (
            <div>
              <label
                htmlFor="otp-name-input"
                className="block text-xs font-semibold text-slate-800"
              >
                {tr('auth.otp.nameLabel')}
              </label>
              <input
                id="otp-name-input"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={nameInput}
                onChange={(event) => setNameInput(event.target.value)}
                placeholder={tr('auth.otp.namePlaceholder')}
                className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              />
            </div>
          ) : null}

          <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="flex min-h-[48px] cursor-pointer items-center gap-3 py-1 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={isAge18Plus}
                onChange={(event) => setIsAge18Plus(event.target.checked)}
                className="h-5 w-5 shrink-0 rounded border-slate-400 accent-emerald-700"
              />
              <span>{tr('auth.otp.ageConsent')}</span>
            </label>

            <label className="flex min-h-[48px] cursor-pointer items-center gap-3 py-1 text-xs text-slate-800">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(event) => setPrivacyAccepted(event.target.checked)}
                className="h-5 w-5 shrink-0 rounded border-slate-400 accent-emerald-700"
              />
              <span>{tr('auth.otp.privacyConsent')}</span>
            </label>

            <button
              type="button"
              onClick={() => setShowPrivacySummary((prev) => !prev)}
              className="inline-flex min-h-[48px] items-center text-xs font-semibold text-emerald-800 underline underline-offset-2"
            >
              {tr('auth.otp.privacyToggle')}
            </button>

            {showPrivacySummary ? (
              <p className="rounded-lg bg-white p-2.5 text-xs leading-relaxed text-slate-700">
                {tr('auth.otp.privacySummary')}
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {isSubmitting ? tr('auth.otp.sending') : tr('auth.otp.sendCta')}
          </button>
        </form>
      ) : (
        <form onSubmit={(event) => void handleVerifyOtp(event)} className="mt-4 space-y-4">
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
            {tr('auth.otp.sentNotice', {
              phoneMasked: normalizedPhone ? maskPhone(normalizedPhone) : '',
              minutes: expiresMinutes,
            })}
          </p>

          <div>
            <label htmlFor="otp-code-input" className="block text-xs font-semibold text-slate-800">
              {tr('auth.otp.codeLabel')}
            </label>
            <input
              id="otp-code-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otpCode}
              onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder={tr('auth.otp.codePlaceholder')}
              className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-300 px-4 text-center text-lg font-bold tracking-[0.35em] text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {isSubmitting ? tr('auth.otp.verifying') : tr('auth.otp.verifyCta')}
          </button>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setStep('PHONE');
                setOtpCode('');
                setErrorMessage(null);
              }}
              className="inline-flex min-h-[48px] items-center px-2 text-xs font-semibold text-slate-700 underline underline-offset-2"
            >
              {tr('auth.otp.changePhone')}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleRequestOtp()}
              className="inline-flex min-h-[48px] items-center px-2 text-xs font-semibold text-emerald-800 underline underline-offset-2"
            >
              {tr('auth.otp.resendCta')}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  if (inline) {
    return cardContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
    >
      {cardContent}
    </div>
  );
}
