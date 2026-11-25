'use client';

import { useState } from 'react';
import { CheckCircle2, ClipboardList, ShieldAlert, XCircle } from 'lucide-react';
import type {
  AlertRecord,
  AlertSeverity,
  AlertStatus,
  ApprovalRecord,
} from '@/lib/api-types';
import { formatCurrencyExact, formatShortTimestamp } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { StatusBadge } from './status-badge';

interface InvestigationsViewProps {
  alerts: AlertRecord[];
  approvals: ApprovalRecord[];
  searchQuery: string;
  selectedStoreId: string;
  canApprove: boolean;
  onInspectAlert: (alert: AlertRecord) => void;
  onReviewApproval: (
    approvalId: string,
    decision: 'approved' | 'rejected',
    rejectionReason?: string
  ) => Promise<void>;
}

const ALERT_STATUS_TABS: Array<{ id: 'all' | AlertStatus; label: string }> = [
  { id: 'all', label: 'All Alerts' },
  { id: 'open', label: 'Open' },
  { id: 'in_review', label: 'In Review' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'false_positive', label: 'False Positive' },
];

export function InvestigationsView({
  alerts,
  approvals,
  searchQuery,
  selectedStoreId,
  canApprove,
  onInspectAlert,
  onReviewApproval,
}: InvestigationsViewProps) {
  const [subTab, setSubTab] = useState<'alerts' | 'approvals'>('alerts');
  const [statusFilter, setStatusFilter] = useState<'all' | AlertStatus>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | AlertSeverity>('all');
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();

  const filteredAlerts = alerts.filter((a) => {
    if (selectedStoreId !== 'all' && a.store_id !== selectedStoreId) return false;
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
    if (q) {
      const hay = `${a.title} ${a.message} ${a.product_sku || ''} ${a.batch_number || ''} ${a.store_code || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const filteredApprovals = approvals.filter((apr) => {
    if (selectedStoreId !== 'all' && apr.store_id !== selectedStoreId) return false;
    if (q) {
      const hay = `${apr.product_sku} ${apr.product_name} ${apr.batch_number} ${apr.reason_code} ${apr.requested_by_email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const openAlertsCount = alerts.filter(
    (a) => a.status === 'open' || a.status === 'in_review'
  ).length;
  const openExposure = alerts
    .filter((a) => a.status === 'open' || a.status === 'in_review')
    .reduce((acc, a) => acc + Number(a.financial_exposure || 0), 0);
  const pendingApprovalsCount = approvals.filter((a) => a.status === 'pending').length;

  const handleReview = async (id: string, decision: 'approved' | 'rejected') => {
    setReviewingId(id);
    try {
      await onReviewApproval(
        id,
        decision,
        decision === 'rejected' ? 'Rejected after manager inventory review.' : ''
      );
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-[#E2E8F0] rounded-lg px-5 py-4 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] text-[#DC2626]">
            <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-[#0B1C30]">
              Alerts Center &amp; Manager Approval Queue
            </h2>
            <p className="text-[12px] text-[#64748B]">
              {openAlertsCount} active alerts ({formatCurrencyExact(openExposure)} exposure) ·{' '}
              {pendingApprovalsCount} pending adjustment approvals
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            <button
              type="button"
              onClick={() => setSubTab('alerts')}
              className={cn(
                'rounded-[4px] px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap',
                subTab === 'alerts'
                  ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B]'
              )}
            >
              Alerts ({alerts.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('approvals')}
              className={cn(
                'rounded-[4px] px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap',
                subTab === 'approvals'
                  ? 'bg-white text-[#0B1C30] shadow-xs border border-[#E2E8F0]'
                  : 'text-[#64748B]'
              )}
            >
              Approvals ({pendingApprovalsCount} pending)
            </button>
          </div>
        </div>
      </div>

      {subTab === 'alerts' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-[6px] border border-[#E2E8F0] bg-white p-1">
              {ALERT_STATUS_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'rounded-[4px] px-2.5 py-1 text-[12px] font-medium whitespace-nowrap',
                    statusFilter === tab.id
                      ? 'bg-[#101828] text-white'
                      : 'text-[#64748B] hover:text-[#0B1C30]'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'all' | AlertSeverity)}
              aria-label="Filter by severity"
              className="h-[36px] rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[12px] font-medium text-[#0B1C30]"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            {filteredAlerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <CheckCircle2 className="h-9 w-9 text-[#16A34A]" aria-hidden="true" />
                <h3 className="mt-3 text-[15px] font-semibold text-[#0B1C30]">
                  No matching alerts
                </h3>
                <p className="mt-1 text-[13px] text-[#64748B]">
                  Try changing the status tab, severity filter, or search text.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      <th className="px-4 py-2.5">Alert &amp; Context</th>
                      <th className="px-3 py-2.5">Facility</th>
                      <th className="px-3 py-2.5 text-right">Exposure</th>
                      <th className="px-3 py-2.5">Risk &amp; Severity</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAlerts.map((alert) => {
                      const sevTone =
                        alert.severity === 'critical'
                          ? 'critical'
                          : alert.severity === 'high'
                          ? 'danger'
                          : alert.severity === 'medium'
                          ? 'warning'
                          : 'info';

                      const stTone =
                        alert.status === 'resolved'
                          ? 'safe'
                          : alert.status === 'in_review'
                          ? 'info'
                          : alert.status === 'false_positive'
                          ? 'info'
                          : 'warning';

                      return (
                        <tr
                          key={alert.id}
                          className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]"
                        >
                          <td className="px-4 py-3">
                            <div className="text-[13px] font-semibold text-[#0B1C30] max-w-[340px] truncate">
                              {alert.title}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#64748B] truncate max-w-[380px]">
                              {alert.alert_type.replace('_', ' ')} · {formatShortTimestamp(alert.created_at)}
                              {alert.batch_number ? ` · ${alert.batch_number}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono text-[12px] text-[#434655] whitespace-nowrap">
                            {alert.store_code || 'ORG'}
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] font-semibold text-[#0B1C30] tabular-nums whitespace-nowrap">
                            {formatCurrencyExact(Number(alert.financial_exposure || 0))}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusBadge
                              tone={sevTone}
                              icon={
                                alert.severity === 'critical'
                                  ? 'critical'
                                  : alert.severity === 'high'
                                  ? 'danger'
                                  : 'warning'
                              }
                              label={`${alert.risk_score}% ${alert.severity}`}
                            />
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusBadge
                              tone={stTone}
                              icon={alert.status === 'resolved' ? 'check' : 'clock'}
                              label={alert.status.replace('_', ' ')}
                            />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectAlert(alert)}
                              className="inline-flex h-8 items-center rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-medium text-white hover:bg-[#1D4ED8]"
                            >
                              {alert.status === 'open' || alert.status === 'in_review'
                                ? 'Review Alert'
                                : 'View Audit'}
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
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
          {filteredApprovals.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <ClipboardList className="h-9 w-9 text-[#94A3B8]" aria-hidden="true" />
              <p className="mt-2 text-[14px] font-semibold text-[#0B1C30]">
                No adjustment approval requests
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                    <th className="px-4 py-2.5">Batch &amp; Product</th>
                    <th className="px-3 py-2.5">Requested By</th>
                    <th className="px-3 py-2.5 text-right">Delta</th>
                    <th className="px-3 py-2.5">Reason &amp; Risk</th>
                    <th className="px-3 py-2.5">Status</th>
                    {canApprove && <th className="px-4 py-2.5 text-right">Decision</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredApprovals.map((apr) => (
                    <tr key={apr.id} className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <div className="text-[13px] font-semibold text-[#0B1C30]">
                          {apr.product_name}
                        </div>
                        <div className="font-mono text-[11px] text-[#64748B]">
                          {apr.store_code} · {apr.product_sku} · {apr.batch_number}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[12px] text-[#434655]">
                        <div>{apr.requested_by_email || 'staff'}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {formatShortTimestamp(apr.created_at)}
                        </div>
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-mono text-[13px] font-semibold tabular-nums ${
                          apr.requested_delta < 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
                        }`}
                      >
                        {apr.requested_delta > 0 ? `+${apr.requested_delta}` : apr.requested_delta} units
                      </td>
                      <td className="px-3 py-3 text-[12px]">
                        <div className="font-mono font-medium text-[#0B1C30]">{apr.reason_code}</div>
                        <div className="text-[11px] text-[#64748B] truncate max-w-[220px]">
                          Risk {apr.risk_score}% · {apr.notes || 'No extra note'}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          tone={
                            apr.status === 'approved'
                              ? 'safe'
                              : apr.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                          }
                          icon={
                            apr.status === 'approved'
                              ? 'check'
                              : apr.status === 'rejected'
                              ? 'danger'
                              : 'clock'
                          }
                          label={apr.status}
                        />
                      </td>
                      {canApprove && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {apr.status === 'pending' ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={reviewingId === apr.id}
                                onClick={() => handleReview(apr.id, 'rejected')}
                                className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-[#FECACA] bg-[#FEE2E2] px-2.5 text-[12px] font-semibold text-[#991B1B] hover:bg-[#FECACA]"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === apr.id}
                                onClick={() => handleReview(apr.id, 'approved')}
                                className="inline-flex h-8 items-center gap-1 rounded-[6px] bg-[#2563EB] px-2.5 text-[12px] font-semibold text-white hover:bg-[#1D4ED8]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#64748B]">
                              Reviewed by {apr.reviewed_by_email || 'manager'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
