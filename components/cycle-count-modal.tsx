'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ClipboardCheck, X } from 'lucide-react';
import type { StockCountRecord, StoreRecord } from '@/lib/api-types';

interface CycleCountModalProps {
  stores: StoreRecord[];
  onClose: () => void;
  onStartSession: (storeId: string, notes: string) => Promise<StockCountRecord>;
  onSubmitSession: (
    countId: string,
    items: Array<{ batch_id: string; physical_qty: number }>
  ) => Promise<StockCountRecord>;
}

export function CycleCountModal({
  stores,
  onClose,
  onStartSession,
  onSubmitSession,
}: CycleCountModalProps) {
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [activeSession, setActiveSession] = useState<StockCountRecord | null>(null);
  const [countsByBatch, setCountsByBatch] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const session = await onStartSession(storeId, notes);
      setActiveSession(session);
      const initial: Record<string, string> = {};
      session.items.forEach((item) => {
        initial[item.batch_id] = String(item.expected_qty);
      });
      setCountsByBatch(initial);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start cycle count session.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCounts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const items = activeSession.items.map((item) => ({
        batch_id: item.batch_id,
        physical_qty: Math.max(0, Number.parseInt(countsByBatch[item.batch_id] ?? '0', 10) || 0),
      }));
      await onSubmitSession(activeSession.id, items);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit physical counts.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cycle-count-modal-title"
    >
      <div className="fixed inset-0 bg-[#101828]/50" onClick={onClose} aria-hidden="true" />

      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[600px] rounded-lg border border-[#E2E8F0] bg-white shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#DBEAFE] bg-[#EFF6FF] text-[#2563EB]">
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="cycle-count-modal-title" className="text-[16px] font-semibold text-[#0B1C30]">
                {activeSession ? `Submit Count · ${activeSession.session_code}` : 'Start Cutoff-Snapshot Cycle Count'}
              </h2>
              <p className="text-[12px] text-[#64748B]">
                {activeSession
                  ? 'Enter physical shelf quantities against frozen cutoff snapshot balances'
                  : 'Snapshots expected book quantities at the exact count start timestamp'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cycle count dialog"
            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E2E8F0] text-[#64748B] hover:bg-[#F8FAFC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 flex items-center gap-2 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-[12px] font-medium text-[#991B1B]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!activeSession ? (
          <form onSubmit={handleCreateSession} className="px-6 py-5 space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-[#0B1C30]">
                Select Facility to Audit
              </label>
              <select
                value={storeId}
                onChange={(e) => setStoreId(e.target.value)}
                className="mt-1.5 h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px]"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name} ({s.region})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#0B1C30]">
                Audit Scope / Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Weekly cold-chain zone verification"
                className="mt-1.5 w-full rounded-[6px] border border-[#CBD5E1] px-3 py-2 text-[13px]"
              />
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="h-[38px] rounded-[6px] border border-[#E2E8F0] px-4 text-[13px] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !storeId}
                className="h-[38px] rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {busy ? 'Creating Snapshot...' : 'Freeze Snapshot & Begin Count'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitCounts} className="px-6 py-5 space-y-4">
            <div className="max-h-[320px] overflow-y-auto divide-y divide-[#F1F5F9] rounded-[6px] border border-[#E2E8F0]">
              {activeSession.items.map((item) => {
                const raw = countsByBatch[item.batch_id] ?? String(item.expected_qty);
                const parsed = Number.parseInt(raw, 10);
                const diff = Number.isNaN(parsed) ? 0 : parsed - item.expected_qty;
                return (
                  <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#0B1C30] truncate">
                        {item.product_name}
                      </div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {item.product_sku} · {item.batch_number} · Bin {item.aisle_bin}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right text-[11px] text-[#64748B]">
                        Expected
                        <div className="font-mono text-[13px] font-semibold text-[#0B1C30]">
                          {item.expected_qty}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={raw}
                        onChange={(e) =>
                          setCountsByBatch((prev) => ({
                            ...prev,
                            [item.batch_id]: e.target.value,
                          }))
                        }
                        aria-label={`Physical quantity for ${item.batch_number}`}
                        className="h-[36px] w-24 rounded-[6px] border border-[#CBD5E1] px-2.5 font-mono text-[13px] font-semibold text-[#0B1C30]"
                      />
                      <span
                        className={`w-14 text-right font-mono text-[12px] font-semibold tabular-nums ${
                          diff < 0
                            ? 'text-[#DC2626]'
                            : diff > 0
                            ? 'text-[#2563EB]'
                            : 'text-[#16A34A]'
                        }`}
                      >
                        {diff > 0 ? `+${diff}` : diff}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2.5 border-t border-[#E2E8F0] pt-4">
              <button
                type="button"
                onClick={onClose}
                className="h-[38px] rounded-[6px] border border-[#E2E8F0] px-4 text-[13px] font-medium"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-[38px] rounded-[6px] bg-[#2563EB] px-4 text-[13px] font-semibold text-white hover:bg-[#1D4ED8]"
              >
                {busy ? 'Reconciling...' : 'Submit & Finalize Count'}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
}
