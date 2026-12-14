import Warranty from './models/Warranty.model.js';
import RmaClaim from './models/RmaClaim.model.js';
import PosInvoice from '../pos/models/Invoice.model.js';
import * as stockAdapter from '../pos/adapters/stock.adapter.js';
import * as ledgerService from '../pos/services/ledger.service.js';
import { round } from '../pos/money.js';
import { badRequest, notFound, conflict } from '../../core/errors.js';
import { runAsPlatform } from '../../core/tenantContext.js';

export async function registerWarranty({
  tenantId,
  imei,
  serialNumber = '',
  productId = null,
  productName,
  invoiceId = null,
  customerId = null,
  customerName = '',
  customerPhone = '',
  termMonths = 12,
  startDate = new Date(),
  session = null,
}) {
  if (!imei) throw badRequest('IMEI is required for warranty registration', 'MISSING_IMEI');

  const start = new Date(startDate);
  const validUntil = new Date(start);
  validUntil.setMonth(validUntil.getMonth() + Number(termMonths));

  const warrantyCode = `WAR-${imei.slice(-6)}-${Date.now().toString(36).toUpperCase()}`;

  const warranty = new Warranty({
    tenantId,
    warrantyCode,
    imei: imei.trim(),
    serialNumber: serialNumber.trim(),
    productId,
    productName,
    invoiceId,
    customerId,
    customerName,
    customerPhone,
    startDate: start,
    termMonths,
    validUntil,
    status: 'active',
  });

  await warranty.save({ session });
  return warranty;
}

/**
 * Public warranty lookup: returns ONLY safe verification fields.
 * Explicitly excludes customer PII, cost/selling prices, and internal notes.
 */
export async function getPublicWarrantyLookup(imei) {
  if (!imei || !imei.trim()) {
    throw badRequest('Please provide a valid IMEI to verify warranty', 'MISSING_IMEI');
  }

  return await runAsPlatform(async () => {
    const warranty = await Warranty.findOne({ imei: imei.trim() }).sort({ createdAt: -1 });

    if (!warranty) {
      return {
        found: false,
        imei: imei.trim(),
        message: 'No warranty record found for this IMEI.',
      };
    }

    const now = new Date();
    const isExpired = now > new Date(warranty.validUntil);
    const status = isExpired ? 'expired' : warranty.status;

    return {
      found: true,
      imei: warranty.imei,
      productName: warranty.productName,
      status,
      validUntil: warranty.validUntil,
      termMonths: warranty.termMonths,
      hasActiveClaim: warranty.claims.length > 0,
    };
  });
}

export async function listWarranties({ tenantId, query = '', status = null, page = 1, limit = 20 }) {
  const filter = { tenantId };
  if (status) filter.status = status;
  if (query) {
    filter.$or = [
      { imei: { $regex: query, $options: 'i' } },
      { warrantyCode: { $regex: query, $options: 'i' } },
      { customerPhone: { $regex: query, $options: 'i' } },
    ];
  }

  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    Warranty.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Warranty.countDocuments(filter),
  ]);

  return { items, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createRmaClaim({
  tenantId,
  branchId,
  imei = null,
  barcode = null,
  faultReported,
  customerId = null,
  customerName = 'Customer',
  customerPhone = '',
  qty = 1,
  session = null,
}) {
  if (!faultReported) throw badRequest('Fault description is required', 'MISSING_FAULT');
  if (!imei && !barcode) throw badRequest('IMEI or product barcode is required', 'MISSING_IDENTIFIER');

  const count = await RmaClaim.countDocuments({ tenantId }).session(session);

  console.log('DEBUG', count);
  const claimNumber = `RMA-${String(count + 1).padStart(5, '0')}`;

  let warrantyId = null;
  if (imei) {
    const w = await Warranty.findOne({ tenantId, imei: imei.trim() }).session(session);
    console.log('DEBUG', w);
    if (w) warrantyId = w._id;
  }

  const claim = new RmaClaim({
    tenantId,
    branchId,
    claimNumber,
    warrantyId,
    itemType: imei ? 'imei' : 'barcode',
    imei: imei ? imei.trim() : null,
    barcode: barcode ? barcode.trim() : null,
    qty,
    faultReported,
    customerName,
    customerPhone,
    status: 'submitted',
  });

  await claim.save({ session });
  return claim;
}

export async function inspectRmaClaim({
  tenantId,
  claimId,
  inspectionResult,
  refundTender = 'none',
  refundAmountCents = 0,
  notes = '',
  actorId,
  session = null,
}) {
  const claim = await RmaClaim.findOne({ _id: claimId, tenantId }).session(session);
  if (!claim) throw notFound('RMA claim not found', 'CLAIM_NOT_FOUND');

  if (claim.status === 'settled') {
    throw conflict('RMA claim has already been settled', 'ALREADY_SETTLED');
  }

  claim.inspectionResult = inspectionResult;
  claim.refundTender = refundTender;
  claim.refundAmountCents = round(refundAmountCents);
  claim.inspectionNotes = notes;
  claim.inspectedBy = actorId;
  claim.inspectedAt = new Date();
  claim.status = inspectionResult === 'customer_rejected' ? 'rejected' : 'inspected';

  // If restored to sellable stock, restock item
  if (inspectionResult === 'restored_sellable') {
    if (claim.imei) {
      await stockAdapter.restockReturn(tenantId, claim.branchId, claim.imei, 1, session);
    }
  }

  await claim.save({ session });
  return claim;
}

export async function listRmaClaims({ tenantId, branchId = null, status = null, page = 1, limit = 20 }) {
  const query = { tenantId };
  if (branchId) query.branchId = branchId;
  if (status) query.status = status;

  const skip = (Math.max(1, page) - 1) * limit;
  const [items, total] = await Promise.all([
    RmaClaim.find(query).sort({ createdAt: 1 }).skip(skip).limit(limit),
    RmaClaim.countDocuments(query),
  ]);

  return { items, total, page, limit, pages: Math.ceil(total / limit) };
}
