import Invoice from '../models/Invoice.model.js';
import { inTenant } from '../utils/tenant.js';
import { AppError, badRequest, notFound } from '../../../core/errors.js';
import { verifyRecipient, whatsappLink } from '../share.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

/**
 * R37: build a WhatsApp link for an invoice. The cashier must type the number back; a different number needs a reason and is
 * audited. Nothing is sent by the server: a person opens the link and presses send.
 */
export async function invoiceShareLink({ tenantId, invoiceId, confirmedPhone, overrideReason = '', origin = '', userId = null }) {
  return inTenant(tenantId, async () => {
    const inv = await Invoice.findById(invoiceId).lean();
    if (!inv) throw badRequest('Invoice not found');
    if (inv.status === 'voided') throw badRequest('A voided invoice cannot be shared', 'INVOICE_VOIDED');
    const v = verifyRecipient({ invoicePhone: inv.customerSnapshot?.phone, confirmedPhone, overrideReason });
    if (!v.ok) throw new AppError(422, v.code === 'RECIPIENT_MISMATCH' ? 'That number does not match the customer on the invoice. Give a reason to send it to a different number.' : 'Enter a valid Sri Lankan mobile number.', v.code);
    const text = `Thank you for shopping with us. Your invoice ${inv.invoiceNumber}${origin ? `: ${origin}/pos/receipt/${inv._id}` : ''}`;
    await auditAdapter.record({ action: 'pos.invoice_share_prepared', entity: 'Invoice', entityId: inv._id, after: { phone: `***${v.phone.slice(-4)}`, override: v.override }, reason: v.override ? overrideReason : null, tenantId, userId });
    return { url: whatsappLink({ phone: v.phone, text }), override: v.override };
  });
}

export default { invoiceShareLink };
