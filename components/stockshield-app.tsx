'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, Loader2, LogIn, Search } from 'lucide-react';
import { apiRequest, downloadReportFile } from '@/lib/api-client';
import type {
  AlertRecord,
  AlertStatus,
  AppSection,
  ApprovalRecord,
  AuditLogRecord,
  BatchRecord,
  CategoryRecord,
  DashboardSummary,
  DiscrepancyRecord,
  NotificationLogRecord,
  OrgSettingsRecord,
  PaginatedResponse,
  ProductRecord,
  ReportCatalogItem,
  StockCountRecord,
  StockTransactionRecord,
  StoreRecord,
  SupplierRecord,
  UserProfile,
} from '@/lib/api-types';
import { useAuth } from '@/lib/auth-context';
import { AuthScreen } from './auth-screen';
import { SidebarNav } from './sidebar-nav';
import { TopControlStrip } from './top-control-strip';

const BatchDetailDrawer = dynamic(() =>
  import('./batch-detail-drawer').then((m) => m.BatchDetailDrawer)
);
const CycleCountModal = dynamic(() =>
  import('./cycle-count-modal').then((m) => m.CycleCountModal)
);
const CycleCountsAuditView = dynamic(() =>
  import('./cycle-counts-audit-view').then((m) => m.CycleCountsAuditView)
);
const ExpiryWatchlistView = dynamic(() =>
  import('./expiry-watchlist-view').then((m) => m.ExpiryWatchlistView)
);
const InventoryLedgerView = dynamic(() =>
  import('./inventory-ledger-view').then((m) => m.InventoryLedgerView)
);
const InvestigationDrawer = dynamic(() =>
  import('./investigation-drawer').then((m) => m.InvestigationDrawer)
);
const InvestigationsView = dynamic(() =>
  import('./investigations-view').then((m) => m.InvestigationsView)
);
const MovementsView = dynamic(() =>
  import('./movements-view').then((m) => m.MovementsView)
);
const OverviewView = dynamic(() =>
  import('./overview-view').then((m) => m.OverviewView)
);
const SettingsView = dynamic(() =>
  import('./settings-view').then((m) => m.SettingsView)
);

export function StockShieldApp() {
  const { token, user, isLoadingAuth, logout, hasRole } = useAuth();
  const queryClient = useQueryClient();

  const [activeSection, setActiveSection] = useState<AppSection>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState('all');
  const [activeAlert, setActiveAlert] = useState<AlertRecord | null>(null);
  const [activeBatch, setActiveBatch] = useState<BatchRecord | null>(null);
  const [cycleCountModalOpen, setCycleCountModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (cycleCountModalOpen) setCycleCountModalOpen(false);
        else if (activeAlert) setActiveAlert(null);
        else if (activeBatch) setActiveBatch(null);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cycleCountModalOpen, activeAlert, activeBatch, mobileMenuOpen]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  const canWrite = hasRole('super_admin', 'manager', 'inventory_staff');
  const canManageOrg = hasRole('super_admin', 'manager');
  const canViewAudit = hasRole('super_admin', 'manager', 'auditor');
  const canExportReports = hasRole('super_admin', 'manager', 'inventory_staff', 'auditor');
  const isGuest = user?.role === 'guest';
  const enabled = Boolean(token && user);

  const storeQueryParam = selectedStoreId !== 'all' ? `?store_id=${selectedStoreId}` : '';

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', selectedStoreId],
    queryFn: () => apiRequest<DashboardSummary>(`/dashboard/summary${storeQueryParam}`, { token }),
    enabled,
  });

  const storesQuery = useQuery({
    queryKey: ['stores'],
    queryFn: () => apiRequest<StoreRecord[]>('/stores', { token }),
    enabled,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiRequest<CategoryRecord[]>('/categories', { token }),
    enabled,
  });

  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => apiRequest<SupplierRecord[]>('/suppliers', { token }),
    enabled,
  });

  const productsQuery = useQuery({
    queryKey: ['products'],
    queryFn: () => apiRequest<PaginatedResponse<ProductRecord>>('/products?page_size=200', { token }),
    enabled,
  });

  const batchesQuery = useQuery({
    queryKey: ['batches', selectedStoreId],
    queryFn: () =>
      apiRequest<PaginatedResponse<BatchRecord>>(
        `/batches?page_size=200${selectedStoreId !== 'all' ? `&store_id=${selectedStoreId}` : ''}`,
        { token }
      ),
    enabled,
  });

  const movementsQuery = useQuery({
    queryKey: ['movements', selectedStoreId],
    queryFn: () =>
      apiRequest<PaginatedResponse<StockTransactionRecord>>(
        `/movements?page_size=100${selectedStoreId !== 'all' ? `&store_id=${selectedStoreId}` : ''}`,
        { token }
      ),
    enabled,
  });

  const alertsQuery = useQuery({
    queryKey: ['alerts', selectedStoreId],
    queryFn: () => apiRequest<AlertRecord[]>(`/alerts${storeQueryParam}`, { token }),
    enabled,
  });

  const approvalsQuery = useQuery({
    queryKey: ['approvals'],
    queryFn: () => apiRequest<ApprovalRecord[]>('/approvals', { token }),
    enabled,
  });

  const stockCountsQuery = useQuery({
    queryKey: ['stock-counts', selectedStoreId],
    queryFn: () => apiRequest<StockCountRecord[]>(`/stock-counts${storeQueryParam}`, { token }),
    enabled,
  });

  const discrepanciesQuery = useQuery({
    queryKey: ['discrepancies', selectedStoreId],
    queryFn: () => apiRequest<DiscrepancyRecord[]>(`/discrepancies${storeQueryParam}`, { token }),
    enabled,
  });

  const reportCatalogQuery = useQuery({
    queryKey: ['reports-catalog'],
    queryFn: () => apiRequest<ReportCatalogItem[]>('/reports/catalog', { token }),
    enabled,
  });

  const settingsQuery = useQuery({
    queryKey: ['org-settings'],
    queryFn: () => apiRequest<OrgSettingsRecord>('/settings', { token }),
    enabled,
  });

  const auditLogsQuery = useQuery({
    queryKey: ['audit-logs'],
    queryFn: () => apiRequest<AuditLogRecord[]>('/audit-logs', { token }),
    enabled: enabled && canViewAudit,
  });

  const notificationLogsQuery = useQuery({
    queryKey: ['notification-logs'],
    queryFn: () => apiRequest<NotificationLogRecord[]>('/notifications/logs', { token }),
    enabled: enabled && canViewAudit,
  });

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: () => apiRequest<UserProfile[]>('/users', { token }),
    enabled: enabled && canViewAudit,
  });

  const invalidateOperationalQueries = async () => {
    await queryClient.invalidateQueries();
  };

  if (isLoadingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-[14px] font-medium text-[#0B1C30]">
          <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
          <span>Connecting to StockShield API...</span>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen />;
  }

  const stores = storesQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const suppliers = suppliersQuery.data ?? [];
  const products = productsQuery.data?.items ?? [];
  const batches = batchesQuery.data?.items ?? [];
  const movements = movementsQuery.data?.items ?? [];
  const alerts = alertsQuery.data ?? [];
  const approvals = approvalsQuery.data ?? [];
  const stockCounts = stockCountsQuery.data ?? [];
  const discrepancies = discrepanciesQuery.data ?? [];
  const reportCatalog = reportCatalogQuery.data ?? [];
  const auditLogs = auditLogsQuery.data ?? [];
  const notificationLogs = notificationLogsQuery.data ?? [];
  const usersList = usersQuery.data ?? [];
  const summary = dashboardQuery.data;

  const expiringCount = summary
    ? summary.expiring_soon_count + summary.expired_batches_count
    : 0;
  const openAlertsCount = summary?.open_alerts_count ?? 0;

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F8FAFC] text-[#0B1C30]">
      <SidebarNav
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        openAlertsCount={openAlertsCount}
        expiringCount={expiringCount}
        user={user}
        onLogout={logout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-screen min-w-0 flex-col md:pl-[72px] xl:pl-[260px]">
        <TopControlStrip
          activeSection={activeSection}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchInputRef={searchInputRef}
          stores={stores}
          selectedStoreId={selectedStoreId}
          onStoreChange={setSelectedStoreId}
          canLaunchCycleCount={canWrite}
          onOpenCycleCountModal={() => setCycleCountModalOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <div className="flex flex-wrap items-center gap-2.5 border-b border-[#E2E8F0] bg-white px-4 py-2.5 lg:hidden">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, batch, or alert..."
              className="h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white pl-9 pr-3 text-[13px]"
            />
          </div>
          <select
            value={selectedStoreId}
            onChange={(e) => setSelectedStoreId(e.target.value)}
            aria-label="Mobile store filter"
            className="h-[38px] rounded-[6px] border border-[#CBD5E1] bg-white px-3 text-[13px] font-medium sm:hidden"
          >
            <option value="all">All Facilities</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
              </option>
            ))}
          </select>
        </div>

        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2.5 text-[12px] text-[#1E3A8A] md:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <Eye className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
              <span>
                <strong className="font-semibold">Guest Preview Mode (Read-Only):</strong> Inspect live telemetry, FEFO batches, alerts, and workflows. Creating records, stock adjustments, approvals, and exports are disabled.
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[5px] border border-[#93C5FD] bg-white px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#DBEAFE]"
            >
              <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign In with Role Account</span>
            </button>
          </div>
        )}

        <main className="min-w-0 flex-1 p-4 md:p-5 xl:p-6">
          {activeSection === 'overview' && summary && (
            <OverviewView
              summary={summary}
              selectedStoreId={selectedStoreId}
              onSelectSection={setActiveSection}
              onInspectAlert={setActiveAlert}
              onFilterByStore={setSelectedStoreId}
            />
          )}

          {activeSection === 'overview' && !summary && (
            <div className="flex items-center justify-center py-16 text-[13px] text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#2563EB]" />
              Loading live inventory telemetry...
            </div>
          )}

          {activeSection === 'inventory' && (
            <InventoryLedgerView
              batches={batches}
              products={products}
              categories={categories}
              suppliers={suppliers}
              stores={stores}
              searchQuery={searchQuery}
              selectedStoreId={selectedStoreId}
              canWrite={canWrite}
              canArchive={canManageOrg}
              onInspectBatch={setActiveBatch}
              onCreateProduct={async (payload) => {
                await apiRequest('/products', { method: 'POST', token, body: payload });
                await invalidateOperationalQueries();
                showToast('Product SKU created.');
              }}
              onArchiveProduct={async (productId) => {
                await apiRequest(`/products/${productId}`, { method: 'DELETE', token });
                await invalidateOperationalQueries();
                showToast('Product soft-archived.');
              }}
              onCreateBatch={async (payload) => {
                await apiRequest('/batches', { method: 'POST', token, body: payload });
                await invalidateOperationalQueries();
                showToast('Inventory batch received and classified.');
              }}
              onCreateCategory={async (name, description) => {
                await apiRequest('/categories', {
                  method: 'POST',
                  token,
                  body: { name, description },
                });
                await invalidateOperationalQueries();
                showToast(`Category "${name}" added.`);
              }}
              onCreateSupplier={async (payload) => {
                await apiRequest('/suppliers', { method: 'POST', token, body: payload });
                await invalidateOperationalQueries();
                showToast(`Supplier "${payload.name}" added.`);
              }}
              onResetFilters={() => {
                setSearchQuery('');
                setSelectedStoreId('all');
              }}
            />
          )}

          {activeSection === 'movements' && (
            <MovementsView
              batches={batches}
              stores={stores}
              movements={movements}
              canMutate={canWrite}
              onRecordMovement={async (payload) => {
                const tx = await apiRequest<StockTransactionRecord>('/movements', {
                  method: 'POST',
                  token,
                  body: payload,
                });
                await invalidateOperationalQueries();
                showToast(
                  tx.risk_score >= 51
                    ? `Movement logged (${tx.risk_score}% risk — anomaly alert triggered).`
                    : 'Stock movement committed.'
                );
              }}
              onRecordTransfer={async (payload) => {
                await apiRequest('/movements/transfer', {
                  method: 'POST',
                  token,
                  body: payload,
                });
                await invalidateOperationalQueries();
                showToast('Inter-store transfer completed atomically.');
              }}
              onRequestApproval={async (payload) => {
                await apiRequest('/approvals', {
                  method: 'POST',
                  token,
                  body: payload,
                });
                await invalidateOperationalQueries();
                showToast('Adjustment sent to Manager Approval Queue.');
              }}
            />
          )}

          {activeSection === 'expiry' && (
            <ExpiryWatchlistView
              batches={batches}
              searchQuery={searchQuery}
              selectedStoreId={selectedStoreId}
              canMutate={canWrite}
              onExpiryAction={async (batchId, action) => {
                await apiRequest(`/batches/${batchId}/action`, {
                  method: 'POST',
                  token,
                  body: { action },
                });
                await invalidateOperationalQueries();
                showToast(`Batch action "${action.replace('_', ' ')}" applied.`);
              }}
              onRunExpiryScan={async () => {
                const res = await apiRequest<{
                  updated_batches: number;
                  new_alerts_count: number;
                }>('/batches/scan-expiry', { method: 'POST', token });
                await invalidateOperationalQueries();
                showToast(
                  `Expiry scan complete: ${res.updated_batches} batch status updates, ${res.new_alerts_count} new alert(s).`
                );
              }}
              onInspectBatch={setActiveBatch}
            />
          )}

          {activeSection === 'investigations' && (
            <InvestigationsView
              alerts={alerts}
              approvals={approvals}
              searchQuery={searchQuery}
              selectedStoreId={selectedStoreId}
              canApprove={canManageOrg}
              onInspectAlert={setActiveAlert}
              onReviewApproval={async (approvalId, decision, rejectionReason) => {
                await apiRequest(`/approvals/${approvalId}/review`, {
                  method: 'POST',
                  token,
                  body: { decision, rejection_reason: rejectionReason || '' },
                });
                await invalidateOperationalQueries();
                showToast(`Approval request ${decision}.`);
              }}
            />
          )}

          {activeSection === 'audit' && (
            <CycleCountsAuditView
              stockCounts={stockCounts}
              discrepancies={discrepancies}
              reportCatalog={reportCatalog}
              auditLogs={auditLogs}
              notificationLogs={notificationLogs}
              canStartCount={canWrite}
              canViewAudit={canViewAudit}
              canExportReports={canExportReports}
              onOpenCycleCountModal={() => setCycleCountModalOpen(true)}
              onExportReport={async (reportType, format) => {
                await downloadReportFile(reportType, format, token);
                await invalidateOperationalQueries();
                showToast(`Downloaded ${reportType}.${format}.`);
              }}
            />
          )}

          {activeSection === 'settings' && settingsQuery.data && (
            <SettingsView
              currentUser={user}
              settings={settingsQuery.data}
              stores={stores}
              users={usersList}
              canManageOrg={canManageOrg}
              canViewTeam={canViewAudit}
              onUpdateSettings={async (payload) => {
                await apiRequest('/settings', { method: 'PATCH', token, body: payload });
                await invalidateOperationalQueries();
                showToast('Organization thresholds updated.');
              }}
              onCreateStore={async (payload) => {
                await apiRequest('/stores', { method: 'POST', token, body: payload });
                await invalidateOperationalQueries();
                showToast(`Facility ${payload.code.toUpperCase()} added.`);
              }}
              onCreateUser={async (payload) => {
                await apiRequest('/users', {
                  method: 'POST',
                  token,
                  body: { ...payload, store_id: payload.store_id || null },
                });
                await invalidateOperationalQueries();
                showToast(`User ${payload.email} provisioned.`);
              }}
              onToggleUserActive={async (userId, isActive) => {
                await apiRequest(`/users/${userId}`, {
                  method: 'PATCH',
                  token,
                  body: { is_active: isActive },
                });
                await invalidateOperationalQueries();
                showToast(isActive ? 'User reactivated.' : 'User suspended.');
              }}
              onChangePassword={async (currentPassword, newPassword) => {
                await apiRequest('/auth/change-password', {
                  method: 'POST',
                  token,
                  body: { current_password: currentPassword, new_password: newPassword },
                });
                showToast('Password updated.');
              }}
            />
          )}
        </main>
      </div>

      {activeAlert && (
        <InvestigationDrawer
          alert={activeAlert}
          canCloseAlert={canViewAudit}
          onClose={() => setActiveAlert(null)}
          onUpdateAlert={async (alertId, payload) => {
            const updated = await apiRequest<AlertRecord>(`/alerts/${alertId}`, {
              method: 'PATCH',
              token,
              body: payload,
            });
            setActiveAlert(updated);
            await invalidateOperationalQueries();
            showToast(`Alert updated to ${updated.status.replace('_', ' ')}.`);
          }}
        />
      )}

      {activeBatch && (
        <BatchDetailDrawer
          batch={activeBatch}
          recentTransactions={movements}
          canMutate={canWrite}
          onClose={() => setActiveBatch(null)}
          onAdjustStock={async (payload) => {
            await apiRequest('/movements', { method: 'POST', token, body: payload });
            await invalidateOperationalQueries();
            setActiveBatch(null);
            showToast('Stock adjustment committed and logged.');
          }}
          onRequestApproval={async (payload) => {
            await apiRequest('/approvals', { method: 'POST', token, body: payload });
            await invalidateOperationalQueries();
            setActiveBatch(null);
            showToast('Approval request submitted to Manager queue.');
          }}
          onBatchAction={async (batchId, action) => {
            const updated = await apiRequest<BatchRecord>(`/batches/${batchId}/action`, {
              method: 'POST',
              token,
              body: { action },
            });
            setActiveBatch(updated);
            await invalidateOperationalQueries();
            showToast(`Batch ${action} applied.`);
          }}
        />
      )}

      {cycleCountModalOpen && (
        <CycleCountModal
          stores={stores}
          onClose={() => setCycleCountModalOpen(false)}
          onStartSession={async (storeId, notes) => {
            const sc = await apiRequest<StockCountRecord>('/stock-counts', {
              method: 'POST',
              token,
              body: { store_id: storeId, notes },
            });
            await invalidateOperationalQueries();
            return sc;
          }}
          onSubmitSession={async (countId, items) => {
            const sc = await apiRequest<StockCountRecord>(`/stock-counts/${countId}/submit`, {
              method: 'POST',
              token,
              body: { items, complete_session: true },
            });
            await invalidateOperationalQueries();
            showToast(`Cycle count ${sc.session_code} finalized.`);
            return sc;
          }}
        />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50 flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#101828] px-4 py-3 text-[13px] font-medium text-white shadow-lg"
        >
          <CheckCircle2 className="h-4 w-4 text-[#4ADE80] shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
