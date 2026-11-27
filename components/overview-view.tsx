'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClockAlert,
  DollarSign,
  Package,
  ShieldAlert,
} from 'lucide-react';
import type { AlertRecord, AppSection, DashboardSummary } from '@/lib/api-types';
import { formatCurrency, formatCurrencyExact, formatNumber } from '@/lib/formatters';
import { KpiCard } from './kpi-card';
import { StatusBadge } from './status-badge';
import { TelemetryChart } from './telemetry-chart';

interface OverviewViewProps {
  summary: DashboardSummary;
  selectedStoreId: string;
  onSelectSection: (section: AppSection) => void;
  onInspectAlert: (alert: AlertRecord) => void;
  onFilterByStore: (storeId: string) => void;
}

export function OverviewView({
  summary,
  selectedStoreId,
  onSelectSection,
  onInspectAlert,
  onFilterByStore,
}: OverviewViewProps) {
  const totalVal = Number(summary.total_inventory_value || 0);
  const expiredVal = Number(summary.expired_inventory_value || 0);
  const expiringVal = Number(summary.expiring_soon_value || 0);

  const dist = summary.expiry_distribution;
  const expiredBucket = dist.expired ?? { batches: 0, units: 0, value: 0 };
  const criticalBucket = dist.critical ?? { batches: 0, units: 0, value: 0 };
  const warningBucket = dist.warning ?? { batches: 0, units: 0, value: 0 };
  const upcomingBucket = dist.upcoming ?? { batches: 0, units: 0, value: 0 };
  const safeBucket = dist.safe ?? { batches: 0, units: 0, value: 0 };

  const fmtCount = (count: number, singular: string, plural = `${singular}s`) =>
    `${count} ${count === 1 ? singular : plural}`;

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Analytics Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 xl:gap-6">
        <KpiCard
          label="Total Inventory Value"
          value={formatCurrency(totalVal)}
          subtext={`${formatNumber(summary.total_inventory_quantity)} units`}
          deltaPct={summary.total_products > 0 ? 100 : 0}
          deltaLabel={fmtCount(summary.total_products, 'active SKU')}
          positiveIsGood={true}
          icon={DollarSign}
          iconTone="blue"
          onClick={() => onSelectSection('inventory')}
        />
        <KpiCard
          label="Expired Inventory Risk"
          value={formatCurrency(expiredVal)}
          subtext={fmtCount(summary.expired_batches_count, 'batch', 'batches')}
          deltaPct={summary.expired_batches_count > 0 ? -summary.expired_batches_count : 0}
          deltaLabel="auto-quarantined"
          positiveIsGood={true}
          icon={Package}
          iconTone="red"
          onClick={() => onSelectSection('expiry')}
        />
        <KpiCard
          label="Expiring Within 60 Days"
          value={`${summary.expiring_soon_count} ${summary.expiring_soon_count === 1 ? 'Batch' : 'Batches'}`}
          subtext={formatCurrency(expiringVal)}
          deltaPct={summary.critical_expiry_count}
          deltaLabel={`${summary.critical_expiry_count} critical ≤30d`}
          positiveIsGood={false}
          icon={ClockAlert}
          iconTone="amber"
          onClick={() => onSelectSection('expiry')}
        />
        <KpiCard
          label="Open Loss & Anomaly Alerts"
          value={`${summary.open_alerts_count} Active`}
          subtext={fmtCount(summary.pending_approvals_count, 'approval')}
          deltaPct={summary.suspicious_adjustments_count + summary.stock_shortages_count}
          deltaLabel={`${fmtCount(summary.stock_shortages_count, 'shortage')} · ${summary.suspicious_adjustments_count} suspicious`}
          positiveIsGood={false}
          icon={ShieldAlert}
          iconTone="red"
          onClick={() => onSelectSection('investigations')}
        />
      </div>

      {/* 12-Column Operational Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <TelemetryChart series={summary.inventory_trends} />

          {/* Priority Anomaly & Loss Queue */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-5 py-4">
              <div>
                <h2 className="text-[16px] font-semibold leading-6 text-[#0B1C30]">
                  Priority Anomaly &amp; Expiry Alert Queue
                </h2>
                <p className="mt-0.5 text-[12px] text-[#64748B]">
                  Live alerts ranked by explainable risk score and financial exposure
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectSection('investigations')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                <span>Open Alerts Center</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {summary.priority_alerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#16A34A]" aria-hidden="true" />
                <p className="mt-2 text-[14px] font-semibold text-[#0B1C30]">
                  Zero Open Alerts in Scope
                </p>
                <p className="mt-1 text-[13px] text-[#64748B]">
                  All expiry warnings, shortages, and adjustment investigations have been resolved.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="h-10 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]">
                      <th className="px-4 py-2.5">Alert &amp; Batch</th>
                      <th className="px-3 py-2.5 text-right">Exposure</th>
                      <th className="px-3 py-2.5">Risk Score</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.priority_alerts.slice(0, 6).map((alert) => {
                      const riskTone =
                        alert.severity === 'critical'
                          ? 'critical'
                          : alert.severity === 'high'
                          ? 'danger'
                          : alert.severity === 'medium'
                          ? 'warning'
                          : 'info';

                      return (
                        <tr
                          key={alert.id}
                          className="h-12 border-b border-[#F1F5F9] last:border-b-0 hover:bg-[#F8FAFC] transition-colors"
                        >
                          <td className="px-4 py-3">
                            <div className="text-[13px] font-semibold text-[#0B1C30] truncate max-w-[300px]">
                              {alert.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#64748B] tabular-nums">
                              <span className="font-mono uppercase text-[#434655]">
                                {alert.alert_type.replace('_', ' ')}
                              </span>
                              {alert.store_code && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">{alert.store_code}</span>
                                </>
                              )}
                              {alert.batch_number && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">{alert.batch_number}</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-mono text-[13px] font-medium text-[#0B1C30] tabular-nums whitespace-nowrap">
                            {formatCurrencyExact(Number(alert.financial_exposure || 0))}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusBadge
                              tone={riskTone}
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
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectAlert(alert)}
                              className="inline-flex h-8 items-center rounded-[6px] border border-[#E2E8F0] bg-white px-3 text-[12px] font-medium text-[#0B1C30] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] whitespace-nowrap"
                            >
                              Investigate
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right 4 Columns: 5-Tier Expiry Horizon & Facility Matrix */}
        <div className="min-w-0 space-y-6 lg:col-span-4">
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold leading-6 text-[#0B1C30]">
                5-Tier Expiry Horizon
              </h2>
              <button
                type="button"
                onClick={() => onSelectSection('expiry')}
                className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8] whitespace-nowrap"
              >
                Manage FEFO
              </button>
            </div>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Real-time batch valuation by shelf-life classification
            </p>

            <div className="mt-4 divide-y divide-[#F1F5F9]">
              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5">
                  <StatusBadge tone="critical" icon="critical" label="Expired" />
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    {fmtCount(expiredBucket.batches, 'batch', 'batches')}
                  </span>
                </div>
                <span className="font-mono text-[13px] font-semibold text-[#991B1B] tabular-nums">
                  {formatCurrency(expiredBucket.value)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5">
                  <StatusBadge tone="danger" icon="danger" label="Critical 1–30d" />
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    {fmtCount(criticalBucket.batches, 'batch', 'batches')}
                  </span>
                </div>
                <span className="font-mono text-[13px] font-semibold text-[#DC2626] tabular-nums">
                  {formatCurrency(criticalBucket.value)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5">
                  <StatusBadge tone="warning" icon="warning" label="Warning 31–60d" />
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    {fmtCount(warningBucket.batches, 'batch', 'batches')}
                  </span>
                </div>
                <span className="font-mono text-[13px] font-semibold text-[#92400E] tabular-nums">
                  {formatCurrency(warningBucket.value)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <div className="flex items-center gap-2.5">
                  <StatusBadge tone="info" icon="clock" label="Upcoming 61–90d" />
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    {fmtCount(upcomingBucket.batches, 'batch', 'batches')}
                  </span>
                </div>
                <span className="font-mono text-[13px] font-medium text-[#1E40AF] tabular-nums">
                  {formatCurrency(upcomingBucket.value)}
                </span>
              </div>

              <div className="flex items-center justify-between pt-2.5">
                <div className="flex items-center gap-2.5">
                  <StatusBadge tone="safe" icon="check" label="Safe > 90d" />
                  <span className="text-[12px] text-[#64748B] tabular-nums">
                    {fmtCount(safeBucket.batches, 'batch', 'batches')}
                  </span>
                </div>
                <span className="font-mono text-[13px] font-semibold text-[#0B1C30] tabular-nums">
                  {formatCurrency(safeBucket.value)}
                </span>
              </div>
            </div>
          </section>

          {/* Store Risk Matrix */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold leading-6 text-[#0B1C30]">
                Facility Risk Matrix
              </h2>
              {selectedStoreId !== 'all' && (
                <button
                  type="button"
                  onClick={() => onFilterByStore('all')}
                  className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8]"
                >
                  Reset scope
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Click a facility to isolate dashboard telemetry &amp; alerts
            </p>

            <div className="mt-4 space-y-2.5">
              {summary.store_risk_matrix.map((row) => {
                const isSelected = selectedStoreId === row.store_id;
                const badgeTone =
                  row.highest_risk_score >= 70
                    ? 'critical'
                    : row.open_alerts > 0
                    ? 'warning'
                    : 'safe';
                const riskLabel =
                  row.highest_risk_score >= 70
                    ? 'Critical'
                    : row.open_alerts > 0
                    ? 'Elevated'
                    : 'Healthy';

                return (
                  <button
                    key={row.store_id}
                    type="button"
                    onClick={() =>
                      onFilterByStore(isSelected ? 'all' : row.store_id)
                    }
                    className={`w-full rounded-[6px] border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-[#F8FAFC]/50 hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-semibold text-[#0B1C30]">
                        {row.store_code}
                      </span>
                      <StatusBadge
                        tone={badgeTone}
                        icon={
                          riskLabel === 'Critical'
                            ? 'critical'
                            : riskLabel === 'Elevated'
                            ? 'warning'
                            : 'check'
                        }
                        label={riskLabel}
                      />
                    </div>
                    <div className="mt-1 text-[13px] font-medium text-[#0B1C30] truncate">
                      {row.store_name}
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[12px] text-[#64748B] tabular-nums">
                      <span>{formatCurrency(row.inventory_value)}</span>
                      <span className="font-mono font-medium text-[#0B1C30]">
                        {row.open_alerts > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[#DC2626]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {row.open_alerts} alerts
                          </span>
                        ) : (
                          'No open alerts'
                        )}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
