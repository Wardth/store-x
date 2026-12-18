import { z } from 'zod';

import { isDemoMode } from '@/lib/demo/mode';
import { EMAIL_MAX_LENGTH, isValidEmail, normalizeEmail } from '@/lib/email';
import { normalizePhone } from '@/lib/phone';
import { PRODUCT_UNITS } from '@/lib/product-units';
import { sanitizeText } from '@/lib/utils';

/**
 * Row identifiers are UUIDs in Postgres, but DEMO_MODE seeds stable
 * slug-like IDs (`prd-semen-...`) so the schemas fall back to a non-empty
 * string check there. Server-only module: these schemas are only used by the
 * API routes.
 */
function idSchema(messageKey: string) {
  return isDemoMode() ? z.string().min(1, messageKey) : z.string().uuid(messageKey);
}

const fullNameSchema = z
  .string({ required_error: 'validation.nameMin' })
  .transform((value) => sanitizeText(value))
  .pipe(z.string().min(2, 'validation.nameMin').max(80, 'validation.nameMax'));

export const phoneInputSchema = z
  .string({ required_error: 'validation.phoneRequired' })
  .min(1, 'validation.phoneRequired')
  .transform((value) => normalizePhone(value))
  .refine((value): value is string => value !== null, { message: 'validation.phoneInvalid' });

export const emailInputSchema = z
  .string({ required_error: 'validation.emailRequired' })
  .transform((value) => normalizeEmail(value))
  .pipe(z.string().min(1, 'validation.emailRequired').max(EMAIL_MAX_LENGTH, 'validation.emailInvalid'))
  .refine((value) => isValidEmail(value), { message: 'validation.emailInvalid' });

/**
 * Name is required only when registering a new email; for an existing email the
 * stored profile name wins and the typed name is ignored, so the schema accepts an
 * empty/omitted name and `loginWithEmail` enforces the minimum on registration.
 */
const optionalFullNameSchema = z
  .string({ invalid_type_error: 'validation.nameMin' })
  .optional()
  .transform((value) => sanitizeText(value ?? ''))
  .pipe(z.string().max(80, 'validation.nameMax'));

export const requestEmailLoginSchema = z.object({
  fullName: optionalFullNameSchema,
  email: emailInputSchema,
});

export const requestOtpSchema = z.object({
  fullName: fullNameSchema,
  phone: phoneInputSchema,
});

export const verifyOtpSchema = z.object({
  phone: phoneInputSchema,
  code: z.string().regex(/^\d{6}$/, 'validation.otpInvalid'),
});

export const profileUpdateSchema = z.object({
  fullName: fullNameSchema,
});

export const addressSchema = z.object({
  label: z
    .string()
    .transform((value) => sanitizeText(value))
    .pipe(z.string().min(1, 'validation.required').max(40, 'validation.labelMax')),
  recipientName: fullNameSchema,
  phone: phoneInputSchema,
  province: z.string().transform(sanitizeText).pipe(z.string().min(1, 'validation.required').max(80)),
  city: z.string().transform(sanitizeText).pipe(z.string().min(1, 'validation.required').max(80)),
  district: z.string().transform(sanitizeText).pipe(z.string().min(1, 'validation.required').max(80)),
  postalCode: z.string().regex(/^\d{5}$/, 'validation.postalCodeInvalid'),
  detail: z
    .string()
    .transform((value) => sanitizeText(value))
    .pipe(z.string().min(10, 'validation.detailMin').max(300)),
  isDefault: z.boolean().optional().default(false),
});

export const addressUpdateSchema = addressSchema.partial().extend({
  id: idSchema('validation.required'),
});

export const cartItemSchema = z.object({
  productId: idSchema('errors.productNotFound'),
  /** Colour option; omitted/null for products without variants. */
  variantId: idSchema('errors.productNotFound').nullable().optional(),
  quantity: z.coerce.number().int().min(1, 'validation.quantityMin').max(999, 'validation.quantityMax'),
});

export const cartItemUpdateSchema = z.object({
  itemId: idSchema('validation.required'),
  quantity: z.coerce.number().int().min(1, 'validation.quantityMin').max(999, 'validation.quantityMax'),
});

export const cartItemRemoveSchema = z.object({
  itemId: idSchema('validation.required'),
});

const optionalPromoCodeSchema = z
  .string()
  .optional()
  .transform((value) => (value ? sanitizeText(value).toUpperCase() : undefined));

export const promoCodeSchema = z.object({
  code: z
    .string()
    .transform((value) => sanitizeText(value).toUpperCase())
    .pipe(z.string().min(3, 'validation.codeRequired').max(32, 'validation.codeRequired')),
  shippingVehicleId: idSchema('errors.shippingUnavailable').optional(),
});

/** Recalculates totals without requiring a promo code. */
export const checkoutQuoteSchema = z.object({
  promoCode: optionalPromoCodeSchema,
  shippingVehicleId: idSchema('errors.shippingUnavailable').optional(),
});

const deliveryDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.dateInvalid');

const deliveryTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'validation.timeInvalid');

export const checkoutSchema = z.object({
  addressId: idSchema('validation.addressRequired'),
  promoCode: optionalPromoCodeSchema,
  notes: z
    .string()
    .optional()
    .transform((value) => (value ? sanitizeText(value) : undefined))
    .pipe(z.string().max(500, 'validation.notesMax').optional()),
  shippingVehicleId: idSchema('errors.shippingUnavailable').optional(),
  deliveryDate: deliveryDateSchema.optional(),
  deliveryTime: deliveryTimeSchema.optional(),
});

/** Mirrors `public.next_order_number()`: BJ-YYYYMMDD-NNNN. */
export const orderNumberSchema = z.string().regex(/^BJ-\d{8}-\d{4}$/, 'errors.orderNotFound');

/* -------------------------------------------------------------------------- */
/* Owner panel                                                                */
/* -------------------------------------------------------------------------- */

const MAX_MONEY = 1_000_000_000_000;

const adminPriceSchema = z
  .number({ invalid_type_error: 'validation.priceInvalid' })
  .int('validation.priceInvalid')
  .min(0, 'validation.priceInvalid')
  .max(MAX_MONEY, 'validation.priceInvalid');

const adminUnitSchema = z.enum(PRODUCT_UNITS, {
  errorMap: () => ({ message: 'validation.unitInvalid' }),
});

const adminLowStockThresholdSchema = z
  .number({ invalid_type_error: 'validation.thresholdInvalid' })
  .int('validation.thresholdInvalid')
  .min(0, 'validation.thresholdInvalid')
  .max(1_000_000, 'validation.thresholdInvalid');

const adminMaterialTypeSchema = z
  .string()
  .transform((value) => sanitizeText(value))
  .pipe(z.string().max(60, 'validation.materialMax'))
  .nullable()
  .optional();

export const adminProductUpdateSchema = z
  .object({
    productId: idSchema('errors.productNotFound'),
    categoryId: idSchema('validation.required').optional(),
    /** Blank SKU keeps the stored value. */
    sku: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z
        .string()
        .transform((value) => sanitizeText(value).toUpperCase())
        .pipe(
          z
            .string()
            .min(2, 'validation.skuInvalid')
            .max(40, 'validation.skuInvalid')
            .regex(/^[A-Z0-9._-]+$/, 'validation.skuInvalid'),
        )
        .optional(),
    ),
    nameId: z
      .string()
      .transform((value) => sanitizeText(value))
      .pipe(z.string().min(3, 'validation.nameMin').max(120, 'validation.nameMax'))
      .optional(),
    nameEn: z
      .string()
      .transform((value) => sanitizeText(value))
      .pipe(z.string().min(3, 'validation.nameMin').max(120, 'validation.nameMax'))
      .optional(),
    descriptionId: z
      .string()
      .transform((value) => sanitizeText(value))
      .pipe(z.string().max(2000, 'validation.descriptionMax2000'))
      .nullable()
      .optional(),
    descriptionEn: z
      .string()
      .transform((value) => sanitizeText(value))
      .pipe(z.string().max(2000, 'validation.descriptionMax2000'))
      .nullable()
      .optional(),
    unit: adminUnitSchema.optional(),
    brand: z
      .string()
      .transform((value) => sanitizeText(value))
      .pipe(z.string().max(60, 'validation.brandMax'))
      .nullable()
      .optional(),
    price: adminPriceSchema.optional(),
    compareAtPrice: adminPriceSchema.nullable().optional(),
    costPrice: adminPriceSchema.nullable().optional(),
    stock: z
      .number({ invalid_type_error: 'validation.stockInvalid' })
      .int('validation.stockInvalid')
      .min(0, 'validation.stockInvalid')
      .max(1_000_000, 'validation.stockInvalid')
      .optional(),
    minOrder: z
      .number({ invalid_type_error: 'validation.minOrderInvalid' })
      .int('validation.minOrderInvalid')
      .min(1, 'validation.minOrderInvalid')
      .max(10_000, 'validation.minOrderInvalid')
      .optional(),
    lowStockThreshold: adminLowStockThresholdSchema.optional(),
    priceUnit: adminUnitSchema.nullable().optional(),
    stockUnit: adminUnitSchema.nullable().optional(),
    materialType: adminMaterialTypeSchema,
    isActive: z.boolean().optional(),
    isVisible: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.categoryId !== undefined ||
      data.sku !== undefined ||
      data.nameId !== undefined ||
      data.nameEn !== undefined ||
      data.descriptionId !== undefined ||
      data.descriptionEn !== undefined ||
      data.brand !== undefined ||
      data.unit !== undefined ||
      data.price !== undefined ||
      data.compareAtPrice !== undefined ||
      data.costPrice !== undefined ||
      data.stock !== undefined ||
      data.minOrder !== undefined ||
      data.lowStockThreshold !== undefined ||
      data.priceUnit !== undefined ||
      data.stockUnit !== undefined ||
      data.materialType !== undefined ||
      data.isActive !== undefined ||
      data.isVisible !== undefined ||
      data.isFeatured !== undefined,
    { message: 'validation.required' },
  );

const adminPromoCodeSchema = z
  .string({ required_error: 'validation.promoCodeInvalid' })
  .transform((value) => sanitizeText(value).toUpperCase())
  .pipe(
    z
      .string()
      .min(3, 'validation.promoCodeInvalid')
      .max(32, 'validation.promoCodeInvalid')
      .regex(/^[A-Z0-9_-]+$/, 'validation.promoCodeInvalid'),
  );

const promoDescriptionSchema = z
  .string()
  .transform((value) => sanitizeText(value))
  .pipe(z.string().max(200, 'validation.descriptionMax'))
  .optional();

const promoShape = {
  code: adminPromoCodeSchema,
  description: promoDescriptionSchema,
  discountType: z.enum(['percentage', 'fixed'], {
    errorMap: () => ({ message: 'validation.discountTypeInvalid' }),
  }),
  discountValue: z
    .number({ invalid_type_error: 'validation.promoValueInvalid' })
    .int('validation.promoValueInvalid')
    .min(1, 'validation.promoValueInvalid')
    .max(MAX_MONEY, 'validation.promoValueInvalid'),
  minTransaction: z
    .number({ invalid_type_error: 'validation.amountInvalid' })
    .int('validation.amountInvalid')
    .min(0, 'validation.amountInvalid')
    .max(MAX_MONEY, 'validation.amountInvalid')
    .optional(),
  maxDiscount: z
    .number({ invalid_type_error: 'validation.amountInvalid' })
    .int('validation.amountInvalid')
    .min(1, 'validation.amountInvalid')
    .max(MAX_MONEY, 'validation.amountInvalid')
    .nullable()
    .optional(),
  startsAt: z.string().datetime({ message: 'validation.dateInvalid' }),
  endsAt: z.string().datetime({ message: 'validation.dateInvalid' }),
  usageLimit: z.number().int().min(1).max(1_000_000).nullable().optional(),
  perUserLimit: z.number().int().min(1).max(1000).optional(),
  isActive: z.boolean().optional(),
};

type PromoShape = z.infer<z.ZodObject<typeof promoShape>>;

function refinePromoRules(data: Partial<PromoShape>, ctx: z.RefinementCtx): void {
  if (
    data.discountType === 'percentage' &&
    data.discountValue !== undefined &&
    data.discountValue > 100
  ) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discountValue'], message: 'admin.percentageMax' });
  }

  if (data.startsAt && data.endsAt) {
    const start = new Date(data.startsAt).getTime();
    const end = new Date(data.endsAt).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end <= start) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['endsAt'], message: 'admin.dateRangeInvalid' });
    }
  }
}

export const adminProductImageUploadSchema = z.object({
  productId: idSchema('errors.productNotFound'),
  isPrimary: z.boolean().optional().default(false),
});

export const adminProductImageUpdateSchema = z.object({
  productId: idSchema('errors.productNotFound'),
  imageId: idSchema('admin.imageNotFound'),
  isPrimary: z.literal(true),
});

export const adminProductImageDeleteSchema = z.object({
  productId: idSchema('errors.productNotFound'),
  imageId: idSchema('admin.imageNotFound'),
});

/* -------------------------------------------------------------------------- */
/* Owner panel: product creation + colour variants                            */
/* -------------------------------------------------------------------------- */

const adminSkuSchema = z
  .string({ required_error: 'validation.skuRequired' })
  .transform((value) => sanitizeText(value).toUpperCase())
  .pipe(
    z
      .string()
      .min(2, 'validation.skuInvalid')
      .max(40, 'validation.skuInvalid')
      .regex(/^[A-Z0-9._-]+$/, 'validation.skuInvalid'),
  );

/**
 * Empty SKU boxes are valid: the server generates the SKU automatically
 * (`src/lib/sku.ts`). `''`, whitespace and `null` all mean "auto".
 */
const optionalAdminSkuSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value ?? undefined),
  adminSkuSchema.optional(),
);

const adminProductNameSchema = z
  .string({ required_error: 'validation.nameMin' })
  .transform((value) => sanitizeText(value))
  .pipe(z.string().min(3, 'validation.nameMin').max(120, 'validation.nameMax'));

const adminLongTextSchema = z
  .string()
  .transform((value) => sanitizeText(value))
  .pipe(z.string().max(2000, 'validation.descriptionMax2000'))
  .nullable()
  .optional();

const adminStockSchema = z
  .number({ invalid_type_error: 'validation.stockInvalid' })
  .int('validation.stockInvalid')
  .min(0, 'validation.stockInvalid')
  .max(1_000_000, 'validation.stockInvalid');

const adminMinOrderSchema = z
  .number({ invalid_type_error: 'validation.minOrderInvalid' })
  .int('validation.minOrderInvalid')
  .min(1, 'validation.minOrderInvalid')
  .max(10_000, 'validation.minOrderInvalid');

export const adminProductCreateSchema = z
  .object({
    categoryId: idSchema('validation.required'),
    /** Optional: blank → server generates a unique SKU. */
    sku: optionalAdminSkuSchema,
    nameId: adminProductNameSchema,
    /** Owner forms are Indonesian-only: a missing English name mirrors the Indonesian one. */
    nameEn: adminProductNameSchema.optional(),
    descriptionId: adminLongTextSchema,
    descriptionEn: adminLongTextSchema,
    price: adminPriceSchema,
    compareAtPrice: adminPriceSchema.nullable().optional(),
    /** Optional purchase/cost price (owner only). */
    costPrice: adminPriceSchema.nullable().optional(),
    unit: adminUnitSchema,
    /** Optional labels; null inherits `unit`. */
    priceUnit: adminUnitSchema.nullable().optional(),
    stockUnit: adminUnitSchema.nullable().optional(),
    stock: adminStockSchema,
    minOrder: adminMinOrderSchema.optional().default(1),
    lowStockThreshold: adminLowStockThresholdSchema.optional().default(10),
    materialType: adminMaterialTypeSchema,
    brand: z
      .string()
      .transform((value) => sanitizeText(value))
      .pipe(z.string().max(60, 'validation.brandMax'))
      .nullable()
      .optional(),
    isActive: z.boolean().optional().default(true),
    isVisible: z.boolean().optional().default(true),
    isFeatured: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.compareAtPrice !== null && data.compareAtPrice !== undefined) {
      if (data.compareAtPrice < data.price) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['compareAtPrice'],
          message: 'admin.comparePriceInvalid',
        });
      }
    }
  });

const adminVariantShape = {
  nameId: z
    .string({ required_error: 'validation.variantNameRequired' })
    .transform((value) => sanitizeText(value))
    .pipe(z.string().min(1, 'validation.variantNameRequired').max(40, 'validation.variantNameMax')),
  /** Owner forms are Indonesian-only: a missing English name mirrors the Indonesian one. */
  nameEn: z
    .string()
    .transform((value) => sanitizeText(value))
    .pipe(z.string().min(1, 'validation.variantNameRequired').max(40, 'validation.variantNameMax'))
    .optional(),
  /** Optional: blank → server derives `<product sku>-<colour>`. */
  sku: optionalAdminSkuSchema,
  colorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'validation.colorInvalid')
    .nullable()
    .optional(),
  /** Null inherits `products.price`. */
  price: adminPriceSchema.nullable().optional(),
  /** Display-only strike-through price (0010). */
  comparePrice: adminPriceSchema.nullable().optional(),
  stock: adminStockSchema,
  /** Minimum purchase quantity for this variant (0010). */
  minOrder: adminMinOrderSchema.optional(),
  /** Optional variant description (0010). */
  description: adminLongTextSchema,
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
};

export const adminVariantCreateSchema = z.object({
  productId: idSchema('errors.productNotFound'),
  ...adminVariantShape,
});

/**
 * Single-request product creation: main product + every variant in one payload.
 * Images travel in the same multipart request, so the whole product is stored
 * atomically (see createAdminProductBundle in admin.service.ts).
 */
export const adminProductBundleSchema = z.object({
  product: adminProductCreateSchema,
  variants: z.array(z.object(adminVariantShape)).max(40).optional().default([]),
});

/** Owner form: inline category creation (`POST /api/admin/categories`). */
export const adminCategoryCreateSchema = z.object({
  name: z
    .string({ required_error: 'validation.categoryNameRequired' })
    .transform((value) => sanitizeText(value))
    .pipe(
      z
        .string()
        .min(1, 'validation.categoryNameRequired')
        .max(60, 'validation.categoryNameMax'),
    ),
});

export const adminVariantUpdateSchema = z
  .object(adminVariantShape)
  .partial()
  .extend({ variantId: idSchema('admin.variantNotFound') })
  .refine(
    (data) =>
      data.nameId !== undefined ||
      data.nameEn !== undefined ||
      data.sku !== undefined ||
      data.colorHex !== undefined ||
      data.price !== undefined ||
      data.comparePrice !== undefined ||
      data.stock !== undefined ||
      data.minOrder !== undefined ||
      data.description !== undefined ||
      data.sortOrder !== undefined ||
      data.isActive !== undefined,
    { message: 'validation.required' },
  );

export const adminVariantDeleteSchema = z.object({
  variantId: idSchema('admin.variantNotFound'),
});

export const adminVariantImageUploadSchema = z.object({
  variantId: idSchema('admin.variantNotFound'),
  isPrimary: z.boolean().optional().default(false),
});

export const adminVariantImageUpdateSchema = z.object({
  variantId: idSchema('admin.variantNotFound'),
  imageId: idSchema('admin.imageNotFound'),
  isPrimary: z.literal(true),
});

export const adminVariantImageDeleteSchema = z.object({
  variantId: idSchema('admin.variantNotFound'),
  imageId: idSchema('admin.imageNotFound'),
});

export const adminPromoCreateSchema = z.object(promoShape).superRefine(refinePromoRules);

export const adminPromoUpdateSchema = z
  .object(promoShape)
  .partial()
  .extend({ promoId: idSchema('errors.notFound') })
  .superRefine(refinePromoRules);

const shippingNameSchema = z
  .string()
  .transform((value) => sanitizeText(value))
  .pipe(z.string().min(1, 'validation.required').max(60, 'validation.descriptionMax'));

const shippingDescriptionSchema = z
  .string()
  .transform((value) => sanitizeText(value))
  .pipe(z.string().max(160, 'validation.descriptionMax'))
  .nullable()
  .optional();

const adminShippingVehicleShape = {
  nameId: shippingNameSchema,
  nameEn: shippingNameSchema,
  descriptionId: shippingDescriptionSchema,
  descriptionEn: shippingDescriptionSchema,
  fee: adminPriceSchema,
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
};

export const adminShippingVehicleCreateSchema = z.object(adminShippingVehicleShape);

export const adminShippingVehicleUpdateSchema = z
  .object(adminShippingVehicleShape)
  .partial()
  .extend({ vehicleId: idSchema('errors.notFound') })
  .refine(
    (data) =>
      data.nameId !== undefined ||
      data.nameEn !== undefined ||
      data.descriptionId !== undefined ||
      data.descriptionEn !== undefined ||
      data.fee !== undefined ||
      data.sortOrder !== undefined ||
      data.isActive !== undefined,
    { message: 'validation.required' },
  );

export const adminDeliverySettingsSchema = z.object({
  isEnabled: z.boolean(),
});

export const adminDeliverySlotCreateSchema = z.object({
  time: deliveryTimeSchema,
});

export const adminDeliverySlotUpdateSchema = z
  .object({
    slotId: idSchema('errors.notFound'),
    time: deliveryTimeSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => data.time !== undefined || data.isActive !== undefined, {
    message: 'validation.required',
  });

export const adminDeliverySlotDeleteSchema = z.object({
  slotId: idSchema('errors.notFound'),
});

export type RequestEmailLoginInput = z.infer<typeof requestEmailLoginSchema>;
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type AddressInput = z.infer<typeof addressSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type AdminDeliverySlotCreateInput = z.infer<typeof adminDeliverySlotCreateSchema>;
export type AdminDeliverySlotUpdateInput = z.infer<typeof adminDeliverySlotUpdateSchema>;
