export type NavSection =
  | 'overview'
  | 'inventory'
  | 'investigations'
  | 'expiry'
  | 'audit';

export type BatchStatus =
  | 'optimal'
  | 'warning'
  | 'danger'
  | 'critical'
  | 'quarantined';

export type ExpiryBucket =
  | 'expired'
  | 'critical_15'
  | 'warning_30'
  | 'upcoming_60'
  | 'optimal'
  | 'quarantined';

export type VarianceRiskLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export type InvestigationStatus =
  | 'Open'
  | 'Escalated'
  | 'Resolved'
  | 'False Positive';

export type DecisionAction =
  | 'approve_adjustment'
  | 'escalate_manager'
  | 'flag_false_positive';

export type ExpiryActionType =
  | 'quarantine'
  | 'markdown_30'
  | 'schedule_transfer';

export interface LocationSite {
  id: string;
  code: string;
  name: string;
  region: string;
  manager: string;
  targetAccuracyPct: number;
}

export interface StockMovement {
  id: string;
  timestamp: string;
  type: 'Receiving' | 'Sale / Dispatch' | 'Cycle Count' | 'Manual Override' | 'Quarantine';
  deltaQty: number;
  actor: string;
  reference: string;
}

export interface InventoryBatch {
  id: string;
  sku: string;
  productName: string;
  category: 'Cold-Chain Biologics' | 'Controlled Pharma' | 'Surgical Supplies' | 'High-Value Devices' | 'Fresh Perishables';
  batchCode: string;
  siteId: string;
  aisleBin: string;
  systemQty: number;
  onHandQty: number;
  reorderPoint: number;
  unitCost: number;
  expiryDate: string; // YYYY-MM-DD
  lastCountedAt: string; // ISO string
  quarantined: boolean;
  markdownPct: number;
  transferScheduled: boolean;
  movements: StockMovement[];
}

export interface TimelineEntry {
  id: string;
  timestamp: string;
  title: string;
  detail: string;
  actor: string;
  kind: 'trigger' | 'telemetry' | 'review' | 'resolution';
}

export interface LossInvestigation {
  id: string;
  caseNumber: string;
  batchId: string;
  sku: string;
  productName: string;
  batchCode: string;
  siteId: string;
  triggerType:
    | 'Unauthorized Manual Override'
    | 'Cycle Count Shrinkage'
    | 'POS-to-Shelf Delta'
    | 'Receiving Short-Shipment'
    | 'Zero-Stock Discrepancy';
  varianceRiskScore: number; // 0-100
  varianceRiskLevel: VarianceRiskLevel;
  expectedQty: number;
  observedQty: number;
  deltaQty: number;
  financialImpact: number;
  status: InvestigationStatus;
  detectedAt: string;
  terminalOrStation: string;
  assignedTo: string;
  notes: string;
  timeline: TimelineEntry[];
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  actionType:
    | 'Cycle Count Submitted'
    | 'Adjustment Approved'
    | 'Escalated to Manager'
    | 'Flagged False Positive'
    | 'Manual Stock Override'
    | 'Batch Quarantined'
    | 'Clearance Markdown'
    | 'Transfer Scheduled';
  entityLabel: string;
  siteId: string;
  deltaSummary: string;
  authorizationCode: string;
  notes: string;
}

export interface TelemetryPoint {
  date: string; // MMM DD
  isoDate: string;
  expectedValueK: number;
  auditedValueK: number;
  shrinkageValue: number;
  anomaliesDetected: number;
}

export interface StockShieldState {
  referenceDate: string;
  sites: LocationSite[];
  batches: InventoryBatch[];
  investigations: LossInvestigation[];
  auditEvents: AuditEvent[];
  telemetrySeries: TelemetryPoint[];
}

export interface DashboardMetrics {
  totalInventoryValue: number;
  totalInventoryDeltaPct: number;
  shrinkageRatePct: number;
  shrinkageDeltaPct: number;
  expiringSoonCount: number;
  expiringSoonValue: number;
  expiringDeltaPct: number;
  cycleAccuracyPct: number;
  cycleAccuracyDeltaPct: number;
  openInvestigationsCount: number;
  escalatedInvestigationsCount: number;
  unresolvedExposureValue: number;
}
