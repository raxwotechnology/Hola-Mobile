import { CommerceConfig } from '../models/CommerceConfig.model.js';
import { round } from '../money.js';
import { badRequest } from '../../../core/errors.js';

export async function getActiveCommerceConfig({ tenantId }) {
  let config = await CommerceConfig.findOne({ tenantId, isActive: true }).sort({ version: -1 });
  if (!config) {
    // Provide default baseline configuration
    config = new CommerceConfig({
      tenantId,
      version: 1,
      isActive: true,
      currency: 'LKR',
      deliveryFeeCents: 35_000, // Rs 350
      cardFeeBps: 300, // 3%
      kokoFeeBps: 600, // 6%
    });
    await config.save();
  }
  return config;
}

export async function updateCommerceConfig({ tenantId, payload, actorId }) {
  const current = getActiveCommerceConfig({ tenantId });

  // Validate inputs strictly
  if (payload.cardFeeBps != null && (payload.cardFeeBps < 0 || payload.cardFeeBps > 5000)) {
    throw badRequest('Card fee rate must be between 0 and 50% (5000 bps)', 'INVALID_FEE_RATE');
  }
  if (payload.kokoFeeBps != null && (payload.kokoFeeBps < 0 || payload.kokoFeeBps > 5000)) {
    throw badRequest('Koko fee rate must be between 0 and 50% (5000 bps)', 'INVALID_FEE_RATE');
  }
  if (payload.cashierDiscountLimitPercent != null && (payload.cashierDiscountLimitPercent < 0 || payload.cashierDiscountLimitPercent > 100)) {
    throw badRequest('Cashier discount limit must be between 0 and 100%', 'INVALID_DISCOUNT_LIMIT');
  }

  // Deactivate current version
  await CommerceConfig.updateMany({ tenantId }, { $set: { isActive: false } });

  try {
    const nextVersion = (current.version || 1) + 1;
    const newConfig = new CommerceConfig({
      tenantId,
      version: nextVersion,
      currency: payload.currency || current.currency,
      exchangeRate: payload.exchangeRate ?? current.exchangeRate,
      taxRateBps: payload.taxRateBps ?? current.taxRateBps,
      freeDeliveryThresholdCents: payload.freeDeliveryThresholdCents != null
        ? round(payload.freeDeliveryThresholdCents)
        : current.freeDeliveryThresholdCents,
      deliveryFeeCents: payload.deliveryFeeCents != null
        ? round(payload.deliveryFeeCents)
        : current.deliveryFeeCents,
      cardFeeBps: payload.cardFeeBps ?? current.cardFeeBps,
      kokoFeeBps: payload.kokoFeeBps ?? current.kokoFeeBps,
      cashierDiscountLimitPercent: payload.cashierDiscountLimitPercent ?? current.cashierDiscountLimitPercent,
      managerDiscountLimitPercent: payload.managerDiscountLimitPercent ?? current.managerDiscountLimitPercent,
      loyaltyEarnRateBps: payload.loyaltyEarnRateBps ?? current.loyaltyEarnRateBps,
      loyaltyRedemptionValueCents: payload.loyaltyRedemptionValueCents ?? current.loyaltyRedemptionValueCents,
      isActive: true,
      updatedBy: actorId,
    });

    await newConfig.save();
    return newConfig;
  } catch (err) {
    // Failure rollback: re-activate the previous configuration
    await CommerceConfig.updateOne({ _id: current._id, tenantId }, { $set: { isActive: true } });
    throw err;
  }
}

export async function listConfigHistory({ tenantId }) {
  return await CommerceConfig.find({ tenantId }).sort({ version: -1 });
}
