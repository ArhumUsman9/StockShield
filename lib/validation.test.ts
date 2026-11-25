import { describe, expect, it } from 'vitest';
import {
  approvalRequestSchema,
  movementSchema,
  orgSettingsSchema,
  productSchema,
} from './validation';

describe('StockShield Zod Validation Schemas', () => {
  it('validates product creation and rejects negative pricing', () => {
    const valid = productSchema.safeParse({
      sku: 'SKU-900',
      name: 'Insulin Cold Pack',
      unit_cost: 12.5,
      selling_price: 25,
      min_stock_level: 10,
    });
    expect(valid.success).toBe(true);

    const invalid = productSchema.safeParse({
      sku: 'S',
      name: 'Bad Item',
      unit_cost: -5,
      selling_price: 10,
      min_stock_level: 5,
    });
    expect(invalid.success).toBe(false);
  });

  it('rejects non-positive stock movement quantity and zero approval delta', () => {
    expect(
      movementSchema.safeParse({
        batch_id: 'batch-1',
        movement_type: 'sales_deduction',
        quantity: 0,
      }).success
    ).toBe(false);

    expect(
      approvalRequestSchema.safeParse({
        batch_id: 'batch-1',
        requested_delta: 0,
        reason_code: 'audit_fix',
      }).success
    ).toBe(false);
  });

  it('enforces descending expiry day thresholds in organization settings', () => {
    const ok = orgSettingsSchema.safeParse({
      name: 'Acme Pharma',
      safe_min_days: 91,
      upcoming_min_days: 61,
      warning_min_days: 31,
      critical_min_days: 1,
      workday_start_hour: 7,
      workday_end_hour: 20,
      large_reduction_threshold_pct: 20,
      notify_email_enabled: true,
      notify_sns_enabled: true,
    });
    expect(ok.success).toBe(true);

    const bad = orgSettingsSchema.safeParse({
      name: 'Acme Pharma',
      safe_min_days: 50,
      upcoming_min_days: 60,
      warning_min_days: 31,
      critical_min_days: 1,
      workday_start_hour: 7,
      workday_end_hour: 20,
      large_reduction_threshold_pct: 20,
      notify_email_enabled: true,
      notify_sns_enabled: true,
    });
    expect(bad.success).toBe(false);
  });
});
