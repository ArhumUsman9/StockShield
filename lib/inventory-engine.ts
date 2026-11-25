import type {
  AuditEvent,
  BatchStatus,
  DashboardMetrics,
  DecisionAction,
  ExpiryActionType,
  ExpiryBucket,
  InventoryBatch,
  InvestigationStatus,
  LocationSite,
  LossInvestigation,
  StockShieldState,
  VarianceRiskLevel,
} from './types';

export interface BatchFilterOptions {
  search?: string;
  siteId?: string;
  category?: string;
  tab?: 'all' | 'expiring' | 'expired' | 'zero_stock' | 'variance' | 'quarantined';
}

export interface InvestigationFilterOptions {
  search?: string;
  siteId?: string;
  status?: 'all' | InvestigationStatus;
  riskLevel?: 'all' | VarianceRiskLevel;
}

export interface CycleCountInput {
  batchId: string;
  countedQty: number;
  notes: string;
}

export function diffDays(targetIso: string, referenceIso: string): number {
  const target = new Date(`${targetIso}T00:00:00Z`).getTime();
  const ref = new Date(`${referenceIso}T00:00:00Z`).getTime();
  return Math.round((target - ref) / (1000 * 60 * 60 * 24));
}

export function classifyExpiryBucket(
  expiryDateIso: string,
  referenceDateIso: string,
  quarantined: boolean
): ExpiryBucket {
  if (quarantined) return 'quarantined';
  const days = diffDays(expiryDateIso, referenceDateIso);
  if (days < 0) return 'expired';
  if (days <= 15) return 'critical_15';
  if (days <= 30) return 'warning_30';
  if (days <= 60) return 'upcoming_60';
  return 'optimal';
}

export function deriveBatchStatus(
  batch: InventoryBatch,
  referenceDateIso: string
): BatchStatus {
  if (batch.quarantined) return 'quarantined';
  const days = diffDays(batch.expiryDate, referenceDateIso);
  if (days < 0) return 'critical';
  if (batch.onHandQty === 0) return 'danger';
  if (batch.onHandQty !== batch.systemQty) return 'danger';
  if (days <= 30 || batch.onHandQty <= batch.reorderPoint) return 'warning';
  return 'optimal';
}

export function calculateCycleCountVariance(
  expectedQty: number,
  actualQty: number,
  unitCost: number
): {
  deltaQty: number;
  variancePct: number;
  financialImpact: number;
} {
  const deltaQty = actualQty - expectedQty;
  const variancePct =
    expectedQty > 0
      ? Number(((Math.abs(deltaQty) / expectedQty) * 100).toFixed(2))
      : deltaQty === 0
      ? 0
      : 100;
  const financialImpact = Number((Math.abs(deltaQty) * unitCost).toFixed(2));
  return { deltaQty, variancePct, financialImpact };
}

export function assessVarianceRisk(
  expectedQty: number,
  actualQty: number,
  unitCost: number,
  unauthorizedOverride = false
): {
  score: number;
  level: VarianceRiskLevel;
} {
  const { deltaQty, variancePct, financialImpact } = calculateCycleCountVariance(
    expectedQty,
    actualQty,
    unitCost
  );

  if (deltaQty === 0) {
    return { score: 8, level: 'Low' };
  }

  let score = 20;
  if (actualQty === 0 && expectedQty > 0) score += 35;
  if (variancePct >= 20) score += 30;
  else if (variancePct >= 10) score += 20;
  else if (variancePct >= 5) score += 10;

  if (financialImpact >= 2000) score += 25;
  else if (financialImpact >= 1000) score += 15;
  else if (financialImpact >= 400) score += 8;

  if (unauthorizedOverride) score += 20;
  if (deltaQty > 0) score = Math.max(15, score - 12);

  const clamped = Math.min(99, Math.max(5, Math.round(score)));
  let level: VarianceRiskLevel = 'Low';
  if (clamped >= 88) level = 'Critical';
  else if (clamped >= 70) level = 'High';
  else if (clamped >= 45) level = 'Medium';

  return { score: clamped, level };
}

export function getEffectiveUnitPrice(batch: InventoryBatch): number {
  return Number((batch.unitCost * (1 - batch.markdownPct / 100)).toFixed(2));
}

export function computeDashboardMetrics(
  batches: InventoryBatch[],
  investigations: LossInvestigation[],
  referenceDateIso: string,
  siteId = 'all'
): DashboardMetrics {
  const scopedBatches =
    siteId === 'all' ? batches : batches.filter((b) => b.siteId === siteId);
  const scopedInvestigations =
    siteId === 'all'
      ? investigations
      : investigations.filter((i) => i.siteId === siteId);

  let totalInventoryValue = 0;
  let totalExpectedValue = 0;
  let expiringSoonCount = 0;
  let expiringSoonValue = 0;
  let totalSystemUnits = 0;
  let totalAbsoluteDeltaUnits = 0;

  for (const batch of scopedBatches) {
    const effectivePrice = getEffectiveUnitPrice(batch);
    totalInventoryValue += batch.onHandQty * effectivePrice;
    totalExpectedValue += batch.systemQty * batch.unitCost;
    totalSystemUnits += batch.systemQty;
    totalAbsoluteDeltaUnits += Math.abs(batch.onHandQty - batch.systemQty);

    const bucket = classifyExpiryBucket(
      batch.expiryDate,
      referenceDateIso,
      batch.quarantined
    );
    if (bucket === 'expired' || bucket === 'critical_15' || bucket === 'warning_30') {
      expiringSoonCount += 1;
      expiringSoonValue += batch.onHandQty * effectivePrice;
    }
  }

  const activeInvestigations = scopedInvestigations.filter(
    (inv) => inv.status === 'Open' || inv.status === 'Escalated'
  );
  const escalatedInvestigationsCount = scopedInvestigations.filter(
    (inv) => inv.status === 'Escalated'
  ).length;
  const unresolvedExposureValue = activeInvestigations.reduce(
    (sum, inv) => sum + inv.financialImpact,
    0
  );

  const shrinkageRatePct =
    totalExpectedValue > 0
      ? Number(((unresolvedExposureValue / totalExpectedValue) * 100).toFixed(2))
      : 0;

  const cycleAccuracyPct =
    totalSystemUnits > 0
      ? Number(
          Math.max(
            0,
            100 - (totalAbsoluteDeltaUnits / totalSystemUnits) * 100
          ).toFixed(1)
        )
      : 100;

  return {
    totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
    totalInventoryDeltaPct: 3.4,
    shrinkageRatePct,
    shrinkageDeltaPct: activeInvestigations.length > 3 ? 0.6 : -0.4,
    expiringSoonCount,
    expiringSoonValue: Number(expiringSoonValue.toFixed(2)),
    expiringDeltaPct: -1.8,
    cycleAccuracyPct,
    cycleAccuracyDeltaPct: cycleAccuracyPct >= 97 ? 0.8 : -1.2,
    openInvestigationsCount: activeInvestigations.length,
    escalatedInvestigationsCount,
    unresolvedExposureValue: Number(unresolvedExposureValue.toFixed(2)),
  };
}

export interface ExpiryHorizonSummary {
  expired: { count: number; value: number };
  critical15: { count: number; value: number };
  warning30: { count: number; value: number };
  optimal: { count: number; value: number };
  quarantined: { count: number; value: number };
}

export function computeExpiryHorizon(
  batches: InventoryBatch[],
  referenceDateIso: string,
  siteId = 'all'
): ExpiryHorizonSummary {
  const scoped = siteId === 'all' ? batches : batches.filter((b) => b.siteId === siteId);
  const summary: ExpiryHorizonSummary = {
    expired: { count: 0, value: 0 },
    critical15: { count: 0, value: 0 },
    warning30: { count: 0, value: 0 },
    optimal: { count: 0, value: 0 },
    quarantined: { count: 0, value: 0 },
  };

  for (const b of scoped) {
    const bucket = classifyExpiryBucket(b.expiryDate, referenceDateIso, b.quarantined);
    const val = b.onHandQty * getEffectiveUnitPrice(b);
    if (bucket === 'expired') {
      summary.expired.count += 1;
      summary.expired.value += val;
    } else if (bucket === 'critical_15') {
      summary.critical15.count += 1;
      summary.critical15.value += val;
    } else if (bucket === 'warning_30') {
      summary.warning30.count += 1;
      summary.warning30.value += val;
    } else if (bucket === 'quarantined') {
      summary.quarantined.count += 1;
      summary.quarantined.value += val;
    } else {
      summary.optimal.count += 1;
      summary.optimal.value += val;
    }
  }

  return summary;
}

export interface SiteRiskRow {
  site: LocationSite;
  totalValue: number;
  accuracyPct: number;
  openAnomalies: number;
  exposureValue: number;
  riskLabel: 'Nominal' | 'Elevated' | 'Critical';
}

export function computeSiteRiskMatrix(
  sites: LocationSite[],
  batches: InventoryBatch[],
  investigations: LossInvestigation[]
): SiteRiskRow[] {
  return sites.map((site) => {
    const siteBatches = batches.filter((b) => b.siteId === site.id);
    const siteInvs = investigations.filter(
      (i) => i.siteId === site.id && (i.status === 'Open' || i.status === 'Escalated')
    );
    const totalValue = siteBatches.reduce(
      (sum, b) => sum + b.onHandQty * getEffectiveUnitPrice(b),
      0
    );
    const sysUnits = siteBatches.reduce((sum, b) => sum + b.systemQty, 0);
    const absDelta = siteBatches.reduce(
      (sum, b) => sum + Math.abs(b.onHandQty - b.systemQty),
      0
    );
    const accuracyPct =
      sysUnits > 0 ? Number((100 - (absDelta / sysUnits) * 100).toFixed(1)) : 100;
    const exposureValue = siteInvs.reduce((sum, i) => sum + i.financialImpact, 0);
    const riskLabel =
      exposureValue >= 2500 || accuracyPct < 93
        ? 'Critical'
        : siteInvs.length > 0 || accuracyPct < 98
        ? 'Elevated'
        : 'Nominal';

    return {
      site,
      totalValue: Number(totalValue.toFixed(2)),
      accuracyPct,
      openAnomalies: siteInvs.length,
      exposureValue: Number(exposureValue.toFixed(2)),
      riskLabel,
    };
  });
}

export function filterInventoryBatches(
  batches: InventoryBatch[],
  filters: BatchFilterOptions,
  referenceDateIso: string
): InventoryBatch[] {
  const query = (filters.search ?? '').trim().toLowerCase();
  return batches.filter((b) => {
    if (filters.siteId && filters.siteId !== 'all' && b.siteId !== filters.siteId) {
      return false;
    }
    if (
      filters.category &&
      filters.category !== 'all' &&
      b.category !== filters.category
    ) {
      return false;
    }
    if (filters.tab && filters.tab !== 'all') {
      const bucket = classifyExpiryBucket(b.expiryDate, referenceDateIso, b.quarantined);
      if (filters.tab === 'expiring') {
        if (bucket !== 'critical_15' && bucket !== 'warning_30') return false;
      } else if (filters.tab === 'expired') {
        if (bucket !== 'expired') return false;
      } else if (filters.tab === 'zero_stock') {
        if (b.onHandQty !== 0) return false;
      } else if (filters.tab === 'variance') {
        if (b.onHandQty === b.systemQty) return false;
      } else if (filters.tab === 'quarantined') {
        if (!b.quarantined) return false;
      }
    }
    if (query) {
      const hay = `${b.sku} ${b.productName} ${b.batchCode} ${b.aisleBin} ${b.category}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function filterInvestigations(
  investigations: LossInvestigation[],
  filters: InvestigationFilterOptions
): LossInvestigation[] {
  const query = (filters.search ?? '').trim().toLowerCase();
  return investigations.filter((inv) => {
    if (filters.siteId && filters.siteId !== 'all' && inv.siteId !== filters.siteId) {
      return false;
    }
    if (filters.status && filters.status !== 'all' && inv.status !== filters.status) {
      return false;
    }
    if (
      filters.riskLevel &&
      filters.riskLevel !== 'all' &&
      inv.varianceRiskLevel !== filters.riskLevel
    ) {
      return false;
    }
    if (query) {
      const hay = `${inv.caseNumber} ${inv.sku} ${inv.productName} ${inv.batchCode} ${inv.triggerType} ${inv.assignedTo}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function applyInvestigationDecision(
  state: StockShieldState,
  investigationId: string,
  decision: DecisionAction,
  note: string,
  actor = 'Sarah Mercer',
  timestamp = '2026-11-24T12:00:00Z'
): StockShieldState {
  const target = state.investigations.find((i) => i.id === investigationId);
  if (!target) return state;

  let nextStatus: InvestigationStatus = target.status;
  let timelineTitle = '';
  let auditAction: AuditEvent['actionType'] = 'Adjustment Approved';

  if (decision === 'approve_adjustment') {
    nextStatus = 'Resolved';
    timelineTitle = 'Adjustment Approved & Ledger Reconciled';
    auditAction = 'Adjustment Approved';
  } else if (decision === 'escalate_manager') {
    nextStatus = 'Escalated';
    timelineTitle = 'Escalated to Regional Manager';
    auditAction = 'Escalated to Manager';
  } else {
    nextStatus = 'False Positive';
    timelineTitle = 'Flagged as False Positive';
    auditAction = 'Flagged False Positive';
  }

  const cleanNote = note.trim() || `${timelineTitle} by ${actor}.`;

  const nextInvestigations = state.investigations.map((inv) => {
    if (inv.id !== investigationId) return inv;
    return {
      ...inv,
      status: nextStatus,
      notes: cleanNote,
      timeline: [
        ...inv.timeline,
        {
          id: `tl-${Date.now()}-${inv.timeline.length + 1}`,
          timestamp,
          title: timelineTitle,
          detail: cleanNote,
          actor,
          kind: (decision === 'escalate_manager' ? 'review' : 'resolution') as 'review' | 'resolution',
        },
      ],
    };
  });

  // Synchronize batch ledger if adjustment approved or false positive
  const nextBatches = state.batches.map((b) => {
    if (b.id !== target.batchId) return b;
    if (decision === 'approve_adjustment') {
      return {
        ...b,
        systemQty: target.observedQty,
        onHandQty: target.observedQty,
        lastCountedAt: timestamp,
        movements: [
          {
            id: `mov-${Date.now()}`,
            timestamp,
            type: 'Cycle Count' as const,
            deltaQty: target.deltaQty,
            actor,
            reference: target.caseNumber,
          },
          ...b.movements,
        ],
      };
    }
    if (decision === 'flag_false_positive') {
      return {
        ...b,
        onHandQty: b.systemQty,
        lastCountedAt: timestamp,
      };
    }
    return b;
  });

  const newAudit: AuditEvent = {
    id: `aud-${Date.now()}`,
    timestamp,
    actor,
    actionType: auditAction,
    entityLabel: `${target.caseNumber} · ${target.sku}`,
    siteId: target.siteId,
    deltaSummary:
      decision === 'flag_false_positive'
        ? '0 units ($0.00)'
        : `${target.deltaQty} units (-$${target.financialImpact.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })})`,
    authorizationCode: `AUTH-${Math.floor(1000 + (target.varianceRiskScore * 73) % 8999)}`,
    notes: cleanNote,
  };

  return {
    ...state,
    batches: nextBatches,
    investigations: nextInvestigations,
    auditEvents: [newAudit, ...state.auditEvents],
  };
}

export function applyBatchAdjustment(
  state: StockShieldState,
  batchId: string,
  newQty: number,
  reasonCode: string,
  note: string,
  actor = 'Sarah Mercer',
  timestamp = '2026-11-24T12:15:00Z'
): StockShieldState {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch || newQty < 0 || !Number.isFinite(newQty)) return state;

  const cleanQty = Math.round(newQty);
  const deltaQty = cleanQty - batch.onHandQty;

  const nextBatches = state.batches.map((b) => {
    if (b.id !== batchId) return b;
    return {
      ...b,
      onHandQty: cleanQty,
      lastCountedAt: timestamp,
      movements: [
        {
          id: `mov-${Date.now()}`,
          timestamp,
          type: 'Manual Override' as const,
          deltaQty,
          actor,
          reference: reasonCode,
        },
        ...b.movements,
      ],
    };
  });

  const financialDelta = Math.abs(cleanQty - batch.systemQty) * batch.unitCost;
  const newAudit: AuditEvent = {
    id: `aud-${Date.now()}`,
    timestamp,
    actor,
    actionType: 'Manual Stock Override',
    entityLabel: `${batch.sku} · ${batch.batchCode}`,
    siteId: batch.siteId,
    deltaSummary: `${deltaQty >= 0 ? '+' : ''}${deltaQty} units ($${financialDelta.toFixed(2)} variance)`,
    authorizationCode: reasonCode,
    notes: note.trim() || `Manual quantity update (${reasonCode}).`,
  };

  let nextInvestigations = state.investigations;
  const risk = assessVarianceRisk(
    batch.systemQty,
    cleanQty,
    batch.unitCost,
    reasonCode === 'UNVERIFIED_SHRINKAGE'
  );
  if (cleanQty !== batch.systemQty && (Math.abs(cleanQty - batch.systemQty) >= 5 || risk.score >= 55)) {
    const newCase: LossInvestigation = {
      id: `inv-${Date.now()}`,
      caseNumber: `CASE-2026-${8850 + state.investigations.length}`,
      batchId: batch.id,
      sku: batch.sku,
      productName: batch.productName,
      batchCode: batch.batchCode,
      siteId: batch.siteId,
      triggerType: cleanQty === 0 ? 'Zero-Stock Discrepancy' : 'Unauthorized Manual Override',
      varianceRiskScore: risk.score,
      varianceRiskLevel: risk.level,
      expectedQty: batch.systemQty,
      observedQty: cleanQty,
      deltaQty: cleanQty - batch.systemQty,
      financialImpact: Number(financialDelta.toFixed(2)),
      status: 'Open',
      detectedAt: timestamp,
      terminalOrStation: `${batch.aisleBin} · Manual Console`,
      assignedTo: actor,
      notes: '',
      timeline: [
        {
          id: `tl-${Date.now()}`,
          timestamp,
          title: `Manual Adjustment Variance (${reasonCode})`,
          detail: `On-hand adjusted to ${cleanQty} units vs ${batch.systemQty} system ledger.`,
          actor,
          kind: 'trigger',
        },
      ],
    };
    nextInvestigations = [newCase, ...state.investigations];
  }

  return {
    ...state,
    batches: nextBatches,
    investigations: nextInvestigations,
    auditEvents: [newAudit, ...state.auditEvents],
  };
}

export function applyExpiryAction(
  state: StockShieldState,
  batchId: string,
  action: ExpiryActionType,
  actor = 'Sarah Mercer',
  timestamp = '2026-11-24T12:20:00Z'
): StockShieldState {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) return state;

  let auditAction: AuditEvent['actionType'] = 'Batch Quarantined';
  let notes = '';

  const nextBatches = state.batches.map((b) => {
    if (b.id !== batchId) return b;
    if (action === 'quarantine') {
      auditAction = 'Batch Quarantined';
      notes = `Quarantined ${b.onHandQty} units from sellable stock due to expiry horizon.`;
      return {
        ...b,
        quarantined: true,
        movements: [
          {
            id: `mov-${Date.now()}`,
            timestamp,
            type: 'Quarantine' as const,
            deltaQty: 0,
            actor,
            reference: 'QRN-EXP',
          },
          ...b.movements,
        ],
      };
    }
    if (action === 'markdown_30') {
      auditAction = 'Clearance Markdown';
      notes = 'Applied 30% FEFO clearance markdown to accelerate depletion before expiry.';
      return {
        ...b,
        markdownPct: 30,
      };
    }
    auditAction = 'Transfer Scheduled';
    notes = 'Scheduled inter-facility FEFO transfer to high-velocity fulfillment hub.';
    return {
      ...b,
      transferScheduled: true,
    };
  });

  const newAudit: AuditEvent = {
    id: `aud-${Date.now()}`,
    timestamp,
    actor,
    actionType: auditAction,
    entityLabel: `${batch.sku} · ${batch.batchCode}`,
    siteId: batch.siteId,
    deltaSummary: `${batch.onHandQty} units impacted`,
    authorizationCode: `EXP-${Math.floor(1000 + (batch.onHandQty * 17) % 8999)}`,
    notes,
  };

  return {
    ...state,
    batches: nextBatches,
    auditEvents: [newAudit, ...state.auditEvents],
  };
}

export function applyCycleCountSubmission(
  state: StockShieldState,
  input: CycleCountInput,
  actor = 'Sarah Mercer',
  timestamp = '2026-11-24T12:30:00Z'
): {
  nextState: StockShieldState;
  flaggedCase: LossInvestigation | null;
} {
  const batch = state.batches.find((b) => b.id === input.batchId);
  if (!batch || input.countedQty < 0 || !Number.isFinite(input.countedQty)) {
    return { nextState: state, flaggedCase: null };
  }

  const counted = Math.round(input.countedQty);
  const { deltaQty, financialImpact } = calculateCycleCountVariance(
    batch.systemQty,
    counted,
    batch.unitCost
  );
  const risk = assessVarianceRisk(batch.systemQty, counted, batch.unitCost, false);

  const countRef = `CC-${88250 + state.auditEvents.length}`;
  const nextBatches = state.batches.map((b) => {
    if (b.id !== batch.id) return b;
    return {
      ...b,
      onHandQty: counted,
      lastCountedAt: timestamp,
      movements: [
        {
          id: `mov-${Date.now()}`,
          timestamp,
          type: 'Cycle Count' as const,
          deltaQty: counted - b.onHandQty,
          actor,
          reference: countRef,
        },
        ...b.movements,
      ],
    };
  });

  const auditEvent: AuditEvent = {
    id: `aud-${Date.now()}`,
    timestamp,
    actor,
    actionType: 'Cycle Count Submitted',
    entityLabel: `${batch.sku} · ${batch.batchCode}`,
    siteId: batch.siteId,
    deltaSummary:
      deltaQty === 0
        ? '0 units ($0.00)'
        : `${deltaQty > 0 ? '+' : ''}${deltaQty} units ($${financialImpact.toFixed(2)})`,
    authorizationCode: countRef,
    notes:
      input.notes.trim() ||
      (deltaQty === 0
        ? `Physical count verified (${counted} units).`
        : `Cycle count variance recorded (${counted} counted vs ${batch.systemQty} ledger).`),
  };

  let flaggedCase: LossInvestigation | null = null;
  let nextInvestigations = state.investigations;

  if (deltaQty !== 0 && (Math.abs(deltaQty) >= 3 || financialImpact >= 250)) {
    flaggedCase = {
      id: `inv-${Date.now()}`,
      caseNumber: `CASE-2026-${8850 + state.investigations.length}`,
      batchId: batch.id,
      sku: batch.sku,
      productName: batch.productName,
      batchCode: batch.batchCode,
      siteId: batch.siteId,
      triggerType:
        counted === 0 ? 'Zero-Stock Discrepancy' : 'Cycle Count Shrinkage',
      varianceRiskScore: risk.score,
      varianceRiskLevel: risk.level,
      expectedQty: batch.systemQty,
      observedQty: counted,
      deltaQty,
      financialImpact,
      status: 'Open',
      detectedAt: timestamp,
      terminalOrStation: `${batch.aisleBin} · Handheld Scanner`,
      assignedTo: actor,
      notes: input.notes.trim(),
      timeline: [
        {
          id: `tl-${Date.now()}-1`,
          timestamp,
          title: 'Cycle Count Discrepancy Logged',
          detail: `Counted ${counted} units against expected ${batch.systemQty} system ledger.`,
          actor,
          kind: 'trigger',
        },
        {
          id: `tl-${Date.now()}-2`,
          timestamp,
          title: `Variance Risk Scored ${risk.score}% (${risk.level})`,
          detail: `Financial exposure $${financialImpact.toFixed(2)} queued for audit review.`,
          actor: 'Anomaly Engine',
          kind: 'telemetry',
        },
      ],
    };
    nextInvestigations = [flaggedCase, ...state.investigations];
  }

  return {
    nextState: {
      ...state,
      batches: nextBatches,
      investigations: nextInvestigations,
      auditEvents: [auditEvent, ...state.auditEvents],
    },
    flaggedCase,
  };
}
