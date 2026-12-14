import Order from '../models/Order.model.js';
import Invoice from '../models/Invoice.model.js';
import { inTenant, oid } from '../utils/tenant.js';
import { AppError, badRequest, notFound } from '../../../core/errors.js';
import { transition, nextStatuses } from '../orderFlow.js';
import * as stockEvents from '../adapters/stockEvents.adapter.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

const PAYMENT_MAP = { paid: 'paid', partially_paid: 'partially_paid', overdue: 'overdue', unpaid: 'unpaid' };

/** Idempotent: one order per invoice. A repeated submit or callback returns the same order (T07). */
export async function ensureOrderForInvoice({ tenantId, invoiceId, channel = 'pos', isCod = false, codExpectedCents = null, userId = null }) {
  return inTenant(tenantId, async () => {
    const inv = await Invoice.findById(invoiceId).lean();
    if (!inv) throw notFound('Invoice not found');
    const set = {
      branchId: inv.branchId,
      invoiceNumber: inv.invoiceNumber,
      channel,
      customerSnapshot: inv.customerSnapshot,
      totalCents: inv.grandTotalCents,
      isCod,
      codExpectedCents: isCod ? (codExpectedCents ?? Math.max(0, inv.grandTotalCents - (inv.totalPaidCents || 0))) : 0,
      codStatus: isCod ? 'pending' : 'none',
    };
    const res = await Order.findOneAndUpdate(
      { invoiceId: inv._id },
      { $setOnInsert: { ...set, invoiceId: inv._id, history: [{ from: null, to: 'pending', by: userId, note: 'Order created' }] } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res;
  });
}

/** Keep payment/invoice status as their own fields, derived from the invoice, never from the order status. */
export async function syncFromInvoice({ tenantId, orderId }) {
  return inTenant(tenantId, async () => {
    const order = await Order.findById(orderId);
    if (!order) throw notFound('Order not found');
    const inv = await Invoice.findById(order.invoiceId).lean();
    order.paymentStatus = PAYMENT_MAP[inv.paymentStatus] || 'unpaid';
    order.invoiceStatus = inv.status;
    await order.save();
    return order;
  });
}

/**
 * Move an order. The update is conditional on the status we read, so two concurrent clicks cannot both succeed
 * and each stock effect fires once (flags flipped with their own conditional update).
 */
export async function changeStatus({ tenantId, orderId, to, userId = null, note = '' }) {
  return inTenant(tenantId, async () => {
    const order = await Order.findById(orderId);
    if (!order) throw notFound('Order not found');
    const from = order.orderStatus;
    if (from === to) return order; // repeat request: nothing changes
    const t = transition(from, to);
    if (!t.ok) throw new AppError(409, t.reason, 'INVALID_TRANSITION');

    const updated = Order.findOneAndUpdate(
      { _id: order._id, orderStatus: from },
      { $set: { orderStatus: to }, $push: { history: { from, to, by: userId, note } } },
      { new: true }
    );
    if (!updated) throw new AppError(409, 'Order changed, reload and try again', 'ORDER_CHANGED');

    const inv = await Invoice.findById(order.invoiceId).lean();
    const ctx = { tenantId, branchId: order.branchId, order: updated, invoice: inv };

    if (t.effects.includes('reserve_stock') && (await flag(updated._id, 'stockReserved'))) {
      await stockEvents.reserve(ctx);
      await Order.updateOne({ _id: updated._id }, { $set: { fulfillmentStatus: 'reserved' } });
    }
    if (t.effects.includes('fulfil_stock') && (await flag(updated._id, 'stockFulfilled'))) {
      await stockEvents.fulfil(ctx);
      await Order.updateOne({ _id: updated._id }, { $set: { fulfillmentStatus: 'shipped' } });
    }
    if (t.effects.includes('release_stock') && updated.stockReserved && (await flag(updated._id, 'stockReleased'))) {
      await stockEvents.release(ctx);
      await Order.updateOne({ _id: updated._id }, { $set: { fulfillmentStatus: 'unfulfilled' } });
    }
    if (to === 'delivered') await Order.updateOne({ _id: updated._id }, { $set: { fulfillmentStatus: 'delivered' } });
    if (to == 'returned') await Order.updateOne({ _id: updated._id }, { $set: { fulfillmentStatus: 'returned' } });

    await auditAdapter.record({ action: 'pos.order_status', entity: 'Order', entityId: updated._id, before: { status: from }, after: { status: to }, reason: note || null, tenantId, userId });
    return Order.findById(updated._id);
  });
}

/** Flip a boolean flag exactly once. Returns true only for the caller that flipped it. */
async function flag(orderId, name) {
  const r = await Order.updateOne({ _id: orderId, [name]: false }, { $set: { [name]: true } });
  return r.modifiedCount === 1;
}

/** Shipped goods go back to stock only after a receipt is recorded. */
export async function recordReturnReceipt({ tenantId, orderId, userId = null }) {
  return inTenant(tenantId, async () => {
    const order = await Order.findOneAndUpdate({ _id: orderId, orderStatus: 'returned' }, { $set: { returnReceiptRecorded: true } }, { new: true });
    if (!order) throw badRequest('Only a returned order can have a return receipt', 'NOT_RETURNED');
    await auditAdapter.record({ action: 'pos.order_return_receipt', entity: 'Order', entityId: order._id, tenantId, userId });
    return order;
  });
}

export async function list({ tenantId, branchId = null, filters = {}, page = 1, limit = 25 }) {
  return inTenant(tenantId, async () => {
    const q = {};
    if (branchId) q.branchId = oid(branchId);
    if (filters.channel) q.channel = filters.channel;
    if (filters.status) q.orderStatus = filters.status;
    if (filters.paymentStatus) q.paymentStatus = filters.paymentStatus;
    if (filters.cod === 'true') q.isCod = true;
    if (filters.from || filters.to) q.createdAt = { ...(filters.from && { $gte: new Date(filters.from) }), ...(filters.to && { $lte: new Date(filters.to) }) };
    if (filters.q) q.invoiceNumber = new RegExp(String(filters.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); // text, not a regex
    const lim = Math.min(Math.max(Number(limit) || 25, 1), 200);
    const [rows, total] = await Promise.all([
      Order.find(q).sort({ createdAt: -1 }).skip((Math.max(Number(page) || 1, 1) - 1) * lim).limit(lim).lean(),
      Order.countDocuments(q),
    ]);
    // the UI shows only the moves the server would accept
    return { rows: rows.map((r) => ({ ...r, allowedNext: nextStatuses(r.orderStatus) })), total, page: Number(page) || 1, limit: lim };
  });
}

/** CSV with spreadsheet-formula guard: a cell starting with = + - @ is prefixed so Excel does not run it. */
export function toCsv(rows) {
  const cols = ['invoiceNumber', 'channel', 'orderStatus', 'fulfillmentStatus', 'paymentStatus', 'codStatus', 'totalCents', 'createdAt'];
  const esc = (v) => {
    let s = v instanceof Date ? v.toISOString() : String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

export default { ensureOrderForInvoice, syncFromInvoice, changeStatus, recordReturnReceipt, list, toCsv };
