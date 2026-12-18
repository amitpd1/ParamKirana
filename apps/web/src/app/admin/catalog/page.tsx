'use client';

import type { MasterProductStatus, ProductReviewStatus } from '@paramkirana/shared';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useAdminContext } from '@/components/admin/AdminAuthContext';
import {
  adminApiClient,
  type AdminCustomItemView,
  type AdminImportCatalogSummary,
  type AdminMasterProductView,
  type CatalogImportRowError,
  extractCatalogImportErrors,
} from '@/lib/admin-api';
import { isApiError } from '@/lib/api-client';
import { formatInrFromPaise } from '@/lib/formatters';
import { type MessageKey, createTranslator } from '@/lib/i18n';

type CatalogTab = 'PRODUCTS' | 'IMPORT' | 'CUSTOM_QUEUE';

function getReviewStatusKey(status: ProductReviewStatus): MessageKey {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'admin.catalog.reviewStatus.PENDING_REVIEW';
    case 'APPROVED':
      return 'admin.catalog.reviewStatus.APPROVED';
    case 'REJECTED':
      return 'admin.catalog.reviewStatus.REJECTED';
  }
}

function getProductStatusKey(status: MasterProductStatus): MessageKey {
  switch (status) {
    case 'ACTIVE':
      return 'admin.catalog.productStatus.ACTIVE';
    case 'BLOCKED':
      return 'admin.catalog.productStatus.BLOCKED';
    case 'MERGED':
      return 'admin.catalog.productStatus.MERGED';
  }
}

export default function AdminCatalogPage() {
  const { locale, runAdminRequest } = useAdminContext();
  const tr = createTranslator(locale);

  const [activeTab, setActiveTab] = useState<CatalogTab>('PRODUCTS');

  // Master products state (draft vs applied filters prevents fetch-on-every-keystroke)
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<MasterProductStatus | ''>('');
  const [products, setProducts] = useState<AdminMasterProductView[]>([]);
  const [productsNextCursor, setProductsNextCursor] = useState<string | null>(null);
  const [productsHasMore, setProductsHasMore] = useState(false);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const productsAbortRef = useRef<AbortController | null>(null);

  // Edit product state
  const [editingProduct, setEditingProduct] = useState<AdminMasterProductView | null>(null);
  const [editBrand, setEditBrand] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editNameKn, setEditNameKn] = useState('');
  const [editSynonyms, setEditSynonyms] = useState('');
  const [editMrpRupees, setEditMrpRupees] = useState('');
  const [editPackSize, setEditPackSize] = useState('');
  const [editNetQuantity, setEditNetQuantity] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editStatus, setEditStatus] = useState<MasterProductStatus>('ACTIVE');
  const [isSavingProduct, setIsSavingProduct] = useState(false);

  // CSV Import state
  const [csvText, setCsvText] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<AdminImportCatalogSummary | null>(null);
  const [importErrors, setImportErrors] = useState<CatalogImportRowError[]>([]);

  // Custom items review queue state
  const [reviewFilter, setReviewFilter] = useState<ProductReviewStatus>('PENDING_REVIEW');
  const [customItems, setCustomItems] = useState<AdminCustomItemView[]>([]);
  const [customNextCursor, setCustomNextCursor] = useState<string | null>(null);
  const [customHasMore, setCustomHasMore] = useState(false);
  const [isLoadingCustom, setIsLoadingCustom] = useState(false);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [busyCustomId, setBusyCustomId] = useState<string | null>(null);

  // Promote-to-master modal/inline form state
  const [promotingItem, setPromotingItem] = useState<AdminCustomItemView | null>(null);
  const [promoteBrand, setPromoteBrand] = useState('');
  const [promoteNameEn, setPromoteNameEn] = useState('');
  const [promoteNameKn, setPromoteNameKn] = useState('');
  const [promotePackSize, setPromotePackSize] = useState('');
  const [promoteNetQty, setPromoteNetQty] = useState('');
  const [promoteOrigin, setPromoteOrigin] = useState('India');

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadProducts = useCallback(
    async (cursor?: string) => {
      productsAbortRef.current?.abort();
      const controller = new AbortController();
      productsAbortRef.current = controller;

      setIsLoadingProducts(true);
      setErrorMessage(null);
      try {
        const res = await runAdminRequest((token) =>
          adminApiClient.listMasterCatalog(
            {
              q: appliedSearch || undefined,
              status: statusFilter || undefined,
              cursor,
              limit: 50,
            },
            { accessToken: token, signal: controller.signal },
          ),
        );
        if (controller.signal.aborted) {
          return;
        }
        setProducts((prev) => (cursor ? [...prev, ...res.products] : res.products));
        setProductsNextCursor(res.nextCursor);
        setProductsHasMore(res.hasMore);
      } catch (error) {
        if (!controller.signal.aborted) {
          setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingProducts(false);
        }
      }
    },
    [runAdminRequest, appliedSearch, statusFilter, tr],
  );

  const loadCustomItems = useCallback(
    async (cursor?: string) => {
      setIsLoadingCustom(true);
      setErrorMessage(null);
      try {
        const res = await runAdminRequest((token) =>
          adminApiClient.listCustomItems(
            { reviewStatus: reviewFilter, cursor, limit: 50 },
            { accessToken: token },
          ),
        );
        setCustomItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
        setCustomNextCursor(res.nextCursor);
        setCustomHasMore(res.hasMore);
      } catch (error) {
        setErrorMessage(isApiError(error) ? error.message : tr('error.network'));
      } finally {
        setIsLoadingCustom(false);
      }
    },
    [runAdminRequest, reviewFilter, tr],
  );

  useEffect(() => {
    if (activeTab === 'PRODUCTS') {
      void loadProducts();
    } else if (activeTab === 'CUSTOM_QUEUE') {
      void loadCustomItems();
    }
    return () => {
      productsAbortRef.current?.abort();
    };
  }, [activeTab, loadProducts, loadCustomItems]);

  const startEditProduct = (product: AdminMasterProductView) => {
    setEditingProduct(product);
    setEditBrand(product.brand);
    setEditNameEn(product.nameEn);
    setEditNameKn(product.nameKn);
    setEditSynonyms(product.synonyms.join(', '));
    setEditMrpRupees((product.mrpPaise / 100).toFixed(2));
    setEditPackSize(product.packSizeLabel);
    setEditNetQuantity(product.netQuantityLabel);
    setEditOrigin(product.countryOfOrigin);
    setEditImageUrl(product.imageUrl ?? '');
    setEditStatus(product.status);
    setNotice(null);
    setErrorMessage(null);
  };

  const handleSaveProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingProduct) {
      return;
    }
    const mrpPaise = Math.round(Number(editMrpRupees) * 100);
    if (!Number.isInteger(mrpPaise) || mrpPaise <= 0) {
      setErrorMessage(tr('error.generic'));
      return;
    }

    setIsSavingProduct(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const trimmedImage = editImageUrl.trim();
      const res = await runAdminRequest((token) =>
        adminApiClient.updateMasterProduct(
          editingProduct.id,
          {
            brand: editBrand.trim(),
            nameEn: editNameEn.trim(),
            nameKn: editNameKn.trim(),
            synonyms: editSynonyms
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            mrpPaise,
            packSizeLabel: editPackSize.trim(),
            netQuantityLabel: editNetQuantity.trim(),
            countryOfOrigin: editOrigin.trim(),
            imageUrl: trimmedImage.length > 0 ? trimmedImage : null,
            status: editStatus,
          },
          { accessToken: token },
        ),
      );
      setProducts((prev) =>
        prev.map((item) => (item.id === editingProduct.id ? { ...item, ...res.product } : item)),
      );
      setEditingProduct(null);
      setNotice(tr('admin.catalog.savedNotice'));
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.onerror = () => {
      setErrorMessage(tr('error.generic'));
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleImportCsv = async (event: FormEvent) => {
    event.preventDefault();
    if (!csvText.trim()) {
      return;
    }
    setIsImporting(true);
    setImportSummary(null);
    setImportErrors([]);
    setErrorMessage(null);
    try {
      const summary = await runAdminRequest((token) =>
        adminApiClient.importMasterCatalog({ csv: csvText }, { accessToken: token }),
      );
      setImportSummary(summary);
    } catch (error) {
      const rowErrors = extractCatalogImportErrors(error);
      if (rowErrors.length > 0) {
        setImportErrors(rowErrors);
      } else {
        setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
      }
    } finally {
      setIsImporting(false);
    }
  };

  const openPromoteForm = (item: AdminCustomItemView) => {
    setPromotingItem(item);
    setPromoteBrand('');
    setPromoteNameEn(item.customNameEn ?? '');
    setPromoteNameKn(item.customNameKn ?? item.customNameEn ?? '');
    setPromotePackSize('');
    setPromoteNetQty('');
    setPromoteOrigin('India');
    setErrorMessage(null);
    setNotice(null);
  };

  const handleReviewCustomItem = async (
    item: AdminCustomItemView,
    decision: 'APPROVE_STORE_ONLY' | 'REJECT',
  ) => {
    const reason = rejectReasons[item.id]?.trim();
    if (decision === 'REJECT' && reason && reason.length < 2) {
      setErrorMessage(tr('admin.catalog.rejectReasonTooShort'));
      return;
    }

    setBusyCustomId(item.id);
    setErrorMessage(null);
    setNotice(null);
    try {
      await runAdminRequest((token) =>
        adminApiClient.reviewCustomItem(
          item.id,
          {
            decision,
            ...(decision === 'REJECT' && reason && reason.length >= 2 ? { reason } : {}),
          },
          { accessToken: token },
        ),
      );
      setCustomItems((prev) => prev.filter((row) => row.id !== item.id));
      setNotice(tr('admin.catalog.customReviewed'));
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setBusyCustomId(null);
    }
  };

  const handleConfirmPromote = async (event: FormEvent) => {
    event.preventDefault();
    if (!promotingItem) {
      return;
    }
    setBusyCustomId(promotingItem.id);
    setErrorMessage(null);
    setNotice(null);
    try {
      await runAdminRequest((token) =>
        adminApiClient.reviewCustomItem(
          promotingItem.id,
          {
            decision: 'PROMOTE_TO_MASTER',
            brand: promoteBrand.trim(),
            nameEn: promoteNameEn.trim(),
            nameKn: promoteNameKn.trim(),
            packSizeLabel: promotePackSize.trim(),
            netQuantityLabel: promoteNetQty.trim(),
            countryOfOrigin: promoteOrigin.trim(),
          },
          { accessToken: token },
        ),
      );
      setCustomItems((prev) => prev.filter((row) => row.id !== promotingItem.id));
      setPromotingItem(null);
      setNotice(tr('admin.catalog.customReviewed'));
    } catch (error) {
      setErrorMessage(isApiError(error) ? error.message : tr('error.generic'));
    } finally {
      setBusyCustomId(null);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-slate-900">{tr('admin.catalog.title')}</h2>
        <div role="group" className="inline-flex gap-1.5 rounded-xl border border-slate-200 bg-white p-1">
          {(['PRODUCTS', 'IMPORT', 'CUSTOM_QUEUE'] as const).map((tab) => {
            const labelKey: MessageKey =
              tab === 'PRODUCTS'
                ? 'admin.catalog.tabProducts'
                : tab === 'IMPORT'
                  ? 'admin.catalog.tabImport'
                  : 'admin.catalog.tabCustomQueue';
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={activeTab === tab}
                onClick={() => {
                  setActiveTab(tab);
                  setNotice(null);
                  setErrorMessage(null);
                }}
                className={
                  activeTab === tab
                    ? 'min-h-[40px] rounded-lg bg-emerald-700 px-3.5 text-xs font-bold text-white'
                    : 'min-h-[40px] rounded-lg px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100'
                }
              >
                {tr(labelKey)}
              </button>
            );
          })}
        </div>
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

      {activeTab === 'PRODUCTS' ? (
        <div className="space-y-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setAppliedSearch(searchInput.trim());
            }}
            className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={tr('admin.catalog.searchPlaceholder')}
              aria-label={tr('admin.catalog.searchPlaceholder')}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-sm"
            />
            <select
              aria-label={tr('admin.catalog.status')}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as MasterProductStatus | '')}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">{tr('admin.common.all')}</option>
              <option value="ACTIVE">{tr('admin.catalog.productStatus.ACTIVE')}</option>
              <option value="BLOCKED">{tr('admin.catalog.productStatus.BLOCKED')}</option>
              <option value="MERGED">{tr('admin.catalog.productStatus.MERGED')}</option>
            </select>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800"
            >
              {tr('admin.common.search')}
            </button>
          </form>

          {editingProduct ? (
            <form
              onSubmit={(event) => void handleSaveProduct(event)}
              className="space-y-3 rounded-2xl border-2 border-emerald-600 bg-white p-5 shadow-md"
            >
              <h3 className="text-base font-bold text-slate-900">{tr('admin.catalog.editTitle')}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.brand')}
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.mrpRupees')}
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={editMrpRupees}
                    onChange={(e) => setEditMrpRupees(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.nameEn')}
                  <input
                    type="text"
                    value={editNameEn}
                    onChange={(e) => setEditNameEn(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.nameKn')}
                  <input
                    type="text"
                    value={editNameKn}
                    onChange={(e) => setEditNameKn(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.packSize')}
                  <input
                    type="text"
                    value={editPackSize}
                    onChange={(e) => setEditPackSize(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.netQuantity')}
                  <input
                    type="text"
                    value={editNetQuantity}
                    onChange={(e) => setEditNetQuantity(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.countryOfOrigin')}
                  <input
                    type="text"
                    value={editOrigin}
                    onChange={(e) => setEditOrigin(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.status')}
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as MasterProductStatus)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="ACTIVE">{tr('admin.catalog.productStatus.ACTIVE')}</option>
                    <option value="BLOCKED">{tr('admin.catalog.productStatus.BLOCKED')}</option>
                    <option value="MERGED">{tr('admin.catalog.productStatus.MERGED')}</option>
                  </select>
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-700">
                {tr('admin.catalog.imageUrl')}
                <input
                  type="url"
                  value={editImageUrl}
                  onChange={(e) => setEditImageUrl(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                {tr('admin.catalog.synonyms')}
                <input
                  type="text"
                  value={editSynonyms}
                  onChange={(e) => setEditSynonyms(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                />
              </label>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {isSavingProduct ? tr('admin.common.saving') : tr('admin.common.save')}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700"
                >
                  {tr('admin.common.cancel')}
                </button>
              </div>
            </form>
          ) : null}

          {isLoadingProducts && products.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              {tr('app.loading')}
            </p>
          ) : products.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              {tr('admin.common.noData')}
            </p>
          ) : (
            <>
              <ul className="space-y-2.5">
                {products.map((product) => (
                  <li
                    key={product.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {product.brand} — {product.nameEn} ({product.nameKn})
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {product.netQuantityLabel} · {formatInrFromPaise(product.mrpPaise)} ·{' '}
                        {product.countryOfOrigin} · {tr(getProductStatusKey(product.status))}
                      </p>
                      {product.synonyms.length > 0 ? (
                        <p className="mt-0.5 text-xs text-slate-500">{product.synonyms.join(', ')}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => startEditProduct(product)}
                      className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      {tr('admin.catalog.edit')}
                    </button>
                  </li>
                ))}
              </ul>

              {productsHasMore && productsNextCursor ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={isLoadingProducts}
                    onClick={() => void loadProducts(productsNextCursor)}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    {tr('admin.common.loadMore')}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : activeTab === 'IMPORT' ? (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">{tr('admin.catalog.importTitle')}</h3>
          <p className="text-xs text-slate-600">{tr('admin.catalog.importHint')}</p>

          <form onSubmit={(event) => void handleImportCsv(event)} className="space-y-3">
            <label className="block text-xs font-semibold text-slate-800">
              {tr('admin.catalog.importFileLabel')}
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="mt-1 block w-full text-xs text-slate-700 file:mr-3 file:min-h-[40px] file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:font-semibold file:text-emerald-900"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-800">
              {tr('admin.catalog.importPasteLabel')}
              <textarea
                rows={8}
                value={csvText}
                onChange={(event) => setCsvText(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs text-slate-900"
              />
            </label>

            <button
              type="submit"
              disabled={isImporting || csvText.trim().length === 0}
              className="min-h-[48px] rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {isImporting ? tr('admin.catalog.importing') : tr('admin.catalog.importSubmit')}
            </button>
          </form>

          {importSummary ? (
            <p
              role="status"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
            >
              {tr('admin.catalog.importSuccess', {
                created: importSummary.createdCount,
                updated: importSummary.updatedCount,
                total: importSummary.totalRows,
              })}
            </p>
          ) : null}

          {importErrors.length > 0 ? (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-4">
              <h4 className="text-sm font-bold text-rose-950">
                {tr('admin.catalog.importErrorsTitle', { count: importErrors.length })}
              </h4>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs text-rose-950">
                  <thead>
                    <tr className="border-b border-rose-200">
                      <th className="py-1.5 pr-3">{tr('admin.catalog.importColRow')}</th>
                      <th className="py-1.5 pr-3">{tr('admin.catalog.importColCode')}</th>
                      <th className="py-1.5 pr-3">{tr('admin.catalog.importColField')}</th>
                      <th className="py-1.5">{tr('admin.catalog.importColMessage')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importErrors.map((err, index) => (
                      <tr key={`${err.row}-${err.code}-${index}`} className="border-b border-rose-200/60">
                        <td className="py-1.5 pr-3 font-mono">{err.row}</td>
                        <td className="py-1.5 pr-3 font-mono">{err.code}</td>
                        <td className="py-1.5 pr-3 font-mono">{err.field ?? '—'}</td>
                        <td className="py-1.5">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={reviewFilter === status}
                onClick={() => setReviewFilter(status)}
                className={
                  reviewFilter === status
                    ? 'min-h-[44px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white'
                    : 'min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800'
                }
              >
                {tr(getReviewStatusKey(status))}
              </button>
            ))}
          </div>

          {promotingItem ? (
            <form
              onSubmit={(event) => void handleConfirmPromote(event)}
              className="space-y-3 rounded-2xl border-2 border-emerald-600 bg-white p-5 shadow-md"
            >
              <h3 className="text-base font-bold text-slate-900">
                {tr('admin.catalog.promoteTitle')}
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.brand')}
                  <input
                    type="text"
                    value={promoteBrand}
                    onChange={(e) => setPromoteBrand(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.countryOfOrigin')}
                  <input
                    type="text"
                    value={promoteOrigin}
                    onChange={(e) => setPromoteOrigin(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.nameEn')}
                  <input
                    type="text"
                    value={promoteNameEn}
                    onChange={(e) => setPromoteNameEn(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.nameKn')}
                  <input
                    type="text"
                    value={promoteNameKn}
                    onChange={(e) => setPromoteNameKn(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.packSize')}
                  <input
                    type="text"
                    value={promotePackSize}
                    onChange={(e) => setPromotePackSize(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {tr('admin.catalog.netQuantity')}
                  <input
                    type="text"
                    value={promoteNetQty}
                    onChange={(e) => setPromoteNetQty(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm"
                    required
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busyCustomId === promotingItem.id}
                  className="min-h-[44px] rounded-xl bg-emerald-700 px-5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {tr('admin.catalog.promoteConfirm')}
                </button>
                <button
                  type="button"
                  onClick={() => setPromotingItem(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700"
                >
                  {tr('admin.common.cancel')}
                </button>
              </div>
            </form>
          ) : null}

          {isLoadingCustom && customItems.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              {tr('app.loading')}
            </p>
          ) : customItems.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              {tr('admin.common.noData')}
            </p>
          ) : (
            <>
              <ul className="space-y-3">
                {customItems.map((item) => {
                  const categoryName =
                    locale === 'kn' && item.category.nameKn
                      ? item.category.nameKn
                      : item.category.nameEn;
                  return (
                    <li
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      <p className="text-sm font-bold text-slate-900">
                        {item.customNameEn ?? '—'}
                        {item.customNameKn ? ` (${item.customNameKn})` : ''}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {item.store.name} ({item.store.city}) · {categoryName} ·{' '}
                        {formatInrFromPaise(item.pricePaise)}
                      </p>

                      {item.reviewStatus === 'PENDING_REVIEW' ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busyCustomId === item.id}
                            onClick={() => void handleReviewCustomItem(item, 'APPROVE_STORE_ONLY')}
                            className="min-h-[44px] rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            {tr('admin.catalog.customApproveStore')}
                          </button>
                          <button
                            type="button"
                            disabled={busyCustomId === item.id}
                            onClick={() => openPromoteForm(item)}
                            className="min-h-[44px] rounded-xl border border-emerald-700 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            {tr('admin.catalog.customPromoteMaster')}
                          </button>
                          <input
                            type="text"
                            value={rejectReasons[item.id] ?? ''}
                            onChange={(e) =>
                              setRejectReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                            }
                            placeholder={tr('admin.catalog.customRejectReason')}
                            aria-label={tr('admin.catalog.customRejectReason')}
                            className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busyCustomId === item.id}
                            onClick={() => void handleReviewCustomItem(item, 'REJECT')}
                            className="min-h-[44px] rounded-xl bg-rose-700 px-3.5 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60"
                          >
                            {tr('admin.catalog.customReject')}
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              {customHasMore && customNextCursor ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={isLoadingCustom}
                    onClick={() => void loadCustomItems(customNextCursor)}
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    {tr('admin.common.loadMore')}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      )}
    </section>
  );
}
