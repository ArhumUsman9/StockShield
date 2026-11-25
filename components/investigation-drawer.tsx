'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileWarning,
  X,
} from 'lucide-react';
import type { AlertRecord, AlertStatus } from '@/lib/api-types';
import { formatCurrencyExact, formatShortTimestamp } from '@/lib/formatters';
import { StatusBadge } from './status-badge';

interface InvestigationDrawerProps {
  alert: AlertRecord;
  canCloseAlert: boolean;
  onClose: () => void;
  onUpdateAlert: (
    alertId: string,
    payload: { status?: AlertStatus; is_read?: boolean; note?: string }
  ) => Promise<void>;
}

export function InvestigationDrawer({
  alert,
  canCloseAlert,
  onClose,
  onUpdateAlert,
}: InvestigationDrawerProps) {
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const isClosed = alert.status === 'resolved' || alert.status === 'false_positive';

  const sevTone =
    alert.severity === 'critical'
      ? 'critical'
      : alert.severity === 'high'
      ? 'danger'
      : alert.severity === 'medium'
      ? 'warning'
      : 'info';

  const handleAction = async (nextStatus: AlertStatus) => {
    setErrorMsg('');
    setBusy(true);
    try {
      await onUpdateAlert(alert.id, {
        status: nextStatus,
        is_read: true,
        note: note.trim(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update alert.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="investigation-drawer-title"
    >
      <div className="fixed inset-0 bg-[#101828]/50" onClick={onClose} aria-hidden="true" />

      <motion.aside
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex h-full w-full max-w-[560px] flex-col bg-white border-l border-[#E2E8F0] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase text-[#2563EB]">
                {alert.alert_type.replace('_', ' ')}
              </span>
              <StatusBadge
                tone={alert.status === 'resolved' ? 'safe' : alert.status === 'in_review' ? 'info' : 'warning'}
                icon={alert.status === 'resolved' ? 'check' : 'clock'}
                label={alert.status.replace('_', ' ')}
              />
            </div>
            <h2 id="investigation-drawer-title" className="mt-1.5 text-[18px] font-semibold leading-6 text-[#0B1C30]">
              {alert.title}
            </h2>
            <p className="mt-1 font-mono text-[12px] text-[#64748B]">
              {alert.store_code || 'ORG'}
              {alert.product_sku ? ` · ${alert.product_sku}` : ''}
              {alert.batch_number ? ` · ${alert.batch_number}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close alert details"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[#E2E8F0] bg-white text-[#64748B] hover:bg-[#F8FAFC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                Explainable Risk Assessment
              </span>
              <StatusBadge
                tone={sevTone}
                icon={alert.severity === 'critical' ? 'critical' : 'danger'}
                label={`${alert.risk_score}% (${alert.severity})`}
              />
            </div>
            <p className="text-[13px] text-[#0B1C30]">{alert.message}</p>
            <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-[12px]">
              <span className="text-[#64748B]">
                Detected: <strong className="font-mono text-[#0B1C30]">{formatShortTimestamp(alert.created_at)}</strong>
              </span>
              <span className="font-mono font-semibold text-[#DC2626] tabular-nums">
                Exposure: {formatCurrencyExact(Number(alert.financial_exposure || 0))}
              </span>
            </div>
          </div>

          {/* Explainable Triggered Rules */}
          <div>
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Triggered Detection Rules
            </h3>
            <div className="mt-2.5 space-y-2">
              {alert.triggered_rules.length === 0 ? (
                <div className="rounded-[6px] border border-[#E2E8F0] p-3 text-[12px] text-[#64748B]">
                  Generated by system threshold rule.
                </div>
              ) : (
                alert.triggered_rules.map((rule, idx) => (
                  <div
                    key={`${rule.rule}-${idx}`}
                    className="rounded-[6px] border border-[#E2E8F0] bg-white p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#0B1C30]">
                        {rule.rule}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-[#DC2626]">
                        +{rule.points} pts
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-[#434655]">{rule.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Alert History Timeline */}
          <div>
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
              Investigation History
            </h3>
            <ol className="mt-2.5 space-y-2.5">
              {alert.history.map((h) => (
                <li key={h.id} className="rounded-[6px] border border-[#E2E8F0] bg-white p-3">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[#0B1C30]">
                      {h.from_status} → {h.to_status}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {formatShortTimestamp(h.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-[12px] text-[#434655]">{h.note}</p>
                  <div className="mt-1 text-[11px] text-[#64748B]">
                    Actor: {h.actor_email || 'system'}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {!isClosed && (
            <div>
              <label htmlFor="alert-review-note" className="block text-[13px] font-semibold text-[#0B1C30]">
                Investigation Note
              </label>
              <textarea
                id="alert-review-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Document count findings, vendor credit memo, or clearance disposition..."
                className="mt-1.5 w-full rounded-[6px] border border-[#CBD5E1] bg-white px-3 py-2 text-[13px]"
              />
              {errorMsg && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-medium text-[#DC2626]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4">
          {isClosed ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[#166534]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Alert closed as {alert.status.replace('_', ' ')}.</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-[38px] rounded-[6px] border border-[#E2E8F0] bg-white px-4 text-[13px] font-medium text-[#0B1C30]"
              >
                Close
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAction('in_review')}
                className="inline-flex h-[38px] items-center gap-1.5 rounded-[6px] border border-[#E2E8F0] bg-white px-3 text-[12px] font-medium text-[#0B1C30] hover:bg-[#F1F5F9]"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Mark In Review</span>
              </button>

              {canCloseAlert && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAction('false_positive')}
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-[6px] border border-[#E2E8F0] bg-white px-3 text-[12px] font-medium text-[#434655] hover:bg-[#F1F5F9]"
                  >
                    <FileWarning className="h-3.5 w-3.5" />
                    <span>False Positive</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleAction('resolved')}
                    className="inline-flex h-[38px] items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Resolve Alert</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </motion.aside>
    </div>
  );
}
