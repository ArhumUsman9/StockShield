import { z } from 'zod';

const MAX_QTY = 1_000_000;
const MAX_MONEY = 10_000_000;

const SKU_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const BARCODE_REGEX = /^[A-Za-z0-9._-]{2,64}$/;
const STORE_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{1,23}$/;
const BATCH_NUM_REGEX = /^[A-Za-z0-9][A-Za-z0-9._/-]{1,79}$/;
const AISLE_BIN_REGEX = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$/;

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must not exceed 128 characters.')
  .refine((val) => /[A-Z]/.test(val), 'Password must contain at least one uppercase letter.')
  .refine((val) => /[a-z]/.test(val), 'Password must contain at least one lowercase letter.')
  .refine((val) => /[0-9]/.test(val), 'Password must contain at least one number.');

export function sanitizeSearchInput(query: string): string {
  return query.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 120);
}

export const bootstrapSchema = z.object({
  organization_name: z.string().trim().min(2, 'Organization name must be at least 2 characters.').max(160),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.').max(160),
  email: z.string().trim().email('Enter a valid email address.').max(255),
  password: strongPasswordSchema,
  load_sample_data: z.boolean(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(255),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const registerSchema = z.object({
  organization_name: z.string().trim().min(2, 'Organization name is required.').max(160),
  full_name: z.string().trim().min(2, 'Full name is required.').max(160),
  email: z.string().trim().email('Enter a valid email address.').max(255),
  password: strongPasswordSchema,
  load_sample_data: z.boolean(),
});

export const productSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, 'SKU must be at least 2 characters.')
    .max(64)
    .regex(SKU_REGEX, 'SKU may only use A-Z, 0-9, ".", "_", and "-".'),
  barcode: z
    .string()
    .trim()
    .max(64)
    .refine((v) => v === '' || BARCODE_REGEX.test(v), 'Invalid barcode format.')
    .optional()
    .default(''),
  name: z.string().trim().min(2, 'Product name is required.').max(200),
  description: z.string().trim().max(2000).optional().default(''),
  category_id: z.string().optional().default(''),
  supplier_id: z.string().optional().default(''),
  unit_cost: z.coerce.number().min(0, 'Unit cost cannot be negative.').max(MAX_MONEY, 'Unit cost exceeds limit.'),
  selling_price: z.coerce.number().min(0, 'Selling price cannot be negative.').max(MAX_MONEY, 'Selling price exceeds limit.'),
  min_stock_level: z.coerce.number().int().min(0, 'Min stock level cannot be negative.').max(MAX_QTY),
});

export const batchSchema = z.object({
  product_id: z.string().min(1, 'Select a product.'),
  store_id: z.string().min(1, 'Select a facility.'),
  supplier_id: z.string().optional().default(''),
  batch_number: z
    .string()
    .trim()
    .min(2, 'Batch number is required.')
    .max(80)
    .regex(BATCH_NUM_REGEX, 'Batch number contains invalid characters.'),
  aisle_bin: z
    .string()
    .trim()
    .min(1, 'Aisle / bin is required.')
    .max(40)
    .regex(AISLE_BIN_REGEX, 'Aisle / bin contains invalid characters.'),
  expiry_date: z.string().min(1, 'Expiry date is required.'),
  purchase_price: z.coerce.number().min(0, 'Purchase price must be >= 0.').max(MAX_MONEY),
  selling_price: z.coerce.number().min(0, 'Selling price must be >= 0.').max(MAX_MONEY),
  initial_qty: z.coerce.number().int().min(0, 'Initial quantity cannot be negative.').max(MAX_QTY),
});

export const movementSchema = z.object({
  batch_id: z.string().min(1, 'Select a batch.'),
  movement_type: z.enum([
    'stock_in',
    'stock_out',
    'sales_deduction',
    'return',
    'damaged',
    'manual_adjustment',
  ]),
  quantity: z.coerce.number().int().positive('Quantity must be greater than 0.').max(MAX_QTY, 'Quantity exceeds limit.'),
  adjustment_direction: z.enum(['increase', 'decrease']).optional(),
  reason_code: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
  reference_no: z.string().trim().max(80).optional().default(''),
});

export const transferSchema = z.object({
  source_batch_id: z.string().min(1, 'Select source batch.'),
  destination_store_id: z.string().min(1, 'Select destination facility.'),
  quantity: z.coerce.number().int().positive('Transfer quantity must be > 0.').max(MAX_QTY),
  notes: z.string().trim().max(500).optional().default(''),
});

export const approvalRequestSchema = z.object({
  batch_id: z.string().min(1, 'Select a batch.'),
  requested_delta: z.coerce
    .number()
    .int()
    .min(-MAX_QTY)
    .max(MAX_QTY)
    .refine((n) => n !== 0, 'Requested delta cannot be zero.'),
  reason_code: z.string().trim().min(2, 'Reason code is required.').max(80),
  notes: z.string().trim().max(500).optional().default(''),
});

export const orgSettingsSchema = z
  .object({
    name: z.string().trim().min(2, 'Organization name is required.').max(160),
    safe_min_days: z.coerce.number().int().min(30).max(365),
    upcoming_min_days: z.coerce.number().int().min(15).max(180),
    warning_min_days: z.coerce.number().int().min(7).max(90),
    critical_min_days: z.coerce.number().int().min(1).max(30),
    workday_start_hour: z.coerce.number().int().min(0).max(23),
    workday_end_hour: z.coerce.number().int().min(1).max(23),
    large_reduction_threshold_pct: z.coerce.number().int().min(5).max(90),
    notify_email_enabled: z.boolean(),
    notify_sns_enabled: z.boolean(),
  })
  .refine(
    (d) =>
      d.safe_min_days > d.upcoming_min_days &&
      d.upcoming_min_days > d.warning_min_days &&
      d.warning_min_days > d.critical_min_days,
    {
      message: 'Expiry day thresholds must strictly descend (Safe > Upcoming > Warning > Critical).',
      path: ['safe_min_days'],
    }
  )
  .refine((d) => d.workday_end_hour > d.workday_start_hour, {
    message: 'Workday end hour must be after workday start hour.',
    path: ['workday_end_hour'],
  });

export const storeCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Store code is required.')
    .max(24)
    .regex(STORE_CODE_REGEX, 'Store code must be alphanumeric with hyphens or underscores.'),
  name: z.string().trim().min(2, 'Store name is required.').max(160),
  region: z.string().trim().max(120).optional().default(''),
  address: z.string().trim().max(255).optional().default(''),
});

export const userCreateSchema = z.object({
  email: z.string().trim().email('Valid email required.').max(255),
  full_name: z.string().trim().min(2, 'Full name required.').max(160),
  password: strongPasswordSchema,
  role: z.enum(['super_admin', 'manager', 'inventory_staff', 'auditor', 'guest']),
  store_id: z.string().optional().default(''),
});
