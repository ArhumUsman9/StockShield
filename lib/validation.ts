import { z } from 'zod';

export const bootstrapSchema = z.object({
  organization_name: z.string().trim().min(2, 'Organization name must be at least 2 characters.'),
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters.'),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  load_sample_data: z.boolean(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const registerSchema = z.object({
  organization_name: z.string().trim().min(2, 'Organization name is required.'),
  full_name: z.string().trim().min(2, 'Full name is required.'),
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  load_sample_data: z.boolean(),
});

export const productSchema = z.object({
  sku: z.string().trim().min(2, 'SKU must be at least 2 characters.'),
  barcode: z.string().trim().optional().default(''),
  name: z.string().trim().min(2, 'Product name is required.'),
  description: z.string().trim().optional().default(''),
  category_id: z.string().optional().default(''),
  supplier_id: z.string().optional().default(''),
  unit_cost: z.coerce.number().min(0, 'Unit cost cannot be negative.'),
  selling_price: z.coerce.number().min(0, 'Selling price cannot be negative.'),
  min_stock_level: z.coerce.number().int().min(0, 'Min stock level cannot be negative.'),
});

export const batchSchema = z.object({
  product_id: z.string().min(1, 'Select a product.'),
  store_id: z.string().min(1, 'Select a facility.'),
  supplier_id: z.string().optional().default(''),
  batch_number: z.string().trim().min(2, 'Batch number is required.'),
  aisle_bin: z.string().trim().min(1, 'Aisle / bin is required.'),
  expiry_date: z.string().min(1, 'Expiry date is required.'),
  purchase_price: z.coerce.number().min(0, 'Purchase price must be >= 0.'),
  selling_price: z.coerce.number().min(0, 'Selling price must be >= 0.'),
  initial_qty: z.coerce.number().int().min(0, 'Initial quantity cannot be negative.'),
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
  quantity: z.coerce.number().int().positive('Quantity must be greater than 0.'),
  adjustment_direction: z.enum(['increase', 'decrease']).optional(),
  reason_code: z.string().trim().optional().default(''),
  notes: z.string().trim().optional().default(''),
  reference_no: z.string().trim().optional().default(''),
});

export const transferSchema = z.object({
  source_batch_id: z.string().min(1, 'Select source batch.'),
  destination_store_id: z.string().min(1, 'Select destination facility.'),
  quantity: z.coerce.number().int().positive('Transfer quantity must be > 0.'),
  notes: z.string().trim().optional().default(''),
});

export const approvalRequestSchema = z.object({
  batch_id: z.string().min(1, 'Select a batch.'),
  requested_delta: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'Requested delta cannot be zero.'),
  reason_code: z.string().trim().min(2, 'Reason code is required.'),
  notes: z.string().trim().optional().default(''),
});

export const orgSettingsSchema = z
  .object({
    name: z.string().trim().min(2, 'Organization name is required.'),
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
  );

export const storeCreateSchema = z.object({
  code: z.string().trim().min(2, 'Store code is required.').max(24),
  name: z.string().trim().min(2, 'Store name is required.'),
  region: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
});

export const userCreateSchema = z.object({
  email: z.string().trim().email('Valid email required.'),
  full_name: z.string().trim().min(2, 'Full name required.'),
  password: z.string().min(8, 'Password must be >= 8 characters.'),
  role: z.enum(['super_admin', 'manager', 'inventory_staff', 'auditor']),
  store_id: z.string().optional().default(''),
});
