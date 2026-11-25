'use client';

import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Lock, Send, Unlock, X } from 'lucide-react';
import type { BatchRecord, StockTransactionRecord } from '@/lib/api-types';
import { formatCurrencyExact, formatShortDate, formatShortTimestamp } from '@/lib/formatters';
import { StatusBadge } from './status-badge';

interface BatchDetailDrawerProps {
  batch: BatchRecord;
  recentTransactions: StockTransactionRecord[];
  canMutate: boolean;
  onClose: () => void;
  onAdjustStock: (payload: {
    batch_id: string;
    movement_type: 'manual_adjustment';
    quantity: number;
    adjustment_direction: 'increase' | 'decrease';
    reason_code: string;
    notes: string;
  }) => Promise<void>;
  onRequestApproval: (payload: {
    batch_id: string;
    requested_delta: number;
    reason_code: string;
    notes: string;
  }) => Promise<void>;
  onBatchAction: (
    batchId: string,
    action: 'quarantine' | 'unquarantine' | 'markdown_30' | 'schedule_transfer'
  ) => Promise<void>;
}

export function BatchDetailDrawer({
  batch,
  recentTransactions,
  canMutate,
  onClose,
  onAdjustStock,
  onRequestApproval,
  onBatchAction,
}: BatchDetailDrawerProps) {
  const [qtyInput, setQtyInput] = useState(String(batch.current_qty));
  const [reasonCode, setReasonCode] = useState('cycle_verification');
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [requiresApprovalDelta, setRequiresApprovalDelta] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const batchTx = recentTransactions.filter((t) => t.batch_id === batch.id).slice(0, 8);
  const costVal = batch.current_qty * Number(batch.purchase_price);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number(qtyInput);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
      setErrorMsg('Enter a valid non-negative integer for physical quantity.');
      return;
    }
    const delta = parsed - batch.current_qty;
    if (delta === 0) {
      setErrorMsg('Updated quantity matches current on-hand count.');
      return;
    }

    setErrorMsg('');
    setRequiresApprovalDelta(null);
    setBusy(true);
    try {
      await onAdjustStock({
        batch_id: batch.id,
        movement_type: 'manual_adjustment',
        quantity: Math.abs(delta),
        adjustment_direction: delta > 0 ? 'increase' : 'decrease',
        reason_code: reasonCode,
        notes: note,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Stock adjustment failed.';
      setErrorMsg(msg);
      if (msg.toLowerCase().includes('approval')) {
        setRequiresApprovalDelta(delta);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEscalateApproval = async () => {
    if (requiresApprovalDelta === null) return;
    setBusy(true);
    try {
      await onRequestApproval({
        batch_id: batch.id,
        requested_delta: requiresApprovalDelta,
        reason_code: reasonCode || 'large_adjustment',
        notes: note || 'Submitted from batch inspection drawer.',
      });
      setRequiresApprovalDelta(null);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-drawer-title"
    >
      <div className="fixed inset-0 bg-[#101828]/50" onClick={onClose} aria-hidden="true" />

      <motion.aside
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex h-full w-full max-w-[500px] flex-col bg-white border-l border-[#E2E8F0] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[12px] font-semibold text-[#2563EB]">
                {batch.product_sku}
              </span>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span className="font-mono text-[12px] text-[#64748B]">
                {batch.batch_number}
              </span>
            </div>
            <h2 id="batch-drawer-title" className="mt-1 text-[18px] font-semibold text-[#0B1C30]">
              {batch.product_name}
            </h2>
            <p className="mt-1 text-[12px] text-[#64748B]">
              {batch.store_code} ({batch.store_name}) · Bin {batch.aisle_bin}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close batch details"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[#E2E8F0] bg-white text-[#64748B] hover:bg-[#F8FAFC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 tabular-nums">
            <div>
              <div className="text-[11px] font-medium text-[#64748B]">Initial Received</div>
              <div className="mt-0.5 font-mono text-[18px] font-semibold text-[#0B1C30]">
                {batch.initial_qty} units
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#64748B]">Current On-Hand</div>
              <div className="mt-0.5 font-mono text-[18px] font-bold text-[#2563EB]">
                {batch.current_qty} units
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#64748B]">Shelf-Life Expiry</div>
              <div className="mt-0.5 font-mono text-[13px] font-semibold text-[#0B1C30]">
                {formatShortDate(batch.expiry_date)} ({batch.days_remaining}d)
              </div>
            </div>
            <div>
              <div className="text-[11px] font-medium text-[#64748B]">Cost Valuation</div>
              <div className="mt-0.5 font-mono text-[13px] font-semibold text-[#0B1C30]">
                {formatCurrencyExact(costVal)}
              </div>
            </div>
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
              {batch.quarantined ? (
                <StatusBadge tone="info" icon="lock" label="Quarantined" />
              ) : batch.expiry_status === 'expired' ? (
                <StatusBadge tone="critical" icon="critical" label="Expired" />
              ) : batch.expiry_status === 'critical' ? (
                <StatusBadge tone="danger" icon="danger" label="Critical" />
              ) : (
                <StatusBadge tone="safe" icon="check" label={batch.expiry_status} />
              )}

              {canMutate && (
                <button
                  type="button"
                  onClick={() =>
                    onBatchAction(batch.id, batch.quarantined ? 'unquarantine' : 'quarantine')
                  }
                  className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[#CBD5E1] bg-white px-2.5 text-[11px] font-semibold text-[#0B1C30] hover:bg-[#F1F5F9]"
                >
                  {batch.quarantined ? (
                    <>
                      <Unlock className="h-3 w-3" />
                      <span>Release Quarantine</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3 text-[#DC2626]" />
                      <span>Quarantine Batch</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {canMutate && (
            <form
              onSubmit={handleSubmit}
              className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-3.5"
            >
              <h3 className="text-[14px] font-semibold text-[#0B1C30]">
                Authorized Stock Adjustment
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="batch-new-qty" className="block text-[12px] font-medium text-[#434655]">
                    New Physical Qty
                  </label>
                  <input
                    id="batch-new-qty"
                    type="number"
                    min={0}
                    step={1}
                    value={qtyInput}
                    onChange={(e) => {
                      setQtyInput(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 font-mono text-[13px]"
                  />
                </div>
                <div>
                  <label htmlFor="batch-reason-code" className="block text-[12px] font-medium text-[#434655]">
                    Reason Code
                  </label>
                  <select
                    id="batch-reason-code"
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value)}
                    className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-2.5 text-[13px]"
                  >
                    <option value="cycle_verification">cycle_verification</option>
                    <option value="damage_write_off">damage_write_off</option>
                    <option value="receiving_recount">receiving_recount</option>
                    <option value="">(Omit reason code)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="batch-adjust-note" className="block text-[12px] font-medium text-[#434655]">
                  Audit Note
                </label>
                <input
                  id="batch-adjust-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Document recount finding or damage reason..."
                  className="mt-1 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px]"
                />
              </div>

              {errorMsg && (
                <div className="rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] p-2.5 text-[12px] text-[#991B1B] space-y-2">
                  <div className="flex items-start gap-1.5 font-medium">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                  {requiresApprovalDelta !== null && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleEscalateApproval}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[4px] bg-[#991B1B] px-3 text-[11px] font-semibold text-white hover:bg-[#7F1D1D]"
                    >
                      <Send className="h-3 w-3" />
                      <span>Submit Approval Request ({requiresApprovalDelta} units)</span>
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex h-[38px] w-full items-center justify-center rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                {busy ? 'Committing...' : 'Commit Stock Adjustment'}
              </button>
            </form>
          )}

          <div>
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Recent Batch Transactions
            </h3>
            <div className="mt-2.5 divide-y divide-[#F1F5F9] rounded-lg border border-[#E2E8F0]">
              {batchTx.length === 0 ? (
                <div className="px-3.5 py-4 text-[12px] text-[#64748B]">
                  No movements recorded yet for this batch.
                </div>
              ) : (
                batchTx.map((mov) => (
                  <div key={mov.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12px]">
                    <div>
                      <div className="font-semibold text-[#0B1C30]">
                        {mov.movement_type.replace('_', ' ')} ·{' '}
                        <span className="font-mono text-[#64748B]">{mov.reference_no}</span>
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {mov.performed_by_email || 'system'} · {formatShortTimestamp(mov.created_at)}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        mov.quantity_delta < 0
                          ? 'text-[#DC2626]'
                          : mov.quantity_delta > 0
                          ? 'text-[#16A34A]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {mov.quantity_delta > 0 ? `+${mov.quantity_delta}` : mov.quantity_delta}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </motion.aside>
    </div>
  );
}
