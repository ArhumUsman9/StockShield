export type UserRole = 'super_admin' | 'manager' | 'inventory_staff' | 'auditor' | 'guest';

export type ExpiryStatus = 'safe' | 'upcoming' | 'warning' | 'critical' | 'expired';

export type MovementType =
  | 'stock_in'
  | 'stock_out'
  | 'sales_deduction'
  | 'return'
  | 'damaged'
  | 'manual_adjustment'
  | 'transfer_out'
  | 'transfer_in';

export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';
export type AlertStatus = 'open' | 'read' | 'in_review' | 'resolved' | 'false_positive';
export type AlertType =
  | 'expiring'
  | 'expired'
  | 'low_stock'
  | 'stock_shortage'
  | 'suspicious_adjustment'
  | 'unusual_activity'
  | 'pending_approval';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type AppSection =
  | 'overview'
  | 'inventory'
  | 'movements'
  | 'expiry'
  | 'investigations'
  | 'audit'
  | 'settings';

export interface BootstrapStatus {
  needs_bootstrap: boolean;
  auth_mode: string;
  cognito_enabled: boolean;
  guest_preview_enabled?: boolean;
}

export interface UserProfile {
  id: string;
  organization_id: string;
  organization_name: string;
  store_id: string | null;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  notify_on_critical: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface StoreRecord {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  region: string;
  address: string;
  is_active: boolean;
  created_at: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  description: string;
  created_at: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contact_email: string;
  phone: string;
  lead_time_days: number;
  created_at: string;
}

export interface ProductRecord {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  description: string;
  category_id: string | null;
  category_name: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  unit_cost: number | string;
  selling_price: number | string;
  min_stock_level: number;
  total_on_hand: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface BatchRecord {
  id: string;
  product_id: string;
  product_sku: string;
  product_name: string;
  category_name: string | null;
  store_id: string;
  store_code: string;
  store_name: string;
  supplier_id: string | null;
  supplier_name: string | null;
  batch_number: string;
  aisle_bin: string;
  manufacturing_date: string | null;
  expiry_date: string;
  days_remaining: number;
  purchase_price: number | string;
  selling_price: number | string;
  initial_qty: number;
  current_qty: number;
  expiry_status: ExpiryStatus;
  quarantined: boolean;
  markdown_pct: number;
  transfer_scheduled: boolean;
  created_at: string;
  updated_at: string;
}

export interface TriggeredRule {
  rule: string;
  points: number;
  detail: string;
}

export interface StockTransactionRecord {
  id: string;
  store_id: string;
  store_code: string;
  product_id: string;
  product_sku: string;
  product_name: string;
  batch_id: string;
  batch_number: string;
  performed_by_email: string | null;
  movement_type: MovementType;
  quantity_delta: number;
  quantity_before: number;
  quantity_after: number;
  unit_cost_snapshot: number | string;
  reason_code: string;
  notes: string;
  reference_no: string;
  risk_score: number;
  risk_level: string;
  triggered_rules: TriggeredRule[];
  created_at: string;
}

export interface StockCountItemRecord {
  id: string;
  batch_id: string;
  product_sku: string;
  product_name: string;
  batch_number: string;
  aisle_bin: string;
  expected_qty: number;
  physical_qty: number | null;
  variance_qty: number | null;
  financial_impact: number | string;
  discrepancy_type: string;
}

export interface StockCountRecord {
  id: string;
  store_id: string;
  store_code: string;
  store_name: string;
  session_code: string;
  cutoff_at: string;
  status: 'in_progress' | 'completed' | 'cancelled';
  notes: string;
  completed_at: string | null;
  created_at: string;
  items: StockCountItemRecord[];
}

export interface DiscrepancyRecord {
  id: string;
  stock_count_id: string;
  session_code: string;
  cutoff_at: string;
  store_code: string;
  store_name: string;
  product_sku: string;
  product_name: string;
  batch_number: string;
  expected_qty: number;
  physical_qty: number | null;
  variance_qty: number | null;
  discrepancy_type: string;
  financial_impact: number;
}

export interface AlertHistoryRecord {
  id: string;
  from_status: string;
  to_status: string;
  note: string;
  actor_email: string | null;
  created_at: string;
}

export interface AlertRecord {
  id: string;
  store_id: string | null;
  store_code: string | null;
  batch_id: string | null;
  batch_number: string | null;
  product_sku: string | null;
  product_name: string | null;
  transaction_id: string | null;
  assigned_to_id: string | null;
  assigned_to_email: string | null;
  alert_type: AlertType;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  message: string;
  risk_score: number;
  triggered_rules: TriggeredRule[];
  financial_exposure: number | string;
  is_read: boolean;
  created_at: string;
  resolved_at: string | null;
  history: AlertHistoryRecord[];
}

export interface ApprovalRecord {
  id: string;
  store_id: string;
  store_code: string;
  batch_id: string;
  batch_number: string;
  product_sku: string;
  product_name: string;
  requested_by_email: string | null;
  reviewed_by_email: string | null;
  requested_delta: number;
  reason_code: string;
  notes: string;
  status: ApprovalStatus;
  rejection_reason: string;
  risk_score: number;
  triggered_rules: TriggeredRule[];
  created_at: string;
  reviewed_at: string | null;
}

export interface AuditLogRecord {
  id: string;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown>;
  ip_address: string;
  created_at: string;
}

export interface NotificationLogRecord {
  id: string;
  channel: string;
  recipient: string;
  subject: string;
  status: string;
  provider_message_id: string;
  created_at: string;
}

export interface OrgSettingsRecord {
  id: string;
  name: string;
  slug: string;
  safe_min_days: number;
  upcoming_min_days: number;
  warning_min_days: number;
  critical_min_days: number;
  workday_start_hour: number;
  workday_end_hour: number;
  large_reduction_threshold_pct: number;
  notify_email_enabled: boolean;
  notify_sns_enabled: boolean;
}

export interface StoreRiskRow {
  store_id: string;
  store_code: string;
  store_name: string;
  region: string;
  total_units: number;
  inventory_value: number;
  at_risk_value: number;
  open_alerts: number;
  highest_risk_score: number;
}

export interface InventoryTrendRow {
  date: string;
  label: string;
  inbound_units: number;
  outbound_units: number;
  flagged_events: number;
  at_risk_value: number;
}

export interface DashboardSummary {
  total_products: number;
  total_inventory_quantity: number;
  total_inventory_value: number | string;
  expired_batches_count: number;
  expired_inventory_value: number | string;
  expiring_soon_count: number;
  expiring_soon_value: number | string;
  critical_expiry_count: number;
  stock_shortages_count: number;
  suspicious_adjustments_count: number;
  open_alerts_count: number;
  pending_approvals_count: number;
  expiry_distribution: Record<string, { batches: number; units: number; value: number }>;
  store_risk_matrix: StoreRiskRow[];
  inventory_trends: InventoryTrendRow[];
  recent_movements: StockTransactionRecord[];
  priority_alerts: AlertRecord[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ReportCatalogItem {
  key: string;
  title: string;
  formats: ('csv' | 'pdf')[];
}
