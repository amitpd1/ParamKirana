'use client';

import { AUDIT_ACTOR_TYPES, type AuditActorType } from '@paramkirana/shared';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useAdminContext } from '@/components/admin/AdminAuthContext';
import { adminApiClient, type AdminAuditLogView, formatJsonForDiff } from '@/lib/admin-api';
import { isApiError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/formatters';
import { type MessageKey, createTranslator } from '@/lib/i18n';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getActorTypeKey(actorType: AuditActorType): MessageKey {
  switch (actorType) {
    case 'OWNER':
      return 'admin.audit.actorType.OWNER';
    case 'ADMIN':
      return 'admin.audit.actorType.ADMIN';
    case 'OWNER_AGENT_ASSISTED':
      return 'admin.audit.actorType.OWNER_AGENT_ASSISTED';
    case 'SYSTEM':
      return 'admin.audit.actorType.SYSTEM';
  }
}

interface AppliedAuditFilters {
  actorType: AuditActorType | '';
  storeId: string;
  action: string;
}

export default function AdminAuditPage() {
  const { locale, runAdminRequest } = useAdminContext();
  const tr = createTranslator(locale);

  const [actorTypeFilter, setActorTypeFilter] = useState<AuditActorType | ''>('');
  const [storeIdInput, setStoreIdInput] = useState('');
  const [actionInput, setActionInput] = useState('');
  const [appliedFilters, setAppliedFilters] = useState<AppliedAuditFilters>({
    actorType: '',
    storeId: '',
    action: '',
  });

  const [logs, setLogs] = useState<AdminAuditLogView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);

  const loadLogs = useCallback(
    async (filters: AppliedAuditFilters, cursor?: string) => {
      fetchControllerRef.current?.abort();
      const controller = new AbortController();
      fetchControllerRef.current = controller;

      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await runAdminRequest((token) =>
          adminApiClient.listAuditLogs(
            {
              actorType: filters.actorType || undefined,
              storeId: filters.storeId || undefined,
              action: filters.action || undefined,
              cursor,
              limit: 50,
            },
            { accessToken: token, signal: controller.signal },
          ),
        );
        if (controller.signal.aborted) {
          return;
        }
        setLogs((prev) => (cursor ? [...prev, ...res.logs] : res.logs));
        setNextCursor(res.nextCursor);
        setHasMore(res.hasMore);
      } catch (error) {
        if (!controller.signal.aborted) {
          setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    [runAdminRequest, tr],
  );

  useEffect(() => {
    void loadLogs(appliedFilters);
    return () => {
      fetchControllerRef.current?.abort();
    };
  }, [appliedFilters, loadLogs]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanedStoreId = storeIdInput.trim();
    if (cleanedStoreId.length > 0 && !UUID_PATTERN.test(cleanedStoreId)) {
      setErrorMessage(tr('error.generic'));
      return;
    }
    setErrorMessage(null);
    setAppliedFilters({
      actorType: actorTypeFilter,
      storeId: cleanedStoreId,
      action: actionInput.trim(),
    });
  };

  const toggleExpand = (id: string) => {
    setExpandedLogIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-900">{tr('admin.audit.title')}</h2>
        <button
          type="button"
          onClick={() => void loadLogs(appliedFilters)}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
        >
          {tr('admin.common.refresh')}
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4"
      >
        <select
          aria-label={tr('admin.audit.filterActor')}
          value={actorTypeFilter}
          onChange={(event) => {
            const nextActor = event.target.value as AuditActorType | '';
            setActorTypeFilter(nextActor);
            setAppliedFilters((prev) => ({ ...prev, actorType: nextActor }));
          }}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">{tr('admin.common.all')}</option>
          {AUDIT_ACTOR_TYPES.map((actor) => (
            <option key={actor} value={actor}>
              {tr(getActorTypeKey(actor))}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={storeIdInput}
          onChange={(event) => setStoreIdInput(event.target.value)}
          placeholder={tr('admin.audit.filterStoreId')}
          aria-label={tr('admin.audit.filterStoreId')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 font-mono text-xs"
        />

        <input
          type="text"
          value={actionInput}
          onChange={(event) => setActionInput(event.target.value)}
          placeholder={tr('admin.audit.filterAction')}
          aria-label={tr('admin.audit.filterAction')}
          className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-xs"
        />

        <button
          type="submit"
          className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
        >
          {tr('admin.common.search')}
        </button>
      </form>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </p>
      ) : null}

      {isLoading && logs.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('app.loading')}
        </p>
      ) : logs.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          {tr('admin.common.noData')}
        </p>
      ) : (
        <ul className="space-y-3">
          {logs.map((log) => {
            const isExpanded = Boolean(expandedLogIds[log.id]);
            const beforeStr = formatJsonForDiff(log.beforeJson);
            const afterStr = formatJsonForDiff(log.afterJson);

            return (
              <li
                key={log.id}
                data-testid={`admin-audit-row-${log.action}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          log.actorType === 'OWNER_AGENT_ASSISTED'
                            ? 'rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-900'
                            : log.actorType === 'ADMIN'
                              ? 'rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900'
                              : 'rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800'
                        }
                      >
                        {tr(getActorTypeKey(log.actorType))}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {log.action}
                      </span>
                      {log.toolName ? (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[11px] text-indigo-800">
                          {log.toolName}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-600">
                      {formatIstDateTime(log.createdAt)} · {log.entityType} ({log.entityId})
                      {log.storeId ? ` · ${tr('admin.audit.storeIdLabel', { id: log.storeId })}` : ''}
                      {log.agentActionId
                        ? ` · ${tr('admin.audit.agentActionLabel', { id: log.agentActionId })}`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(log.id)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    {isExpanded ? tr('admin.audit.hideDiff') : tr('admin.audit.viewDiff')}
                  </button>
                </div>

                {isExpanded ? (
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-bold text-slate-700">
                        {tr('admin.audit.beforeLabel')}
                      </p>
                      <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-rose-200">
                        {beforeStr || tr('admin.audit.emptyJson')}
                      </pre>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-700">
                        {tr('admin.audit.afterLabel')}
                      </p>
                      <pre className="mt-1 max-h-64 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] text-emerald-200">
                        {afterStr || tr('admin.audit.emptyJson')}
                      </pre>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {hasMore && nextCursor ? (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadLogs(appliedFilters, nextCursor)}
            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
          >
            {tr('admin.common.loadMore')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
