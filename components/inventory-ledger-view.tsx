'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Archive,
  Boxes,
  FolderPlus,
  PackagePlus,
  PackageSearch,
  Plus,
  RotateCcw,
  Truck,
  X,
} from 'lucide-react';
import type {
  BatchRecord,
  CategoryRecord,
  ExpiryStatus,
  ProductRecord,
  StoreRecord,
  SupplierRecord,
} from '@/lib/api-types';
import { formatCurrencyExact, formatShortDate } from '@/lib/formatters';
import { batchSchema, productSchema } from '@/lib/validation';
import { cn } from '@/lib/utils';
import { StatusBadge } from './status-badge';

type ProductFormValues = z.infer<typeof productSchema>;
type BatchFormValues = z.infer<typeof batchSchema>;

interface InventoryLedgerViewProps {
  batches: BatchRecord[];
  products: ProductRecord[];
  categories: CategoryRecord[];
  suppliers: SupplierRecord[];
  stores: StoreRecord[];
  searchQuery: string;
  selectedStoreId: string;
  canWrite: boolean;
  canArchive: boolean;
  onInspectBatch: (batch: BatchRecord) => void;
  onCreateProduct: (payload: Record<string, unknown>) => Promise<void>;
  onArchiveProduct: (productId: string) => Promise<void>;
  onCreateBatch: (payload: Record<string, unknown>) => Promise<void>;
  onCreateCategory: (name: string, description: string) => Promise<void>;
  onCreateSupplier: (payload: {
    name: string;
    contact_email: string;
    phone: string;
    lead_time_days: number;
  }) => Promise<void>;
  onResetFilters: () => void;
}

type InventorySubTab = 'batches' | 'products' | 'taxonomy';
type BatchFilterTab = 'all' | ExpiryStatus | 'quarantined' | 'low_stock';

export function InventoryLedgerView({
  batches,
  products,
  categories,
  suppliers,
  stores,
  searchQuery,
  selectedStoreId,
  canWrite,
  canArchive,
  onInspectBatch,
  onCreateProduct,
  onArchiveProduct,
  onCreateBatch,
  onCreateCategory,
  onCreateSupplier,
  onResetFilters,
}: InventoryLedgerViewProps) {
  const [subTab, setSubTab] = useState<InventorySubTab>('batches');
  const [batchFilter, setBatchFilter] = useState<BatchFilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showProductModal, setShowProductModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [supName, setSupName] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supLead, setSupLead] = useState('5');
  const [taxError, setTaxError] = useState<string | null>(null);

  const productForm = useForm<z.input<typeof productSchema>, unknown, ProductFormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      sku: '',
      barcode: '',
      name: '',
      description: '',
      category_id: '',
      supplier_id: '',
      unit_cost: 0,
      selling_price: 0,
      min_stock_level: 10,
    },
  });

  const batchForm = useForm<z.input<typeof batchSchema>, unknown, BatchFormValues>({
    resolver: zodResolver(batchSchema),
    defaultValues: {
      product_id: products[0]?.id ?? '',
      store_id: (selectedStoreId !== 'all' ? selectedStoreId : stores[0]?.id) ?? '',
      supplier_id: '',
      batch_number: '',
      aisle_bin: 'GEN-A1',
      expiry_date: '',
      purchase_price: 0,
      selling_price: 0,
      initial_qty: 0,
    },
  });

  const q = searchQuery.trim().toLowerCase();

  const filteredBatches = batches.filter((b) => {
    if (selectedStoreId !== 'all' && b.store_id !== selectedStoreId) return false;
    if (categoryFilter !== 'all' && (b.category_name || '') !== categoryFilter) return false;
    if (batchFilter === 'quarantined') {
      if (!b.quarantined) return false;
    } else if (batchFilter === 'low_stock') {
      if (b.current_qty > 25) return false;
    } else if (batchFilter !== 'all') {
      if (b.expiry_status !== batchFilter) return false;
    }
    if (q) {
      const hay = `${b.product_sku} ${b.product_name} ${b.batch_number} ${b.aisle_bin} ${b.store_code}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredProducts = products.filter((p) => {
    if (categoryFilter !== 'all' && (p.category_name || '') !== categoryFilter) return false;
    if (q) {
      const hay = `${p.sku} ${p.barcode} ${p.name} ${p.category_name || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleProductSubmit = async (values: ProductFormValues) => {
    setModalError(null);
    try {
      await onCreateProduct({
        ...values,
        category_id: values.category_id || null,
        supplier_id: values.supplier_id || null,
      });
      productForm.reset();
      setShowProductModal(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to create product.');
    }
  };

  const handleBatchSubmit = async (values: BatchFormValues) => {
    setModalError(null);
    try {
      await onCreateBatch({
        ...values,
        supplier_id: values.supplier_id || null,
      });
      batchForm.reset();
      setShowBatchModal(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to receive batch.');
    }
  };

  const renderBatchBadge = (b: BatchRecord) => {
    if (b.quarantined) return <StatusBadge tone="info" icon="lock" label="Quarantined" />;
    if (b.expiry_status === 'expired') return <StatusBadge tone="critical" icon="critical" label="Expired" />;
    if (b.expiry_status === 'critical') return <StatusBadge tone="danger" icon="danger" label="Critical" />;
    if (b.expiry_status === 'warning') return <StatusBadge tone="warning" icon="warning" label="Warning" />;
    if (b.expiry_status === 'upcoming') return <StatusBadge tone="info" icon="clock" label="Upcoming" />;
    return <StatusBadge tone="safe" icon="check" label="Safe" />;
  };

  return (
    <div className="space-y-4">
      {/* Top Sub-Tab & Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E8F0] rounded-lg p-3.5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
        <div className="flex flex-wrap items-center gap-1 rounded-[6px] bg-[#F8FAFC] p-1 border border-[#E2E8F0]">
          {(
            [
              { id: 'batches', label: `Inventory Batches (${batches.length})` },
              { id: 'products', label: `Product Catalog (${products.length})` },
              { id: 'taxonomy', label: 'Categories & Suppliers' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cn(
                'rounded-[4px] px-3 py-1.5 text-[12px] font-semibold transition-colors whitespace-nowrap',
                subTab === tab.id
                  ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0B1C30]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subTab !== 'taxonomy' && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[12px] font-medium text-[#0B1C30] focus:border-[#2563EB] focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>
          )}

          {canWrite && (
            <>
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setShowProductModal(true);
                }}
                className="inline-flex h-[36px] items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[12px] font-semibold text-[#0B1C30] hover:bg-[#F8FAFC]"
              >
                <PackagePlus className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                <span>Add Product</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  batchForm.setValue('product_id', products[0]?.id ?? '');
                  batchForm.setValue(
                    'store_id',
                    (selectedStoreId !== 'all' ? selectedStoreId : stores[0]?.id) ?? ''
                  );
                  if (products[0]) {
                    batchForm.setValue('purchase_price', Number(products[0].unit_cost));
                    batchForm.setValue('selling_price', Number(products[0].selling_price));
                  }
                  setShowBatchModal(true);
                }}
                disabled={products.length === 0 || stores.length === 0}
                className="inline-flex h-[36px] items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Receive Batch</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-Tab 1: Batches Ledger */}
      {subTab === 'batches' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white p-1">
              {(
                [
                  { id: 'all', label: 'All Batches' },
                  { id: 'expired', label: 'Expired' },
                  { id: 'critical', label: 'Critical ≤30d' },
                  { id: 'warning', label: 'Warning 31–60d' },
                  { id: 'upcoming', label: 'Upcoming 61–90d' },
                  { id: 'safe', label: 'Safe >90d' },
                  { id: 'quarantined', label: 'Quarantined' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBatchFilter(tab.id)}
                  className={cn(
                    'rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap',
                    batchFilter === tab.id
                      ? 'bg-[#101828] text-white'
                      : 'text-[#64748B] hover:text-[#0B1C30]'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-[12px] font-medium text-[#64748B] tabular-nums">
              Showing {filteredBatches.length} of {batches.length} batches
            </span>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            {filteredBatches.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                <PackageSearch className="h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
                <h2 className="mt-3 text-[15px] font-semibold text-[#0B1C30]">
                  No matching inventory batches
                </h2>
                <p className="mt-1 max-w-md text-[13px] text-[#64748B]">
                  Adjust your filters or receive a new batch into a store.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setBatchFilter('all');
                    setCategoryFilter('all');
                    onResetFilters();
                  }}
                  className="mt-4 inline-flex h-[36px] items-center gap-1.5 rounded-[6px] border border-[#E2E8F0] bg-white px-3.5 text-[13px] font-medium text-[#0B1C30] hover:bg-[#F8FAFC]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset Filters</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      <th className="px-3.5 py-2.5">SKU &amp; Product</th>
                      <th className="px-3 py-2.5">Batch / Bin</th>
                      <th className="px-3 py-2.5">Facility</th>
                      <th className="px-3 py-2.5 text-right">Initial</th>
                      <th className="px-3 py-2.5 text-right">On-Hand</th>
                      <th className="px-3 py-2.5">Expiry Window</th>
                      <th className="px-3 py-2.5 text-right">Cost Value</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3.5 py-2.5 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBatches.map((batch) => {
                      const costVal = batch.current_qty * Number(batch.purchase_price);
                      return (
                        <tr
                          key={batch.id}
                          className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] transition-colors"
                        >
                          <td className="px-3.5 py-3">
                            <div className="text-[13px] font-semibold text-[#0B1C30] truncate max-w-[220px]">
                              {batch.product_name}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#64748B]">
                              <span className="font-mono font-medium text-[#434655]">
                                {batch.product_sku}
                              </span>
                              {batch.category_name && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{batch.category_name}</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="font-mono text-[12px] font-medium text-[#0B1C30]">
                              {batch.batch_number}
                            </div>
                            <div className="font-mono text-[11px] text-[#64748B]">
                              {batch.aisle_bin}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-[12px] text-[#434655] whitespace-nowrap">
                            {batch.store_code}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] text-[#64748B] tabular-nums">
                            {batch.initial_qty}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] font-semibold text-[#0B1C30] tabular-nums">
                            {batch.current_qty}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <div className="font-mono text-[12px] text-[#0B1C30]">
                              {formatShortDate(batch.expiry_date)}
                            </div>
                            <div
                              className={cn(
                                'text-[11px] font-medium tabular-nums',
                                batch.days_remaining <= 0
                                  ? 'text-[#991B1B]'
                                  : batch.days_remaining <= 30
                                  ? 'text-[#DC2626]'
                                  : batch.days_remaining <= 60
                                  ? 'text-[#D97706]'
                                  : 'text-[#64748B]'
                              )}
                            >
                              {batch.days_remaining <= 0
                                ? `${Math.abs(batch.days_remaining)}d overdue`
                                : `${batch.days_remaining}d left`}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] font-medium text-[#0B1C30] tabular-nums whitespace-nowrap">
                            {formatCurrencyExact(costVal)}
                            {batch.markdown_pct > 0 && (
                              <div className="text-[11px] text-[#2563EB]">
                                -{batch.markdown_pct}% MD
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">{renderBatchBadge(batch)}</td>
                          <td className="px-3.5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onInspectBatch(batch)}
                              className="inline-flex h-8 items-center rounded-[6px] border border-[#E2E8F0] bg-white px-3 text-[12px] font-medium text-[#0B1C30] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] whitespace-nowrap"
                            >
                              Details
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Sub-Tab 2: Product Catalog */}
      {subTab === 'products' && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
          {filteredProducts.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Boxes className="mx-auto h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
              <p className="mt-2 text-[14px] font-semibold text-[#0B1C30]">
                No products match your filter
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                    <th className="px-4 py-2.5">SKU &amp; Product Name</th>
                    <th className="px-3 py-2.5">Category / Supplier</th>
                    <th className="px-3 py-2.5 text-right">Unit Cost</th>
                    <th className="px-3 py-2.5 text-right">Sell Price</th>
                    <th className="px-3 py-2.5 text-right">Min Stock</th>
                    <th className="px-3 py-2.5 text-right">Org On-Hand</th>
                    <th className="px-3 py-2.5">Stock Health</th>
                    {canArchive && <th className="px-4 py-2.5 text-right">Archive</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const isLow = p.total_on_hand <= p.min_stock_level;
                    return (
                      <tr
                        key={p.id}
                        className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]"
                      >
                        <td className="px-4 py-3">
                          <div className="text-[13px] font-semibold text-[#0B1C30]">{p.name}</div>
                          <div className="font-mono text-[11px] text-[#64748B]">
                            {p.sku} {p.barcode ? `· ${p.barcode}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[12px] text-[#434655]">
                          <div>{p.category_name || 'Uncategorized'}</div>
                          <div className="text-[11px] text-[#64748B]">
                            {p.supplier_name || 'No default supplier'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums">
                          {formatCurrencyExact(Number(p.unit_cost))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-[13px] tabular-nums">
                          {formatCurrencyExact(Number(p.selling_price))}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-[13px] text-[#64748B] tabular-nums">
                          {p.min_stock_level}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-[13px] font-semibold text-[#0B1C30] tabular-nums">
                          {p.total_on_hand}
                        </td>
                        <td className="px-3 py-3">
                          {isLow ? (
                            <StatusBadge tone="danger" icon="danger" label="Low Stock" />
                          ) : (
                            <StatusBadge tone="safe" icon="check" label="Healthy" />
                          )}
                        </td>
                        {canArchive && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => onArchiveProduct(p.id)}
                              className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white px-2.5 text-[12px] font-medium text-[#434655] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Archive</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 3: Categories & Suppliers */}
      {subTab === 'taxonomy' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] space-y-4">
            <div className="flex items-center gap-2">
              <FolderPlus className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-[#0B1C30]">
                Product Categories ({categories.length})
              </h2>
            </div>

            {taxError && (
              <p className="text-[12px] font-medium text-[#DC2626]">{taxError}</p>
            )}

            {canWrite && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setTaxError(null);
                  try {
                    await onCreateCategory(catName, catDesc);
                    setCatName('');
                    setCatDesc('');
                  } catch (err) {
                    setTaxError(err instanceof Error ? err.message : 'Failed to create category.');
                  }
                }}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
              >
                <input
                  type="text"
                  required
                  placeholder="Category name"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="h-[36px] rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
                <input
                  type="text"
                  placeholder="Description"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="h-[36px] rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
                <button
                  type="submit"
                  className="h-[36px] rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Add Category
                </button>
              </form>
            )}

            <div className="divide-y divide-[#F1F5F9] border-t border-[#E2E8F0]">
              {categories.map((c) => (
                <div key={c.id} className="py-2.5">
                  <div className="text-[13px] font-semibold text-[#0B1C30]">{c.name}</div>
                  {c.description && (
                    <div className="text-[12px] text-[#64748B]">{c.description}</div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] space-y-4">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-[#0B1C30]">
                Approved Suppliers ({suppliers.length})
              </h2>
            </div>

            {canWrite && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setTaxError(null);
                  try {
                    await onCreateSupplier({
                      name: supName,
                      contact_email: supEmail,
                      phone: supPhone,
                      lead_time_days: Number(supLead) || 5,
                    });
                    setSupName('');
                    setSupEmail('');
                    setSupPhone('');
                  } catch (err) {
                    setTaxError(err instanceof Error ? err.message : 'Failed to create supplier.');
                  }
                }}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Supplier name"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className="h-[36px] rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
                <input
                  type="email"
                  placeholder="Contact email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className="h-[36px] rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
                <input
                  type="text"
                  placeholder="Phone"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                  className="h-[36px] rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    max={365}
                    placeholder="Lead days"
                    value={supLead}
                    onChange={(e) => setSupLead(e.target.value)}
                    className="h-[36px] w-24 rounded-[6px] border border-[#CBD5E1] px-2.5 font-mono text-[13px]"
                  />
                  <button
                    type="submit"
                    className="flex-1 h-[36px] rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    Add Supplier
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#F1F5F9] border-t border-[#E2E8F0]">
              {suppliers.map((s) => (
                <div key={s.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="text-[13px] font-semibold text-[#0B1C30]">{s.name}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {s.contact_email || 'No email'} {s.phone ? `· ${s.phone}` : ''}
                    </div>
                  </div>
                  <span className="font-mono text-[12px] text-[#434655]">
                    {s.lead_time_days}d lead
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Modal: Create Product */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#101828]/50" onClick={() => setShowProductModal(false)} />
          <div className="relative z-10 w-full max-w-[520px] rounded-lg border border-[#E2E8F0] bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <h3 className="text-[16px] font-semibold text-[#0B1C30]">Create New Product SKU</h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] text-[#64748B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={productForm.handleSubmit(handleProductSubmit)} className="p-6 space-y-3.5">
              {modalError && <p className="text-[12px] font-medium text-[#DC2626]">{modalError}</p>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">SKU *</label>
                  <input
                    {...productForm.register('sku')}
                    placeholder="SKU-9020"
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Barcode</label>
                  <input
                    {...productForm.register('barcode')}
                    placeholder="8901425009020"
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#434655]">Product Name *</label>
                <input
                  {...productForm.register('name')}
                  placeholder="Heparin Sodium 5000U Vial"
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Category</label>
                  <select
                    {...productForm.register('category_id')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                  >
                    <option value="">None</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Supplier</label>
                  <select
                    {...productForm.register('supplier_id')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                  >
                    <option value="">None</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Unit Cost ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    {...productForm.register('unit_cost')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Sell Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    {...productForm.register('selling_price')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Min Stock</label>
                  <input
                    type="number"
                    {...productForm.register('min_stock_level')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="h-[38px] rounded-[6px] border border-[#E2E8F0] px-4 text-[13px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={productForm.formState.isSubmitting}
                  className="h-[38px] rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Create Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Receive New Batch */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#101828]/50" onClick={() => setShowBatchModal(false)} />
          <div className="relative z-10 w-full max-w-[540px] rounded-lg border border-[#E2E8F0] bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <h3 className="text-[16px] font-semibold text-[#0B1C30]">Receive Inventory Batch</h3>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] text-[#64748B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={batchForm.handleSubmit(handleBatchSubmit)} className="p-6 space-y-3.5">
              {modalError && <p className="text-[12px] font-medium text-[#DC2626]">{modalError}</p>}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Product SKU *</label>
                  <select
                    {...batchForm.register('product_id')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} · {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Facility *</label>
                  <select
                    {...batchForm.register('store_id')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                  >
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Batch Number *</label>
                  <input
                    {...batchForm.register('batch_number')}
                    placeholder="B-2026-501"
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Aisle / Bin</label>
                  <input
                    {...batchForm.register('aisle_bin')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Expiry Date *</label>
                  <input
                    type="date"
                    {...batchForm.register('expiry_date')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-2.5 font-mono text-[13px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Initial Qty *</label>
                  <input
                    type="number"
                    {...batchForm.register('initial_qty')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Purchase Cost ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    {...batchForm.register('purchase_price')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Sell Price ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    {...batchForm.register('selling_price')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setShowBatchModal(false)}
                  className="h-[38px] rounded-[6px] border border-[#E2E8F0] px-4 text-[13px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={batchForm.formState.isSubmitting}
                  className="h-[38px] rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Receive Batch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
