import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_STOCKSHIELD_STATE, REFERENCE_DATE_ISO } from './seed-data';
import {
  applyBatchAdjustment,
  applyCycleCountSubmission,
  applyExpiryAction,
  applyInvestigationDecision,
  assessVarianceRisk,
  calculateCycleCountVariance,
  classifyExpiryBucket,
  computeDashboardMetrics,
  filterInventoryBatches,
} from './inventory-engine';

test('classifyExpiryBucket distinguishes expired, 1-15d, 16-30d, and quarantined batches', () => {
  assert.equal(classifyExpiryBucket('2026-11-18', REFERENCE_DATE_ISO, false), 'expired');
  assert.equal(classifyExpiryBucket('2026-12-06', REFERENCE_DATE_ISO, false), 'critical_15');
  assert.equal(classifyExpiryBucket('2026-12-18', REFERENCE_DATE_ISO, false), 'warning_30');
  assert.equal(classifyExpiryBucket('2027-07-19', REFERENCE_DATE_ISO, false), 'optimal');
  assert.equal(classifyExpiryBucket('2026-11-18', REFERENCE_DATE_ISO, true), 'quarantined');
});

test('calculateCycleCountVariance and assessVarianceRisk compute exact financial impact and risk', () => {
  const variance = calculateCycleCountVariance(180, 138, 68.5);
  assert.equal(variance.deltaQty, -42);
  assert.equal(variance.financialImpact, 2877);

  const highRisk = assessVarianceRisk(180, 138, 68.5, true);
  assert.equal(highRisk.level, 'Critical');
  assert.ok(highRisk.score >= 88);

  const exactMatch = assessVarianceRisk(100, 100, 50, false);
  assert.equal(exactMatch.level, 'Low');
});

test('applyInvestigationDecision resolves open case and reconciles ledger on Approve Adjustment', () => {
  const before = computeDashboardMetrics(
    INITIAL_STOCKSHIELD_STATE.batches,
    INITIAL_STOCKSHIELD_STATE.investigations,
    REFERENCE_DATE_ISO
  );

  const next = applyInvestigationDecision(
    INITIAL_STOCKSHIELD_STATE,
    'inv-501',
    'approve_adjustment',
    'Confirmed cold-chain salvage write-off.',
    'Sarah Mercer'
  );

  const resolvedCase = next.investigations.find((i) => i.id === 'inv-501');
  assert.equal(resolvedCase?.status, 'Resolved');

  const updatedBatch = next.batches.find((b) => b.id === 'bat-101');
  assert.equal(updatedBatch?.systemQty, 138);
  assert.equal(updatedBatch?.onHandQty, 138);

  const after = computeDashboardMetrics(
    next.batches,
    next.investigations,
    REFERENCE_DATE_ISO
  );
  assert.equal(after.openInvestigationsCount, before.openInvestigationsCount - 1);
  assert.ok(after.unresolvedExposureValue < before.unresolvedExposureValue);
});

test('applyCycleCountSubmission auto-flags loss investigation when physical count falls short', () => {
  const { nextState, flaggedCase } = applyCycleCountSubmission(
    INITIAL_STOCKSHIELD_STATE,
    {
      batchId: 'bat-107',
      countedQty: 115,
      notes: 'Missing 25 battery modules on cage top shelf.',
    },
    'Sarah Mercer'
  );

  assert.ok(flaggedCase !== null);
  assert.equal(flaggedCase?.deltaQty, -25);
  assert.equal(flaggedCase?.financialImpact, 4875);
  assert.equal(
    nextState.investigations.length,
    INITIAL_STOCKSHIELD_STATE.investigations.length + 1
  );
  assert.equal(
    nextState.auditEvents[0]?.actionType,
    'Cycle Count Submitted'
  );
});

test('applyBatchAdjustment and applyExpiryAction update stock, quarantine, and audit trail', () => {
  const adjusted = applyBatchAdjustment(
    INITIAL_STOCKSHIELD_STATE,
    'bat-104',
    295,
    'DAMAGE_WRITE_OFF',
    '15 suture kits water-damaged.'
  );
  const bat104 = adjusted.batches.find((b) => b.id === 'bat-104');
  assert.equal(bat104?.onHandQty, 295);
  assert.equal(adjusted.auditEvents[0]?.actionType, 'Manual Stock Override');

  const quarantined = applyExpiryAction(adjusted, 'bat-102', 'quarantine');
  const bat102 = quarantined.batches.find((b) => b.id === 'bat-102');
  assert.equal(bat102?.quarantined, true);
  assert.equal(quarantined.auditEvents[0]?.actionType, 'Batch Quarantined');

  const expiredUnquarantined = filterInventoryBatches(
    quarantined.batches,
    { tab: 'expired' },
    REFERENCE_DATE_ISO
  );
  assert.equal(expiredUnquarantined.some((b) => b.id === 'bat-102'), false);
});
