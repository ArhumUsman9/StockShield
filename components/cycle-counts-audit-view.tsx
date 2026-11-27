'use client';

import { useState } from 'react';
import {
  Bell,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Shield,
} from 'lucide-react';
import type {
  AuditLogRecord,
  DiscrepancyRecord,
  NotificationLogRecord,
  ReportCatalogItem,
  StockCountRecord,
} from '@/lib/api-types';
import { formatCurrencyExact, formatShortTimestamp } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { StatusBadge } from './status-badge';

interface CycleCountsAuditViewProps {
  stockCounts: StockCountRecord[];
  discrepancies: DiscrepancyRecord[];
  reportCatalog: ReportCatalogItem[];
  auditLogs: AuditLogRecord[];
  notificationLogs: NotificationLogRecord[];
  canStartCount: boolean;
  canViewAudit: boolean;
  canExportReports: boolean;
  onOpenCycleCountModal: () => void;
  onExportReport: (reportType: string, format: 'csv' | 'pdf') => Promise<void>;
}

export function CycleCountsAuditView({
  stockCounts,
  discrepancies,
  reportCatalog,
  auditLogs,
  notificationLogs,
  canStartCount,
  canViewAudit,
  canExportReports,
  onOpenCycleCountModal,
  onExportReport,
}: CycleCountsAuditViewProps) {
  const [subTab, setSubTab] = useState<'counts' | 'reports' | 'audit'>('counts');
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const handleExport = async (key: string, format: 'csv' | 'pdf') => {
    setExportingKey(`${key}-${format}`);
    try {
      await onExportReport(key, format);
    } finally {
      setExportingKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-[#E2E8F0] rounded-lg px-5 py-4 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-[#DBEAFE] bg-[#EFF6FF] text-[#2563EB]">
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-[#0B1C30]">
              Cycle Counts, Discrepancies, Reports &amp; Immutable Audit
            </h2>
            <p className="text-[12px] text-[#64748B]">
              {stockCounts.length} count {stockCounts.length === 1 ? 'session' : 'sessions'} · {discrepancies.length}{' '}
              {discrepancies.length === 1 ? 'variance' : 'variances'} · {reportCatalog.length} exportable compliance reports
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            <button
              type="button"
              onClick={() => setSubTab('counts')}
              className={cn(
                'rounded-[4px] px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap',
                subTab === 'counts'
                  ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B]'
              )}
            >
              Cycle Counts &amp; Variances
            </button>
            <button
              type="button"
              onClick={() => setSubTab('reports')}
              className={cn(
                'rounded-[4px] px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap',
                subTab === 'reports'
                  ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B]'
              )}
            >
              CSV &amp; PDF Reports
            </button>
            {canViewAudit && (
              <button
                type="button"
                onClick={() => setSubTab('audit')}
                className={cn(
                  'rounded-[4px] px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap',
                  subTab === 'audit'
                    ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                    : 'text-[#64748B]'
                )}
              >
                Audit &amp; SNS Logs
              </button>
            )}
          </div>

          {canStartCount && (
            <button
              type="button"
              onClick={onOpenCycleCountModal}
              className="inline-flex h-[38px] items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-3.5 text-[13px] font-medium text-white hover:bg-[#1D4ED8] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Run Cycle Count</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'counts' && (
        <div className="space-y-6">
          <section className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-5 py-3.5">
              <h3 className="text-[14px] font-semibold text-[#0B1C30]">
                Stock Discrepancy Ledger ({discrepancies.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                    <th className="px-4 py-2.5">Session</th>
                    <th className="px-3 py-2.5">Product &amp; Batch</th>
                    <th className="px-3 py-2.5">Facility</th>
                    <th className="px-3 py-2.5 text-right">Expected → Physical</th>
                    <th className="px-3 py-2.5 text-right">Variance</th>
                    <th className="px-4 py-2.5 text-right">Financial Impact</th>
                  </tr>
                </thead>
                <tbody>
                  {discrepancies.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-[13px] text-[#64748B]">
                        No stock discrepancies logged yet.
                      </td>
                    </tr>
                  ) : (
                    discrepancies.map((d) => (
                      <tr key={d.id} className="h-12 border-b border-[#F1F5F9] last:border-b-0">
                        <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[#0B1C30]">
                          {d.session_code}
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-[13px] font-semibold text-[#0B1C30]">
                            {d.product_name}
                          </div>
                          <div className="font-mono text-[11px] text-[#64748B]">
                            {d.product_sku} · {d.batch_number}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-[12px] text-[#434655]">{d.store_code}</td>
                        <td className="px-3 py-3 text-right font-mono text-[12px] tabular-nums">
                          {d.expected_qty} → <strong>{d.physical_qty}</strong>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <StatusBadge
                            tone={d.discrepancy_type === 'shortage' ? 'danger' : 'info'}
                            icon={d.discrepancy_type === 'shortage' ? 'danger' : 'info'}
                            label={`${d.variance_qty ?? 0} ${d.discrepancy_type}`}
                          />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[13px] font-semibold text-[#DC2626] tabular-nums">
                          {formatCurrencyExact(d.financial_impact)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-5 py-3.5">
              <h3 className="text-[14px] font-semibold text-[#0B1C30]">
                Cycle Count Sessions ({stockCounts.length})
              </h3>
            </div>
            <div className="divide-y divide-[#F1F5F9]">
              {stockCounts.map((sc) => (
                <div key={sc.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[13px] font-semibold text-[#0B1C30]">
                        {sc.session_code}
                      </span>
                      <StatusBadge
                        tone={sc.status === 'completed' ? 'safe' : 'warning'}
                        icon={sc.status === 'completed' ? 'check' : 'clock'}
                        label={sc.status.replace('_', ' ')}
                      />
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#64748B]">
                      {sc.store_code} ({sc.store_name}) · {sc.items.length} batch snapshot(s) · Cutoff{' '}
                      {formatShortTimestamp(sc.cutoff_at)}
                    </div>
                  </div>
                  <div className="text-[12px] text-[#434655]">{sc.notes || 'Standard audit'}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'reports' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {reportCatalog.map((rep) => (
            <div
              key={rep.key}
              className="flex flex-col justify-between rounded-lg border border-[#E2E8F0] bg-white p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]"
            >
              <div>
                <div className="flex items-center gap-2 text-[#2563EB]">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span className="font-mono text-[11px] font-semibold uppercase">
                    {rep.key}
                  </span>
                </div>
                <h3 className="mt-2 text-[15px] font-semibold text-[#0B1C30]">{rep.title}</h3>
                <p className="mt-1 text-[12px] text-[#64748B]">
                  Generated directly from live PostgreSQL/SQLite tables with audit logging and optional S3 archival.
                </p>
              </div>
              <div className="mt-4 flex items-center gap-2 pt-3 border-t border-[#F1F5F9]">
                <button
                  type="button"
                  disabled={!canExportReports || exportingKey === `${rep.key}-csv`}
                  onClick={() => handleExport(rep.key, 'csv')}
                  title={canExportReports ? 'Download CSV report' : 'Read-only in Guest Preview'}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[12px] font-semibold text-[#0B1C30] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#16A34A]" />
                  <span>{exportingKey === `${rep.key}-csv` ? 'Exporting...' : 'Export CSV'}</span>
                </button>
                <button
                  type="button"
                  disabled={!canExportReports || exportingKey === `${rep.key}-pdf`}
                  onClick={() => handleExport(rep.key, 'pdf')}
                  title={canExportReports ? 'Download PDF report' : 'Read-only in Guest Preview'}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[6px] bg-[#101828] px-3 text-[12px] font-semibold text-white hover:bg-[#1E293B] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{exportingKey === `${rep.key}-pdf` ? 'Building...' : 'Export PDF'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'audit' && canViewAudit && (
        <div className="space-y-6">
          <section className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-5 py-3.5">
              <Shield className="h-4 w-4 text-[#2563EB]" />
              <h3 className="text-[14px] font-semibold text-[#0B1C30]">
                Immutable Audit Log ({auditLogs.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-3 py-2.5">Actor</th>
                    <th className="px-3 py-2.5">Action</th>
                    <th className="px-3 py-2.5">Entity</th>
                    <th className="px-4 py-2.5">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="h-11 border-b border-[#F1F5F9] last:border-b-0">
                      <td className="px-4 py-2.5 font-mono text-[12px] text-[#64748B] whitespace-nowrap">
                        {formatShortTimestamp(log.created_at)}
                      </td>
                      <td className="px-3 py-2.5 text-[12px] font-medium text-[#0B1C30]">
                        {log.actor_email}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[12px] text-[#2563EB]">
                        {log.action}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[12px] text-[#434655]">
                        {log.entity_type}:{log.entity_id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[#64748B] max-w-[300px] truncate">
                        {JSON.stringify(log.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-5 py-3.5">
              <Bell className="h-4 w-4 text-[#D97706]" />
              <h3 className="text-[14px] font-semibold text-[#0B1C30]">
                SNS &amp; Notification Dispatch Logs ({notificationLogs.length})
              </h3>
            </div>
            <div className="divide-y divide-[#F1F5F9]">
              {notificationLogs.length === 0 ? (
                <div className="px-5 py-6 text-[12px] text-[#64748B]">
                  No notification dispatches recorded yet.
                </div>
              ) : (
                notificationLogs.map((n) => (
                  <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[12px]">
                    <div>
                      <div className="font-semibold text-[#0B1C30]">{n.subject}</div>
                      <div className="font-mono text-[11px] text-[#64748B]">
                        {n.channel} → {n.recipient} · {n.status}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {formatShortTimestamp(n.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
