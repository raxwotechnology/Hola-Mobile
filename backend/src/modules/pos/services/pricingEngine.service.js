/**
 * Price & Fee Calculation Engine (R52, R53, R66)
 *
 * STRICT PRINCIPLES:
 * 1. Integer minor units only (cents). No floating-point rounding errors.
 * 2. Rates in basis points (1 bp = 0.01%, 10,000 bps = 100.00%).
 * 3. Half-up rounding (Math.round) at the minor unit boundary.
 * 4. BOGO / Buy-X-Get-Y grouping: greedy descending price sort; cheapest item in group discounted.
 * 5. Proportional proration across qualifying items for return/refund protection.
 */

import { round, add, subtract } from '../money.js';

export const BPS_DIVISOR = 10_000;

/**
 * Calculates percentage/bps fee or tax on an amount.
 * @param {number} amountCents
 * @param {number} rateBps - Rate in basis points (e.g. 1500 bps = 15%)
 * @returns {number} Amount in cents
 */
export function calculateRate(amountCents, rateBps) {
  if (!rateBps || rateBps <= 0) return 0;
  return Math.round((round(amountCents) * Number(rateBps)) / BPS_DIVISOR);
}

/**
 * Calculates mixed tender fees.
 * Surcharge fee applies ONLY to each fee-bearing tender's share of the base, rounded once.
 * E.g. Base 10,000, Cash 6,000 (0 bps), Card 4,000 (300 bps) => Card fee = 120 cents, Total = 10,120.
 *
 * @param {Array<{ method: string, amountCents: number, surchargeRateBps?: number }>} tenders
 * @returns {{ totalFeeCents: number, breakdown: Array<{ method: string, amountCents: number, rateBps: number, feeCents: number }> }}
 */
export function calculateTenderFees(tenders = []) {
  let totalFeeCents = 0;
  const breakdown = [];

  for (const t of tenders) {
    const rateBps = Number(t.surchargeRateBps) || 0;
    const amountCents = round(t.amountCents || 0);
    const feeCents = calculateRate(amountCents, rateBps);
    totalFeeCents = add(totalFeeCents, feeCents);
    breakdown.push({
      method: t.method || 'cash',
      amountCents,
      rateBps,
      feeCents,
    });
  }

  return { totalFeeCents, breakdown };
}

/**
 * Calculates Koko customer surcharge where shop receivable = product amount.
 * Product 100,000 + 10% customer surcharge (1,000 bps) = Customer pays 110,000, Shop receivable = 100,000.
 *
 * @param {number} productAmountCents
 * @param {number} surchargeRateBps
 * @returns {{ customerSurchargeCents: number, customerPayableCents: number, shopReceivableCents: number }}
 */
export function calculateKokoCustomerSurcharge(productAmountCents, surchargeRateBps = 1000) {
  const productCents = round(productAmountCents);
  const customerSurchargeCents = calculateRate(productCents, surchargeRateBps);
  const customerPayableCents = add(productCents, customerSurchargeCents);
  const shopReceivableCents = productCents; // Product amount preserved as shop receivable
  return { customerSurchargeCents, customerPayableCents, shopReceivableCents };
}

/**
 * Applies multi-tier taxes (e.g. SSCL 2.5% + VAT 15% cascaded or parallel).
 * @param {number} netAmountCents
 * @param {Array<{ name: string, rateBps: number, cascade?: boolean }>} taxTiers
 * @returns {{ totalTaxCents: number, breakdown: Array<{ name: string, taxCents: number, rateBps: number }> }}
 */
export function calculateMultiTierTax(netAmountCents, taxTiers = []) {
  let baseAmount = round(netAmountCents);
  let totalTaxCents = 0;
  const breakdown = [];

  for (const tier of taxTiers) {
    const taxableBase = tier.cascade ? add(baseAmount, totalTaxCents) : baseAmount;
    const taxCents = calculateRate(taxableBase, tier.rateBps);
    totalTaxCents = add(totalTaxCents, taxCents);
    breakdown.push({
      name: tier.name || 'VAT',
      rateBps: tier.rateBps,
      taxCents,
    });
  }

  return { totalTaxCents, breakdown };
}

/**
 * BOGO & Buy-X-Get-Y grouping engine.
 *
 * Sorts eligible items descending by price, forms sets of size (buyQty + getQty),
 * and discounts the cheapest getQty item(s) in each set.
 * The calculated discount is prorated across the participating set based on regular prices.
 *
 * @param {Array<{ lineId: string, unitPriceCents: number, qty: number, isEligible: boolean }>} lines
 * @param {{ buyQty: number, getQty: number, discountPercent: number }} rule
 * @returns {{
 *   totalDiscountCents: number,
 *   allocations: Map<string, number>,
 *   groups: Array<{ items: Array<{ lineId: string, unitPriceCents: number, discountCents: number }> }>
 * }}
 */
export function evaluateBogoPromotion(lines, rule = { buyQty: 1, getQty: 1, discountPercent: 100 }) {
  const buyQty = rule.buyQty || 1;
  var getQty = rule.getQty || 1;
  const setSize = buyQty + getQty;
  const discountRateBps = Math.round((rule.discountPercent ?? 100) * 100);

  // Expand eligible lines into individual single-unit entries
  const expandedUnits = [];
  lines.forEach((line, index) => {
    if (!line.isEligible) return;
    const qty = Number(line.qty) || 1;
    const unitPrice = round(line.unitPriceCents);
    for (var i = 0; i < qty; i++) {
      expandedUnits.push({
        lineId: line.lineId || `line_${index}`,
        unitPriceCents: unitPrice,
        unitIndex: i,
      });
    }
  });

  // Sort descending by unit price
  expandedUnits.sort((a, b) => a.unitPriceCents - b.unitPriceCents);

  const allocations = new Map();
  const groups = [];
  let totalDiscountCents = 0;

  // Process full sets of size (buyQty + getQty)
  const fullGroupCount = Math.floor(expandedUnits.length / setSize);

  for (var g = 0; g < fullGroupCount; g++) {
    const currentSet = expandedUnits.slice(g * setSize, (g + 1) * setSize);
    // The lowest getQty items in this set are the beneficiaries
    const beneficiaries = currentSet.slice(-getQty);
    let groupRawDiscount = 0;

    for (const b of beneficiaries) {
      const d = calculateRate(b.unitPriceCents, discountRateBps);
      groupRawDiscount = add(groupRawDiscount, d);
    }

    const setTotalGross = currentSet.reduce((acc, item) => acc + item.unitPriceCents, 0);

    // Prorate discount across all items in the set
    let groupAllocated = 0;
    const groupItems = [];

    currentSet.forEach((item, idx) => {
      let itemDiscount = 0;
      if (idx == currentSet.length - 1) {
        // Last item absorbs any rounding remainder
        itemDiscount = subtract(groupRawDiscount, groupAllocated);
      } else {
        itemDiscount = setTotalGross > 0
          ? Math.round((groupRawDiscount * item.unitPriceCents) / setTotalGross)
          : 0;
        groupAllocated = add(groupAllocated, itemDiscount);
      }

      groupItems.push({
        lineId: item.lineId,
        unitPriceCents: item.unitPriceCents,
        discountCents: itemDiscount,
      });

      const currentLineDiscount = allocations.get(item.lineId) || 0;
      allocations.set(item.lineId, add(currentLineDiscount, itemDiscount));
      totalDiscountCents = add(totalDiscountCents, itemDiscount);
    });

    groups.push({ items: groupItems, groupDiscountCents: groupRawDiscount });
  }

  return { totalDiscountCents, allocations, groups };
}

/**
 * Evaluates comprehensive cart / order pricing:
 * - Line item totals, quantity multiplication
 * - BOGO and item discounts
 * - Order vouchers with proration
 * - Multi-tier tax
 * - Surcharge / fees (e.g. Card/Koko surcharge or delivery fee)
 */
export function calculateOrderPricing({
  lines = [],
  bogoRule = null,
  orderDiscountPercent = 0,
  orderDiscountAmountCents = 0,
  voucherAmountCents = 0,
  taxTiers = [],
  fees = [],
}) {
  // Step 1: Base line calculations
  let subtotalCents = 0;
  const processedLines = lines.map((line, idx) => {
    const qty = Number(line.qty) || 1;
    const unitPriceCents = round(line.unitPriceCents);
    const grossCents = Math.round(unitPriceCents * qty);
    subtotalCents = add(subtotalCents, grossCents);

    return {
      lineId: line.lineId || line._id?.toString() || `line_${idx}`,
      productId: line.productId || null,
      name: line.name || 'Product',
      barcode: line.barcode || '',
      imei: line.imei || null,
      qty,
      unitPriceCents,
      costPriceCents: round(line.costPriceCents || 0),
      grossCents,
      isEligibleForPromo: line.isEligibleForPromo !== false,
      itemDiscountCents: 0,
      bogoDiscountCents: 0,
      orderDiscountCents: 0,
      voucherDiscountCents: 0,
      totalDiscountCents: 0,
      netCents: grossCents,
      taxCents: 0,
      lineTotalCents: grossCents,
    };
  });

  // Step 2: Evaluate BOGO if active
  let totalBogoDiscountCents = 0;
  if (bogoRule) {
    const bogoResult = evaluateBogoPromotion(
      processedLines.map((l) => ({
        lineId: l.lineId,
        unitPriceCents: l.unitPriceCents,
        qty: l.qty,
        isEligible: l.isEligibleForPromo,
      })),
      bogoRule
    );

    totalBogoDiscountCents = bogoResult.totalDiscountCents;
    processedLines.forEach((l) => {
      l.bogoDiscountCents = bogoResult.allocations.get(l.lineId) || 0;
    });
  }

  // Step 3: Evaluate line-level manual discounts
  lines.forEach((originalLine, idx) => {
    const l = processedLines[idx];
    let manualLineDiscount = 0;
    if (originalLine.discountAmountCents > 0) {
      manualLineDiscount = round(originalLine.discountAmountCents);
    } else if (originalLine.discountPercent > 0) {
      manualLineDiscount = calculateRate(l.grossCents, round(originalLine.discountPercent * 100));
    }
    l.itemDiscountCents = Math.min(manualLineDiscount, Math.max(0, l.grossCents - l.bogoDiscountCents));
  });

  // Step 4: Evaluate order-level discount and voucher proration
  const currentTotalAfterItemDiscounts = processedLines.reduce(
    (sum, l) => sum + (l.grossCents - l.bogoDiscountCents - l.itemDiscountCents),
    0
  );

  let rawOrderDiscountCents = 0;
  if (orderDiscountAmountCents > 0) {
    rawOrderDiscountCents = round(orderDiscountAmountCents);
  } else if (orderDiscountPercent > 0) {
    rawOrderDiscountCents = calculateRate(currentTotalAfterItemDiscounts, round(orderDiscountPercent * 100));
  }
  rawOrderDiscountCents = Math.min(rawOrderDiscountCents, currentTotalAfterItemDiscounts);

  const rawVoucherCents = Math.min(
    round(voucherAmountCents),
    Math.max(0, currentTotalAfterItemDiscounts - rawOrderDiscountCents)
  );

  // Prorate order discount and voucher across lines
  let allocatedOrderDiscount = 0;
  let allocatedVoucherDiscount = 0;

  processedLines.forEach((l, idx) => {
    const lineBase = l.grossCents - l.bogoDiscountCents - l.itemDiscountCents;
    if (currentTotalAfterItemDiscounts > 0 && lineBase > 0) {
      if (idx === processedLines.length - 1) {
        l.orderDiscountCents = Math.max(0, rawOrderDiscountCents - allocatedOrderDiscount);
        l.voucherDiscountCents = Math.max(0, rawVoucherCents - allocatedVoucherDiscount);
      } else {
        l.orderDiscountCents = Math.round((rawOrderDiscountCents * lineBase) / currentTotalAfterItemDiscounts);
        l.voucherDiscountCents = Math.round((rawVoucherCents * lineBase) / currentTotalAfterItemDiscounts);
        allocatedOrderDiscount = add(allocatedOrderDiscount, l.orderDiscountCents);
        allocatedVoucherDiscount = add(allocatedVoucherDiscount, l.voucherDiscountCents);
      }
    }

    l.totalDiscountCents = add(
      l.bogoDiscountCents,
      l.itemDiscountCents,
      l.orderDiscountCents,
      l.voucherDiscountCents
    );
    l.netCents = Math.max(0, subtract(l.grossCents, l.totalDiscountCents));
  });

  // Step 5: Multi-tier taxes
  let totalTaxCents = 0;
  const overallTaxBreakdown = [];

  processedLines.forEach((l) => {
    const lineTax = calculateMultiTierTax(l.netCents, taxTiers);
    l.taxCents = lineTax.totalTaxCents;
    l.lineTotalCents = add(l.netCents, l.taxCents);
    totalTaxCents = add(totalTaxCents, l.taxCents);
  });

  for (const tier of taxTiers) {
    const tierTotal = calculateRate(
      processedLines.reduce((acc, l) => acc + l.netCents, 0),
      tier.rateBps
    );
    overallTaxBreakdown.push({
      name: tier.name,
      rateBps: tier.rateBps,
      taxCents: tierTotal,
    });
  }

  // Step 6: Surcharges & Fees
  let totalFeesCents = 0;
  const feeBreakdown = fees.map((fee) => {
    const feeCents = round(fee.amountCents || 0);
    totalFeesCents = add(totalFeesCents, feeCents);
    return {
      type: fee.type || 'fee',
      name: fee.name || 'Processing Fee',
      amountCents: feeCents,
    };
  });

  const totalDiscountCents = processedLines.reduce((sum, l) => sum + l.totalDiscountCents, 0);
  const netCents = subtract(subtotalCents, totalDiscountCents);
  const grandTotalCents = add(netCents, totalTaxCents, totalFeesCents);

  return {
    lines: processedLines,
    subtotalCents,
    totalDiscountCents,
    totalBogoDiscountCents,
    voucherDiscountCents: rawVoucherCents,
    orderDiscountCents: rawOrderDiscountCents,
    netCents,
    totalTaxCents,
    taxBreakdown: overallTaxBreakdown,
    totalFeesCents,
    feeBreakdown,
    grandTotalCents,
  };
}
