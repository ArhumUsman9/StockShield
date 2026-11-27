import { describe, expect, it } from 'vitest';
import {
  approvalRequestSchema,
  movementSchema,
  orgSettingsSchema,
  productSchema,
  sanitizeSearchInput,
  storeCreateSchema,
  strongPasswordSchema,
} from './validation';

describe('StockShield Zod Validation Schemas', () => {
  it('validates product creation and rejects negative/overflow pricing and unsafe SKUs', () => {
    const valid = productSchema.safeParse({
      sku: 'SKU-900',
      name: 'Insulin Cold Pack',
      unit_cost: 12.5,
      selling_price: 25,
      min_stock_level: 10,
    });
    expect(valid.success).toBe(true);

    const invalid = productSchema.safeParse({
      sku: 'BAD SKU!',
      name: 'Bad Item',
      unit_cost: -5,
      selling_price: 10,
      min_stock_level: 5,
    });
    expect(invalid.success).toBe(false);

    const overflow = productSchema.safeParse({
      sku: 'SKU-901',
      name: 'Overflow Item',
      unit_cost: 100_000_000,
      selling_price: 10,
      min_stock_level: 5,
    });
    expect(overflow.success).toBe(false);
  });

  it('rejects non-positive/overflow stock movement quantity and zero approval delta', () => {
    expect(
      movementSchema.safeParse({
        batch_id: 'batch-1',
        movement_type: 'sales_deduction',
        quantity: 0,
      }).success
    ).toBe(false);

    expect(
      movementSchema.safeParse({
        batch_id: 'batch-1',
        movement_type: 'sales_deduction',
        quantity: 5_000_000,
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

  it('enforces descending expiry day thresholds and valid workday window in org settings', () => {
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
      workday_start_hour: 20,
      workday_end_hour: 7,
      large_reduction_threshold_pct: 20,
      notify_email_enabled: true,
      notify_sns_enabled: true,
    });
    expect(bad.success).toBe(false);
  });

  it('enforces strong passwords, store codes, and control-char search sanitization', () => {
    expect(strongPasswordSchema.safeParse('weak').success).toBe(false);
    expect(strongPasswordSchema.safeParse('alllowercase1').success).toBe(false);
    expect(strongPasswordSchema.safeParse('NoDigitsHere').success).toBe(false);
    expect(strongPasswordSchema.safeParse('StrongPass#2026').success).toBe(true);

    expect(storeCreateSchema.safeParse({ code: 'BAD CODE!', name: 'Vault' }).success).toBe(false);
    expect(storeCreateSchema.safeParse({ code: 'ST-09', name: 'Vault' }).success).toBe(true);

    const cleaned = sanitizeSearchInput('  \x00insulin\x07  ' + 'a'.repeat(200));
    expect(cleaned.length).toBe(120);
    expect(cleaned.startsWith('insulin')).toBe(true);
  });
});
