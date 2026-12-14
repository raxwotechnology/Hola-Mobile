import Warranty from '../models/Warranty.model.js';
import Invoice from '../models/Invoice.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { badRequest, notFound } from '../../../core/errors.js';
import { addMonths, publicView } from '../warranty.rules.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

/** One warranty per IMEI line of an invoice. Idempotent: running it twice creates nothing new. */
export async function createForInvoice({ tenantId, invoiceId, termMonths = 12, userId = null }) {
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 60) throw badRequest('termMonths must be 1-60', 'INVALID_TERM');
  return inTenant(tenantId, async () => {
    const inv = await Invoice.findById(invoiceId);
    if (!inv) throw notFound('Invoice not found');
    if (inv.status === 'voided') throw badRequest('A voided invoice cannot have a warranty', 'INVOICE_VOIDED');
    const out = [];
    for (const l of inv.lines.filter((x) => x.imei)) {
      const w = await Warranty.findOneAndUpdate(
        { imei: l.imei, invoiceId: inv._id },
        { $setOnInsert: { branchId: inv.branchId, invoiceNumber: inv.invoiceNumber, productName: l.name, customerId: inv.customerId, activatedAt: inv.createdAt, termMonths, expiresAt: addMonths(inv.createdAt, termMonths) } },
        { upsert: true, new: true }
      );
      out.push(w);
    }
    await auditAdapter.record({ action: 'pos.warranty_created', entity: 'Invoice', entityId: inv._id, after: { count: out.length, termMonths }, tenantId, userId });
    return out;
  });
}

/** Internal view for staff: full record. */
export async function getByImei({ tenantId, imei }) {
  return inTenant(tenantId, () => Warranty.find({ imei: String(imei).trim() }).sort({ activatedAt: -1 }).lean());
}

/**
 * Public view for the storefront. Same answer for "unknown device" and "expired", and it never returns names, phone,
 * invoice number or price. The caller (Avishka's page) is responsible for rate limiting by IP; see routes.
 */
export async function publicLookup({ tenantId, imei, now = new Date() }) {
  const clean = String(imei || '').replace(/\D/g, '');
  if (clean.length < 14 || clean.length > 16) return publicView(null);
  const w = await inTenant(tenantId, () => Warranty.findOne({ imei: clean, status: 'active' }).sort({ expiresAt: -1 }).lean());
  return publicView(w, now);
}

export async function addClaim({ tenantId, warrantyId, issue, userId }) {
  if (!String(issue || '').trim()) throw badRequest('Describe the problem', 'ISSUE_REQUIRED');
  return inTenant(tenantId, async () => {
    const w = await Warranty.findOneAndUpdate({ _id: warrantyId, status: 'active', expiresAt: { $gte: new Date() } }, { $push: { claims: { issue: issue.trim(), by: oid(userId) } } }, { new: true });
    if (!w) throw badRequest('This warranty is not active or has expired', 'WARRANTY_NOT_ACTIVE');
    await auditAdapter.record({ action: 'pos.warranty_claim', entity: 'Warranty', entityId: w._id, after: { issue }, tenantId, userId });
    return w;
  });
}

export async function resolveClaim({ tenantId, warrantyId, claimId, status, resolution = '', userId }) {
  if (!['resolved', 'rejected'].includes(status)) throw badRequest('status must be resolved or rejected', 'INVALID_STATUS');
  return inTenant(tenantId, async () => {
    const w = await Warranty.findOneAndUpdate(
      { _id: warrantyId, claims: { $elemMatch: { _id: oid(claimId), status: 'open' } } },
      { $set: { 'claims.$.status': status, 'claims.$.resolution': resolution } },
      { new: true }
    );
    if (!w) throw badRequest('Claim not found or already decided', 'CLAIM_NOT_OPEN');
    await auditAdapter.record({ action: 'pos.warranty_claim_decided', entity: 'Warranty', entityId: w._id, after: { claimId, status }, tenantId, userId });
    return w;
  });
}

export default { createForInvoice, getByImei, publicLookup, addClaim, resolveClaim };
