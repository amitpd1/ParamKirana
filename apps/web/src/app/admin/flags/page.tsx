'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminContext } from '@/components/admin/AdminAuthContext';
import {
  adminApiClient,
  type AdminFeatureFlagView,
  extractEscalationSteps,
  parseEscalationStepsInput,
} from '@/lib/admin-api';
import { isApiError } from '@/lib/api-client';
import { createTranslator } from '@/lib/i18n';

interface OverrideDraft {
  scopeType: 'CITY' | 'STORE';
  scopeId: string;
  boolValue: boolean;
}

const DEFAULT_OVERRIDE_DRAFT: OverrideDraft = {
  scopeType: 'CITY',
  scopeId: '',
  boolValue: true,
};

export default function AdminFlagsPage() {
  const { locale, runAdminRequest } = useAdminContext();
  const tr = createTranslator(locale);

  const [flags, setFlags] = useState<AdminFeatureFlagView[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [escalationInputs, setEscalationInputs] = useState<string[]>(['0', '60', '120', '180', '300']);
  const [overrideDrafts, setOverrideDrafts] = useState<Record<string, OverrideDraft>>({});

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadFlags = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await runAdminRequest((token) =>
        adminApiClient.listFeatureFlags({ accessToken: token }),
      );
      setFlags(res.flags);
      const escFlag = res.flags.find((f) => f.key === 'order_escalation_config');
      if (escFlag) {
        setEscalationInputs(extractEscalationSteps(escFlag.defaultValue).map(String));
      }
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
    } finally {
      setIsLoading(false);
    }
  }, [runAdminRequest, tr]);

  useEffect(() => {
    void loadFlags();
  }, [loadFlags]);

  const updateFlag = async (
    key: string,
    payload: Parameters<typeof adminApiClient.updateFeatureFlag>[1],
  ): Promise<boolean> => {
    setBusyKey(key);
    setNotice(null);
    setErrorMessage(null);
    try {
      const res = await runAdminRequest((token) =>
        adminApiClient.updateFeatureFlag(key, payload, { accessToken: token }),
      );
      setFlags((prev) => prev.map((f) => (f.key === key ? res.flag : f)));
      if (key === 'order_escalation_config') {
        setEscalationInputs(extractEscalationSteps(res.flag.defaultValue).map(String));
      }
      setNotice(tr('admin.flags.savedNotice', { key }));
      return true;
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  const getDraft = (key: string): OverrideDraft => overrideDrafts[key] ?? DEFAULT_OVERRIDE_DRAFT;

  const setDraft = (key: string, patch: Partial<OverrideDraft>) => {
    setOverrideDrafts((prev) => ({
      ...prev,
      [key]: { ...(prev[key] ?? DEFAULT_OVERRIDE_DRAFT), ...patch },
    }));
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{tr('admin.flags.title')}</h2>
          <p className="mt-0.5 text-xs text-slate-600">{tr('admin.flags.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadFlags()}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
        >
          {tr('admin.common.refresh')}
        </button>
      </div>

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          {notice}
        </p>
      ) : null}

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </p>
      ) : null}

      {isLoading ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('app.loading')}
        </p>
      ) : (
        <div className="space-y-4">
          {flags.map((flag) => {
            const isEscalation = flag.key === 'order_escalation_config';
            const isBooleanFlag = typeof flag.defaultValue === 'boolean';
            const draft = getDraft(flag.key);

            return (
              <article
                key={flag.id}
                data-testid={`admin-flag-${flag.key}`}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-mono text-base font-bold text-slate-900">{flag.key}</h3>
                      {flag.killSwitch ? (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-900">
                          {tr('admin.flags.killSwitchActive')}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{flag.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isBooleanFlag ? (
                      <button
                        type="button"
                        disabled={busyKey === flag.key}
                        aria-pressed={Boolean(flag.defaultValue)}
                        onClick={() =>
                          void updateFlag(flag.key, { defaultValue: !flag.defaultValue })
                        }
                        className={
                          flag.defaultValue
                            ? 'min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800'
                            : 'min-h-[44px] rounded-xl border border-slate-300 bg-slate-100 px-4 text-xs font-bold text-slate-800 hover:bg-slate-200'
                        }
                      >
                        {tr('admin.flags.defaultLabel')}:{' '}
                        {flag.defaultValue ? tr('admin.flags.enabled') : tr('admin.flags.disabled')}
                      </button>
                    ) : null}

                    <button
                      type="button"
                      disabled={busyKey === flag.key}
                      aria-pressed={flag.killSwitch}
                      onClick={() => void updateFlag(flag.key, { killSwitch: !flag.killSwitch })}
                      className={
                        flag.killSwitch
                          ? 'min-h-[44px] rounded-xl bg-rose-700 px-4 text-xs font-bold text-white hover:bg-rose-800'
                          : 'min-h-[44px] rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-bold text-rose-900 hover:bg-rose-100'
                      }
                    >
                      {tr('admin.flags.killSwitchLabel')}:{' '}
                      {flag.killSwitch ? tr('admin.flags.enabled') : tr('admin.flags.disabled')}
                    </button>
                  </div>
                </div>

                {isEscalation ? (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-xs font-bold text-slate-800">
                      {tr('admin.flags.escalationStepsLabel')}
                    </p>
                    <div className="mt-2 grid grid-cols-5 gap-2">
                      {escalationInputs.map((val, idx) => (
                        <input
                          key={idx}
                          type="number"
                          min={idx === 0 ? 0 : 1}
                          value={val}
                          onChange={(event) => {
                            const next = [...escalationInputs];
                            next[idx] = event.target.value;
                            setEscalationInputs(next);
                          }}
                          aria-label={tr('admin.flags.escalationStepAria', { step: idx + 1 })}
                          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-2.5 text-center font-mono text-sm"
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === flag.key}
                      onClick={() => {
                        const parsed = parseEscalationStepsInput(escalationInputs);
                        if (!parsed) {
                          setErrorMessage(tr('admin.flags.escalationInvalid'));
                          return;
                        }
                        void updateFlag(flag.key, { defaultValue: parsed });
                      }}
                      className="mt-3 min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {tr('admin.common.save')}
                    </button>
                  </div>
                ) : null}

                {/* City / Store Overrides */}
                <div className="mt-4 border-t border-slate-200 pt-3">
                  <h4 className="text-xs font-bold text-slate-800">
                    {tr('admin.flags.overridesTitle', { count: flag.overrides.length })}
                  </h4>
                  {flag.overrides.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-500">{tr('admin.flags.noOverrides')}</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {flag.overrides.map((ov) => (
                        <li
                          key={ov.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                        >
                          <span className="font-mono text-slate-800">
                            {ov.scopeType === 'CITY'
                              ? tr('admin.flags.scopeCity')
                              : tr('admin.flags.scopeStore')}
                            : {ov.scopeId} → {JSON.stringify(ov.value)}
                          </span>
                          <button
                            type="button"
                            disabled={busyKey === flag.key}
                            onClick={() =>
                              void updateFlag(flag.key, {
                                removeOverride: {
                                  scopeType: ov.scopeType,
                                  scopeId: ov.scopeId,
                                },
                              })
                            }
                            className="min-h-[36px] rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-800 hover:bg-rose-50"
                          >
                            {tr('admin.flags.removeOverride')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {isBooleanFlag ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <select
                        aria-label={tr('admin.flags.scopeType')}
                        value={draft.scopeType}
                        onChange={(e) =>
                          setDraft(flag.key, {
                            scopeType: e.target.value as 'CITY' | 'STORE',
                          })
                        }
                        className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      >
                        <option value="CITY">{tr('admin.flags.scopeCity')}</option>
                        <option value="STORE">{tr('admin.flags.scopeStore')}</option>
                      </select>

                      <input
                        type="text"
                        value={draft.scopeId}
                        onChange={(e) => setDraft(flag.key, { scopeId: e.target.value })}
                        placeholder={tr('admin.flags.scopeIdPlaceholder')}
                        aria-label={tr('admin.flags.scopeIdPlaceholder')}
                        className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-xs"
                      />

                      <select
                        aria-label={tr('admin.flags.overrideValueLabel')}
                        value={String(draft.boolValue)}
                        onChange={(e) =>
                          setDraft(flag.key, { boolValue: e.target.value === 'true' })
                        }
                        className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      >
                        <option value="true">{tr('admin.flags.enabled')}</option>
                        <option value="false">{tr('admin.flags.disabled')}</option>
                      </select>

                      <button
                        type="button"
                        disabled={busyKey === flag.key || draft.scopeId.trim().length === 0}
                        onClick={() => {
                          void updateFlag(flag.key, {
                            override: {
                              scopeType: draft.scopeType,
                              scopeId: draft.scopeId.trim(),
                              value: draft.boolValue,
                            },
                          }).then((ok) => {
                            if (ok) {
                              setDraft(flag.key, { scopeId: '' });
                            }
                          });
                        }}
                        className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        {tr('admin.flags.addOverrideCta')}
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
