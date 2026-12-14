import CommissionRule from '../CommissionRule.model.js';
import CommissionEntry from '../CommissionEntry.model.js';
import { round } from '../../pos/money.js';
import { runWithContext } from '../../../core/tenantContext.js';

/**
 * R17 & R94 Commission & Orders Adapter (Mohomad's Sales/Order Integration):
 * Thin adapter interfacing with sales & refunds to calculate commission
 * and apply automated clawbacks upon refund/void.
 */

/**
 * Find the most specific active commission rule for a user.
 */
export async function getApplicableCommissionRule({ tenantId, userId, roleId = null, branchId = null }) {
  const now = new Date();
  const query = {
    tenantId,
    isActive: true,
    effectiveFrom: { $lte: now },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: now } }],
  };

  const rules = await CommissionRule.find(query).sort({ createdAt: -1 });
  if (!rules || rules.length === 0) return null;

  // 1. User specific rule
  const userRule = rules.find((r) => r.applicableUsers?.some((u) => u.toString() === userId?.toString()));
  if (userRule) return userRule;

  // 2. Role specific rule
  if (roleId) {
    const roleRule = rules.find((r) => r.applicableRoles.some((ro) => ro.toString() === roleId?.toString()));
    if (roleRule) return roleRule;
  }

  // 3. Branch or global default rule
  const branchRule = rules.find((r) => r.branchId && r.branchId.toString() === branchId?.toString());
  if (branchRule) return branchRule;

  const defaultRule = rules.find((r) => !r.branchId && (!r.applicableUsers || r.applicableUsers.length === 0) && (!r.applicableRoles || r.applicableRoles.length === 0));
  return defaultRule || rules[0];
}

/**
 * Calculate and record commission for a completed invoice.
 * Strictly idempotent using sourceEventId: 'INV_COMM_<invoiceId>'.
 */
export async function processInvoiceCommission({
  tenantId,
  invoiceId,
  salespersonId,
  lines = [],
  branchId = null,
  roleId = null,
  session = null,
}) {
  return await runWithContext({ tenantId }, async () => {
    if (!salespersonId || !invoiceId) return null;

    const sourceEventId = `INV_COMM_${invoiceId}`;

    // Check idempotency first
    const existing = await CommissionEntry.findOne({ tenantId, sourceEventId }).session(session);
    if (existing) {
      return existing;
    }

    const rule = await getApplicableCommissionRule({ tenantId, userId: salespersonId, roleId, branchId });

    console.log('DEBUG', rule);
    if (!rule) {
      return null;
    }

    let commissionCents = 0;

    if (rule.ruleType === 'percent_of_profit') {
      let totalProfitCents = 0;
      for (const line of lines) {
        const lineTotal = line.lineTotalCents || (line.unitPriceCents * (line.qty || 1));
        const costTotal = (line.costPriceCents || 0) * (line.qty || 1);
        const profit = Math.max(0, lineTotal - costTotal);
        totalProfitCents += profit;
      }
      commissionCents = round((totalProfitCents * (rule.ratePercent || 0)) / 100);
    } else if (rule.ruleType === 'flat_per_item') {
      const totalQty = lines.reduce((sum, line) => sum + (line.qty || 1), 0);
      commissionCents = round(totalQty * (rule.flatAmountCents || 0));
    } else if (rule.ruleType === 'tiered_volume') {
      const totalRevenueCents = lines.reduce((sum, line) => sum + (line.lineTotalCents || 0), 0);
      const matchedTier = rule.tiers?.find((t) => {
        if (totalRevenueCents < t.minVolume) return false;
        if (t.maxVolume != null && totalRevenueCents > t.maxVolume) return false;
        return true;
      });
      const rate = matchedTier ? matchedTier.ratePercent : (rule.ratePercent || 0);
      commissionCents = round((totalRevenueCents * rate) / 100);
    }

    if (commissionCents <= 0) return null;

    const entry = new CommissionEntry({
      tenantId,
      userId: salespersonId,
      ruleId: rule._id,
      ruleType: rule.ruleType,
      sourceType: 'invoice',
      sourceId: invoiceId.toString(),
      sourceEventId,
      amountCents: commissionCents,
      status: 'pending',
      notes: `Earned via rule: ${rule.name}`,
    });

    try {
      await entry.save({ session });
      return entry;
    } catch (err) {
      if (err.code === 11000) {
        return await CommissionEntry.findOne({ tenantId, sourceEventId }).session(session);
      }
      throw err;
    }
  });
}

/**
 * Clawback commission when an invoice is refunded or voided.
 * Creates an offsetting negative commission entry idempotent on sourceEventId: 'REFUND_CLAW_<invoiceId>'.
 */
export async function processInvoiceRefundClawback({
  tenantId,
  invoiceId,
  reason = 'Invoice refunded / voided',
  session = null,
}) {
  return await runWithContext({ tenantId }, async () => {
    if (!invoiceId) return null;

    const sourceEventId = `REFUND_CLAW_${invoiceId}`;

    // Check if clawback was already recorded
    const existingClawback = await CommissionEntry.findOne({ tenantId, sourceEventId }).session(session);
    if (existingClawback) {
      return existingClawback;
    }

    // Find original commission entry for this invoice
    const originalEntry = await CommissionEntry.findOne({
      tenantId,
      sourceType: 'invoice',
      sourceId: invoiceId.toString(),
      amountCents: { $gt: 0 },
    }).session(session);

    if (!originalEntry) {
      return null; // No commission was earned on this invoice
    }

    const clawbackAmountCents = -Math.abs(originalEntry.amountCents);

    const clawbackEntry = new CommissionEntry({
      tenantId,
      userId: originalEntry.userId,
      staffId: originalEntry.staffId,
      ruleId: originalEntry.ruleId,
      ruleType: originalEntry.ruleType,
      sourceType: 'refund',
      sourceId: invoiceId.toString(),
      sourceEventId,
      amountCents: clawbackAmountCents,
      status: 'pending',
      notes: `Clawback: ${reason} (Original commission: ${originalEntry.amountCents} cents)`,
    });

    try {
      await clawbackEntry.save({ session });
      await CommissionEntry.updateOne(
        { _id: originalEntry._id, tenantId },
        { $set: { status: 'clawed_back' } },
        { session }
      );
      return clawbackEntry;
    } catch (err) {
      if (err.code === 11000) {
        return await CommissionEntry.findOne({ tenantId, sourceEventId }).session(session);
      }
      throw err;
    }
  });
}
