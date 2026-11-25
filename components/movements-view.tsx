'use client';

import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, ArrowLeftRight, PlusCircle, Send } from 'lucide-react';
import type { BatchRecord, StockTransactionRecord, StoreRecord } from '@/lib/api-types';
import { formatShortTimestamp } from '@/lib/formatters';
import { movementSchema, transferSchema } from '@/lib/validation';
import { StatusBadge } from './status-badge';

type MovementValues = z.infer<typeof movementSchema>;
type TransferValues = z.infer<typeof transferSchema>;

interface MovementsViewProps {
  batches: BatchRecord[];
  stores: StoreRecord[];
  movements: StockTransactionRecord[];
  canMutate: boolean;
  onRecordMovement: (payload: MovementValues) => Promise<void>;
  onRecordTransfer: (payload: TransferValues) => Promise<void>;
  onRequestApproval: (payload: {
    batch_id: string;
    requested_delta: number;
    reason_code: string;
    notes: string;
  }) => Promise<void>;
}

export function MovementsView({
  batches,
  stores,
  movements,
  canMutate,
  onRecordMovement,
  onRecordTransfer,
  onRequestApproval,
}: MovementsViewProps) {
  const [formTab, setFormTab] = useState<'movement' | 'transfer'>('movement');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [approvalCandidate, setApprovalCandidate] = useState<{
    batch_id: string;
    requested_delta: number;
    reason_code: string;
    notes: string;
  } | null>(null);

  const movementForm = useForm<z.input<typeof movementSchema>, unknown, MovementValues>({
    resolver: zodResolver(movementSchema),
    defaultValues: {
      batch_id: batches[0]?.id ?? '',
      movement_type: 'sales_deduction',
      quantity: 1,
      adjustment_direction: 'decrease',
      reason_code: 'pos_fulfillment',
      notes: '',
      reference_no: '',
    },
  });

  const transferForm = useForm<z.input<typeof transferSchema>, unknown, TransferValues>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      source_batch_id: batches[0]?.id ?? '',
      destination_store_id: stores[1]?.id ?? stores[0]?.id ?? '',
      quantity: 1,
      notes: '',
    },
  });

  const watchedMovementType = useWatch({
    control: movementForm.control,
    name: 'movement_type',
  });

  const handleMovementSubmit = async (values: MovementValues) => {
    setSubmitError(null);
    setApprovalCandidate(null);
    try {
      await onRecordMovement(values);
      movementForm.setValue('notes', '');
      movementForm.setValue('reference_no', '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to commit stock movement.';
      setSubmitError(msg);
      if (msg.toLowerCase().includes('approval')) {
        setApprovalCandidate({
          batch_id: values.batch_id,
          requested_delta:
            values.adjustment_direction === 'increase' ? values.quantity : -values.quantity,
          reason_code: values.reason_code || 'manual_adjustment',
          notes: values.notes || 'Escalated after approval threshold check.',
        });
      }
    }
  };

  const handleTransferSubmit = async (values: TransferValues) => {
    setSubmitError(null);
    try {
      await onRecordTransfer(values);
      transferForm.setValue('notes', '');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Transfer failed.');
    }
  };

  return (
    <div className="space-y-6">
      {canMutate && (
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#DBEAFE] bg-[#EFF6FF] text-[#2563EB]">
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-[#0B1C30]">
                  Record Atomic Stock Mutation or Inter-Store Transfer
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  All changes update batch balances atomically, reject negative stock, and compute real-time anomaly scores
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-1">
              <button
                type="button"
                onClick={() => {
                  setFormTab('movement');
                  setSubmitError(null);
                }}
                className={`rounded-[4px] px-3 py-1 text-[12px] font-semibold ${
                  formTab === 'movement'
                    ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                    : 'text-[#64748B]'
                }`}
              >
                Stock Movement
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormTab('transfer');
                  setSubmitError(null);
                }}
                className={`rounded-[4px] px-3 py-1 text-[12px] font-semibold ${
                  formTab === 'transfer'
                    ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                    : 'text-[#64748B]'
                }`}
              >
                Store Transfer
              </button>
            </div>
          </div>

          {submitError && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-2.5 text-[12px] font-medium text-[#991B1B]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
              {approvalCandidate && (
                <button
                  type="button"
                  onClick={async () => {
                    await onRequestApproval(approvalCandidate);
                    setApprovalCandidate(null);
                    setSubmitError(null);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-[4px] bg-[#991B1B] px-2.5 text-[11px] font-semibold text-white hover:bg-[#7F1D1D]"
                >
                  <Send className="h-3 w-3" />
                  <span>Send for Manager Approval</span>
                </button>
              )}
            </div>
          )}

          {formTab === 'movement' ? (
            <form
              onSubmit={movementForm.handleSubmit(handleMovementSubmit)}
              className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-6"
            >
              <div className="md:col-span-2">
                <label className="block text-[12px] font-medium text-[#434655]">Inventory Batch</label>
                <select
                  {...movementForm.register('batch_id')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.product_sku} · {b.batch_number} ({b.store_code} · {b.current_qty} left)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#434655]">Movement Type</label>
                <select
                  {...movementForm.register('movement_type')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                >
                  <option value="sales_deduction">Sales Deduction</option>
                  <option value="stock_in">Stock In</option>
                  <option value="stock_out">Stock Out</option>
                  <option value="return">Customer Return</option>
                  <option value="damaged">Damaged Write-Off</option>
                  <option value="manual_adjustment">Manual Adjustment</option>
                </select>
              </div>

              {watchedMovementType === 'manual_adjustment' && (
                <div>
                  <label className="block text-[12px] font-medium text-[#434655]">Direction</label>
                  <select
                    {...movementForm.register('adjustment_direction')}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                  >
                    <option value="decrease">Decrease (-)</option>
                    <option value="increase">Increase (+)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[12px] font-medium text-[#434655]">Quantity</label>
                <input
                  type="number"
                  min={1}
                  {...movementForm.register('quantity')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                />
              </div>

              <div className={watchedMovementType === 'manual_adjustment' ? 'md:col-span-1' : 'md:col-span-2'}>
                <label className="block text-[12px] font-medium text-[#434655]">Reason / Notes</label>
                <input
                  type="text"
                  placeholder="Order ref or audit justification"
                  {...movementForm.register('notes')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
              </div>

              <div className="md:col-span-6 flex items-center justify-between gap-3 pt-1">
                <input
                  type="text"
                  placeholder="Reason code (e.g. pos_fulfillment, damage_audit)"
                  {...movementForm.register('reason_code')}
                  className="h-[36px] w-72 rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[12px]"
                />
                <button
                  type="submit"
                  disabled={movementForm.formState.isSubmitting || batches.length === 0}
                  className="inline-flex h-[38px] items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  <span>Commit Movement</span>
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={transferForm.handleSubmit(handleTransferSubmit)}
              className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-4"
            >
              <div>
                <label className="block text-[12px] font-medium text-[#434655]">Source Batch</label>
                <select
                  {...transferForm.register('source_batch_id')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                >
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.store_code} · {b.product_sku} ({b.batch_number}, {b.current_qty} avail)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#434655]">Destination Store</label>
                <select
                  {...transferForm.register('destination_store_id')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#434655]">Transfer Qty</label>
                <input
                  type="number"
                  min={1}
                  {...transferForm.register('quantity')}
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] px-3 font-mono text-[13px]"
                />
              </div>
              <div className="flex items-end gap-2">
                <input
                  type="text"
                  placeholder="Transfer note"
                  {...transferForm.register('notes')}
                  className="h-[38px] flex-1 rounded-[6px] border border-[#CBD5E1] px-3 text-[13px]"
                />
                <button
                  type="submit"
                  disabled={transferForm.formState.isSubmitting || stores.length < 2}
                  className="h-[38px] rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 whitespace-nowrap"
                >
                  Transfer
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Immutable Stock Transactions Ledger */}
      <section className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
        <div className="border-b border-[#E2E8F0] px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-[#0B1C30]">
              Stock Transaction Ledger ({movements.length})
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Chronological stock-in, sales deductions, transfers, and scored manual adjustments
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-3 py-2.5">SKU &amp; Batch</th>
                <th className="px-3 py-2.5">Facility</th>
                <th className="px-3 py-2.5">Type</th>
                <th className="px-3 py-2.5 text-right">Delta</th>
                <th className="px-3 py-2.5 text-right">Before → After</th>
                <th className="px-3 py-2.5">Risk Score</th>
                <th className="px-4 py-2.5">Actor &amp; Notes</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((tx) => {
                const riskTone =
                  tx.risk_score >= 76
                    ? 'critical'
                    : tx.risk_score >= 51
                    ? 'danger'
                    : tx.risk_score >= 26
                    ? 'warning'
                    : 'safe';
                return (
                  <tr key={tx.id} className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono text-[12px] text-[#64748B] whitespace-nowrap">
                      {formatShortTimestamp(tx.created_at)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-[13px] font-semibold text-[#0B1C30] truncate max-w-[190px]">
                        {tx.product_name}
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {tx.product_sku} · {tx.batch_number}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-[12px] text-[#434655]">{tx.store_code}</td>
                    <td className="px-3 py-3 text-[12px] font-medium text-[#0B1C30] whitespace-nowrap">
                      {tx.movement_type.replace('_', ' ')}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono text-[13px] font-semibold tabular-nums ${
                        tx.quantity_delta < 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
                      }`}
                    >
                      {tx.quantity_delta > 0 ? `+${tx.quantity_delta}` : tx.quantity_delta}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[12px] text-[#64748B] tabular-nums whitespace-nowrap">
                      {tx.quantity_before} → <strong className="text-[#0B1C30]">{tx.quantity_after}</strong>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <StatusBadge
                        tone={riskTone}
                        icon={tx.risk_score >= 51 ? 'danger' : 'check'}
                        label={`${tx.risk_score}% ${tx.risk_level}`}
                      />
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#434655] max-w-[240px]">
                      <div className="font-medium text-[#0B1C30] truncate">
                        {tx.performed_by_email || 'system'}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {tx.notes || tx.reason_code || tx.reference_no}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
