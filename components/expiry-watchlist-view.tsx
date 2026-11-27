'use client';

import { useState } from 'react';
import { ArrowLeftRight, Lock, RefreshCw, Tag, Unlock } from 'lucide-react';
import type { BatchRecord, ExpiryStatus } from '@/lib/api-types';
import { formatCurrencyExact, formatShortDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { StatusBadge } from './status-badge';

interface ExpiryWatchlistViewProps {
  batches: BatchRecord[];
  searchQuery: string;
  selectedStoreId: string;
  canMutate: boolean;
  onExpiryAction: (
    batchId: string,
    action: 'quarantine' | 'unquarantine' | 'markdown_30' | 'schedule_transfer'
  ) => Promise<void>;
  onRunExpiryScan: () => Promise<void>;
  onInspectBatch: (batch: BatchRecord) => void;
}

type HorizonFilter = 'actionable' | ExpiryStatus | 'quarantined';

export function ExpiryWatchlistView({
  batches,
  searchQuery,
  selectedStoreId,
  canMutate,
  onExpiryAction,
  onRunExpiryScan,
  onInspectBatch,
}: ExpiryWatchlistViewProps) {
  const [horizonFilter, setHorizonFilter] = useState<HorizonFilter>('actionable');
  const [scanning, setScanning] = useState(false);

  const query = searchQuery.trim().toLowerCase();

  const watchedBatches = batches
    .filter((b) => {
      if (selectedStoreId !== 'all' && b.store_id !== selectedStoreId) return false;
      if (query) {
        const hay = `${b.product_sku} ${b.product_name} ${b.batch_number} ${b.category_name || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (horizonFilter === 'actionable') {
        return ['expired', 'critical', 'warning', 'upcoming'].includes(b.expiry_status);
      }
      if (horizonFilter === 'quarantined') {
        return b.quarantined;
      }
      return b.expiry_status === horizonFilter;
    })
    .sort((a, b) => a.days_remaining - b.days_remaining);

  const tabs: Array<{ id: HorizonFilter; label: string }> = [
    { id: 'actionable', label: 'All At-Risk (≤ 90d)' },
    { id: 'expired', label: 'Expired' },
    { id: 'critical', label: 'Critical (1–30d)' },
    { id: 'warning', label: 'Warning (31–60d)' },
    { id: 'upcoming', label: 'Upcoming (61–90d)' },
    { id: 'quarantined', label: 'Quarantined' },
  ];

  const handleScan = async () => {
    setScanning(true);
    try {
      await onRunExpiryScan();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E2E8F0] rounded-lg p-3.5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
        <div
          role="tablist"
          aria-label="Expiry horizon filter"
          className="flex flex-wrap items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-1"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={horizonFilter === t.id}
              onClick={() => setHorizonFilter(t.id)}
              className={cn(
                'rounded-[4px] px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap',
                horizonFilter === t.id
                  ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B] hover:text-[#0B1C30]'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[12px] font-medium text-[#64748B] tabular-nums">
            {watchedBatches.length} batches in FEFO queue
          </span>
          {canMutate && (
            <button
              type="button"
              disabled={scanning}
              onClick={handleScan}
              className="inline-flex h-[36px] items-center gap-1.5 rounded-[6px] bg-[#101828] px-3.5 text-[12px] font-semibold text-white hover:bg-[#1E293B] disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', scanning && 'animate-spin')} aria-hidden="true" />
              <span>{scanning ? 'Scanning...' : 'Run Expiry Scan'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
        {watchedBatches.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[14px] font-semibold text-[#0B1C30]">
              No batches in this expiry window
            </p>
            <p className="mt-1 text-[13px] text-[#64748B]">
              Switch tabs above or run an expiry scan to refresh batch classifications.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                  <th className="px-4 py-2.5">Batch &amp; Product</th>
                  <th className="px-4 py-2.5">Facility</th>
                  <th className="px-4 py-2.5">Expiry Date</th>
                  <th className="px-4 py-2.5 text-right">Units</th>
                  <th className="px-4 py-2.5 text-right">Exposure</th>
                  <th className="px-4 py-2.5">5-Tier Status</th>
                  <th className="px-4 py-2.5 text-right">Mitigation Actions</th>
                </tr>
              </thead>
              <tbody>
                {watchedBatches.map((batch) => {
                  const exposure = batch.current_qty * Number(batch.purchase_price);

                  return (
                    <tr
                      key={batch.id}
                      className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onInspectBatch(batch)}
                          className="text-left text-[13px] font-semibold text-[#0B1C30] hover:text-[#2563EB] truncate max-w-[230px] block"
                        >
                          {batch.product_name}
                        </button>
                        <div className="mt-0.5 font-mono text-[11px] text-[#64748B] tabular-nums">
                          {batch.product_sku} · {batch.batch_number}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[12px] text-[#434655] whitespace-nowrap">
                        {batch.store_code}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-[12px] font-medium text-[#0B1C30] tabular-nums">
                          {formatShortDate(batch.expiry_date)}
                        </div>
                        <div className="text-[11px] text-[#64748B] tabular-nums">
                          {batch.days_remaining <= 0
                            ? `${Math.abs(batch.days_remaining)} days past expiry`
                            : `${batch.days_remaining} days left`}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-[#0B1C30] tabular-nums">
                        {batch.current_qty}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[13px] font-medium text-[#0B1C30] tabular-nums whitespace-nowrap">
                        {formatCurrencyExact(exposure)}
                      </td>
                      <td className="px-4 py-3">
                        {batch.quarantined ? (
                          <StatusBadge tone="info" icon="lock" label="Quarantined" />
                        ) : batch.expiry_status === 'expired' ? (
                          <StatusBadge tone="critical" icon="critical" label="Expired" />
                        ) : batch.expiry_status === 'critical' ? (
                          <StatusBadge tone="danger" icon="danger" label="Critical 1–30d" />
                        ) : batch.expiry_status === 'warning' ? (
                          <StatusBadge tone="warning" icon="warning" label="Warning 31–60d" />
                        ) : (
                          <StatusBadge tone="info" icon="clock" label="Upcoming 61–90d" />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {canMutate && !batch.quarantined && (
                            <button
                              type="button"
                              onClick={() => onExpiryAction(batch.id, 'quarantine')}
                              className="inline-flex h-8 items-center gap-1 rounded-[6px] bg-[#DC2626] px-2.5 text-[12px] font-medium text-white hover:bg-[#B91C1C] whitespace-nowrap"
                            >
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Quarantine</span>
                            </button>
                          )}
                          {canMutate && batch.quarantined && (
                            <button
                              type="button"
                              onClick={() => onExpiryAction(batch.id, 'unquarantine')}
                              className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white px-2.5 text-[12px] font-medium text-[#0B1C30] hover:bg-[#F8FAFC] whitespace-nowrap"
                            >
                              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Release</span>
                            </button>
                          )}
                          {canMutate &&
                            !batch.quarantined &&
                            batch.days_remaining > 0 &&
                            batch.markdown_pct === 0 && (
                              <button
                                type="button"
                                onClick={() => onExpiryAction(batch.id, 'markdown_30')}
                                className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white px-2.5 text-[12px] font-medium text-[#0B1C30] hover:bg-[#F8FAFC] whitespace-nowrap"
                              >
                                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>30% Markdown</span>
                              </button>
                            )}
                          {canMutate &&
                            !batch.quarantined &&
                            batch.days_remaining > 0 &&
                            !batch.transfer_scheduled && (
                              <button
                                type="button"
                                onClick={() => onExpiryAction(batch.id, 'schedule_transfer')}
                                className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white px-2.5 text-[12px] font-medium text-[#0B1C30] hover:bg-[#F8FAFC] whitespace-nowrap"
                              >
                                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Transfer</span>
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
