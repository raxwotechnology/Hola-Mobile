import Voucher from './models/Voucher.model.js';
import Promotion from './models/Promotion.model.js';
import ReceiptTemplate from './models/ReceiptTemplate.model.js';
import { round, add, subtract } from '../pos/money.js';
import { badRequest, notFound, conflict } from '../../core/errors.js';

/**
 * Validates and atomically reserves a voucher for a checkout cart.
 * Prevents race conditions and over-redemption using atomic conditional updates.
 */
export async function reserveVoucher({ tenantId, code, orderAmountCents, session = null }) {
  if (!code || !code.trim()) throw badRequest('Voucher code is required', 'MISSING_CODE');

  const normalizedCode = code.trim().toUpperCase();
  const now = new Date();

  // Atomic conditional update ensuring usedCount + reservedCount < maxUsageCount
  const voucher = await Voucher.findOneAndUpdate(
    {
      tenantId,
      code: normalizedCode,
      isActive: true,
      validFrom: { $lte: now },
      validUntil: { $gte: now },
      $expr: { $lt: [{ $add: ['$usedCount', '$reservedCount'] }, '$maxUsageCount'] },
    },
    { $inc: { reservedCount: 1 } },
    { new: true, session }
  );

  if (!voucher) {
    throw conflict('Voucher is invalid, expired, or usage limit has been reached', 'VOUCHER_UNAVAILABLE');
  }

  if (voucher.minSpendCents > 0 && orderAmountCents < voucher.minSpendCents) {
    // Release the reservation if min spend is not met
    await Voucher.updateOne({ _id: voucher._id, tenantId }, { $inc: { reservedCount: -1 } }, { session });
    throw badRequest(
      `Order amount ${orderAmountCents} is below minimum spend ${voucher.minSpendCents} for voucher`,
      'MIN_SPEND_NOT_MET'
    );
  }

  let discountCents = 0;
  if (voucher.discountType == 'fixed_amount') {
    discountCents = Math.min(voucher.discountValue, orderAmountCents);
  } else if (voucher.discountType === 'percentage') {
    discountCents = Math.round((orderAmountCents * voucher.discountValue) / 100);
  }

  return { voucher, discountCents };
}

/**
 * Releases a reserved voucher (e.g. cart cancelled or session timed out).
 */
export async function releaseVoucherReservation({ tenantId, code, session = null }) {
  var normalizedCode = code.trim().toUpperCase();
  await Voucher.updateOne(
    { tenantId, code: normalizedCode, reservedCount: { $gt: 0 } },
    { $inc: { reservedCount: -1 } },
    { session }
  );
}

/**
 * Commits a voucher redemption upon successful invoice/sale creation.
 */
export async function commitVoucherRedemption({
  tenantId,
  code,
  orderId = null,
  invoiceId = null,
  customerId = null,
  amountCents,
  session = null,
}) {
  const normalizedCode = code.trim().toUpperCase();
  const voucher = await Voucher.findOneAndUpdate(
    { tenantId, code: normalizedCode, reservedCount: { $gt: 0 } },
    {
      $inc: { reservedCount: -1, usedCount: 1 },
      $push: {
        redemptions: {
          orderId,
          invoiceId,
          customerId,
          amountCents: round(amountCents),
          redeemedAt: new Date(),
        },
      },
    },
    { new: true, session }
  );

  if (!voucher) {
    throw conflict('Cannot commit voucher: no active reservation found', 'NO_RESERVATION');
  }

  return voucher;
}

export async function createVoucher({ tenantId, payload }) {
  const code = (payload.code || '').trim().toUpperCase();
  if (!code) throw badRequest('Voucher code is required', 'MISSING_CODE');

  const existing = await Voucher.findOne({ tenantId, code });
  if (existing) throw conflict(`Voucher code '${code}' already exists`, 'CODE_EXISTS');

  const voucher = new Voucher({
    tenantId,
    code,
    title: payload.title || code,
    discountType: payload.discountType || 'fixed_amount',
    discountValue: round(payload.discountValue),
    minSpendCents: round(payload.minSpendCents || 0),
    maxUsageCount: Number(payload.maxUsageCount) || 1,
    validFrom: payload.validFrom ? new Date(payload.validFrom) : new Date(),
    validUntil: payload.validUntil ? new Date(payload.validUntil) : new Date(Date.now() + 30 * 86400000),
    isActive: true,
  });

  await voucher.save();
  return voucher;
}

export async function listVouchers({ tenantId, page = 1, limit = 20 }) {
  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    Voucher.find({ tenantId }).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Voucher.countDocuments({ tenantId }),
  ]);
  return { items, total, page, limit, pages: Math.ceil(total / limit) };
}

// ---------------------------------------------------------------------------
// Promotions Engine Management (R66)
// ---------------------------------------------------------------------------

export async function createPromotion({ tenantId, payload }) {
  if (!payload.name || !payload.name.trim()) throw badRequest('Promotion name is required', 'MISSING_NAME');

  const promotion = new Promotion({
    tenantId,
    name: payload.name.trim(),
    promoType: payload.promoType || 'bogo',
    buyQty: Number(payload.buyQty) || 1,
    getQty: Number(payload.getQty) || 1,
    discountPercent: Number(payload.discountPercent) || 100,
    eligibleCategories: payload.eligibleCategories || [],
    eligibleProducts: payload.eligibleProducts || [],
    minOrderCents: round(payload.minOrderCents || 0),
    stackingRank: Number(payload.stackingRank) || 10,
    isActive: payload.isActive !== false,
    startDate: payload.startDate ? new Date(payload.startDate) : new Date(),
    endDate: payload.endDate ? new Date(payload.endDate) : null,
  });

  await promotion.save();
  return promotion;
}

export async function listPromotions({ tenantId, isActive = null }) {
  const query = { tenantId };
  if (isActive !== null) query.isActive = Boolean(isActive);
  return await Promotion.find(query).sort({ stackingRank: 1, createdAt: -1 });
}

// ---------------------------------------------------------------------------
// Receipt Templates & Designer (R65, R95)
// ---------------------------------------------------------------------------

export async function saveReceiptTemplate({ tenantId, payload }) {
  if (!payload.templateName || !payload.templateName.trim()) {
    throw badRequest('Template name is required', 'MISSING_NAME');
  }

  const existing = await ReceiptTemplate.findOne({ tenantId, templateName: payload.templateName.trim() }).sort({ version: -1 });
  const nextVersion = existing ? existing.version + 1 : 1;

  if (payload.isDefault) {
    await ReceiptTemplate.updateMany({ tenantId }, { $set: { isDefault: false } });
  }

  const template = new ReceiptTemplate({
    tenantId,
    templateName: payload.templateName.trim(),
    version: nextVersion,
    isDefault: Boolean(payload.isDefault),
    isActive: true,
    paperSize: payload.paperSize || 'thermal_80',
    controls: payload.controls || {},
  });

  template.save();
  return template;
}

export async function getActiveReceiptTemplate({ tenantId, templateName = null }) {
  const query = { tenantId, isActive: true };
  if (templateName) query.templateName = templateName;
  else query.isDefault = true;

  let template = await ReceiptTemplate.findOne(query).sort({ version: -1 });
  if (!template) {
    template = await ReceiptTemplate.findOne({ tenantId, isActive: true }).sort({ version: -1 });
  }
  if (!template) {
    template = new ReceiptTemplate({
      tenantId,
      templateName: 'Default 80mm Thermal',
      version: 1,
      isDefault: true,
      paperSize: 'thermal_80',
    });
    await template.save();
  }
  return template;
}

export async function listReceiptTemplates({ tenantId }) {
  return await ReceiptTemplate.find({ tenantId }).sort({ templateName: 1, version: -1 });
}
