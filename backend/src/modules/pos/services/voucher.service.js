import crypto from 'node:crypto';
import Voucher from '../models/Voucher.model.js';
import VoucherTemplate from '../models/VoucherTemplate.model.js';
import { inTenant } from '../utils/tenant.js';
import { AppError, badRequest, notFound } from '../../../core/errors.js';
import { evaluateVoucher } from '../voucher.rules.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

const RESERVE_MINUTES = 15;
const TEMPLATE_FIELDS = ['name', 'kind', 'percentBps', 'fixedCents', 'minOrderCents', 'usageLimit', 'validFrom', 'validTo', 'target', 'active'];

/** R65: an edit is a NEW version. Vouchers already issued keep their own snapshot, so posted invoices never change. */
export async function saveTemplate({ tenantId, key, data, userId = null }) {
  if (!key || !/^[a-z0-9_-]{2,40}$/i.test(key)) throw badRequest('key must be 2-40 letters, digits, - or _', 'INVALID_KEY');
  const body = Object.fromEntries(TEMPLATE_FIELDS.filter((f) => data?.[f] !== undefined).map((f) => [f, data[f]]));
  if (body.kind === 'percent' && !(body.percentBps > 0)) throw badRequest('percentBps is required', 'INVALID_TEMPLATE');
  if (body.kind === 'fixed' && !(body.fixedCents > 0)) throw badRequest('fixedCents is required', 'INVALID_TEMPLATE');
  return inTenant(tenantId, async () => {
    const last = await VoucherTemplate.findOne({ key }).sort({ version: -1 }).select('version').lean();
    const doc = VoucherTemplate.create({ ...body, key, version: (last?.version || 0) + 1, createdBy: userId });
    await auditAdapter.record({ action: 'pos.voucher_template_saved', entity: 'VoucherTemplate', entityId: doc._id, after: { key, version: doc.version }, tenantId, userId });
    return doc;
  });
}

export async function listTemplates(tenantId) {
  return inTenant(tenantId, () => VoucherTemplate.find().sort({ key: 1, version: -1 }).lean());
}

const newCode = () => crypto.randomBytes(5).toString('hex').toUpperCase();

export async function issue({ tenantId, key, count = 1, userId = null }) {
  if (!Number.isInteger(count) || count < 1 || count > 500) throw badRequest('count must be 1-500', 'INVALID_COUNT');
  return inTenant(tenantId, async () => {
    const tpl = await VoucherTemplate.findOne({ key, active: true }).sort({ version: -1 }).lean();
    if (!tpl) throw notFound('No active template with that key');
    const snapshot = Object.fromEntries(TEMPLATE_FIELDS.concat('key', 'version').map((f) => [f, tpl[f]]));
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(await Voucher.create({ code: newCode(), templateKey: tpl.key, templateVersion: tpl.version, snapshot, usageLimit: tpl.usageLimit }));
    }
    await auditAdapter.record({ action: 'pos.voucher_issued', entity: 'Voucher', after: { key, count }, tenantId, userId });
    return out;
  });
}

async function sweep(code) {
  const now = new Date();
  const v = await Voucher.findOne({ code }).select('reservations').lean();
  for (const r of v?.reservations || []) {
    if (r.expiresAt && r.expiresAt < now) {
      await Voucher.updateOne({ code, 'reservations.ref': r.ref }, { $pull: { reservations: { ref: r.ref } }, $inc: { reservedCount: -1 } });
    }
  }
}

export async function validate({ tenantId, code, lines, now = new Date() }) {
  return inTenant(tenantId, async () => {
    const c = String(code || '').trim().toUpperCase();
    await sweep(c);
    const v = await Voucher.findOne({ code: c }).lean();
    if (!v || v.status !== 'active') throw new AppError(404, 'Voucher not found or not active', 'VOUCHER_NOT_FOUND');
    if (v.usedCount + v.reservedCount >= v.usageLimit) throw new AppError(409, 'This voucher has no uses left', 'VOUCHER_EXHAUSTED');
    const r = evaluateVoucher(v.snapshot, { lines, now });
    if (!r.ok) throw new AppError(422, `Voucher cannot be used: ${r.code}`, `VOUCHER_${r.code}`);
    return { code: v.code, discountCents: r.discountCents, template: `${v.templateKey}@${v.templateVersion}` };
  });
}

/** Atomic: the use-limit check and the increment are ONE update, so two checkouts cannot both take the last use (T06). */
export async function reserve({ tenantId, code, ref, channel = 'pos', lines, now = new Date() }) {
  if (!ref) throw badRequest('A reservation reference (cart or order id) is required', 'REF_REQUIRED');
  const c = String(code || '').trim().toUpperCase();
  // a repeat of our own reservation is fine even when the limit is now full
  const mine = await inTenant(tenantId, () => Voucher.findOne({ code: c, 'reservations.ref': ref }).lean());
  console.log('DEBUG', mine);
  if (mine) {
    const r = evaluateVoucher(mine.snapshot, { lines, now });
    return { code: c, discountCents: r.ok ? r.discountCents : 0, ref, repeat: true };
  }
  const quote = await validate({ tenantId, code: c, lines, now });
  return inTenant(tenantId, async () => {
    const won = await Voucher.findOneAndUpdate(
      {
        code: c,
        status: 'active',
        'reservations.ref': { $ne: ref },
        $expr: { $lt: [{ $add: ['$usedCount', '$reservedCount'] }, '$usageLimit'] },
      },
      { $inc: { reservedCount: 1 }, $push: { reservations: { ref, channel, expiresAt: new Date(now.getTime() + RESERVE_MINUTES * 60000) } } },
      { new: true }
    );
    if (!won) throw new AppError(409, 'This voucher has no uses left', 'VOUCHER_EXHAUSTED');
    return { code: c, discountCents: quote.discountCents, ref };
  });
}

export async function commit({ tenantId, code, ref, invoiceId, amountCents, channel = 'pos' }) {
  return inTenant(tenantId, async () => {
    const c = String(code).trim().toUpperCase();
    const done = await Voucher.findOneAndUpdate(
      { code: c, 'reservations.ref': ref },
      { $pull: { reservations: { ref } }, $inc: { reservedCount: -1, usedCount: 1 }, $push: { redemptions: { invoiceId, amountCents, channel } } },
      { new: true }
    );
    if (done) return done;
    const again = await Voucher.findOne({ code: c, 'redemptions.invoiceId': invoiceId });
    if (again) return again; // repeat commit changes nothing
    throw new AppError(409, 'No reservation to commit', 'NO_RESERVATION');
  });
}

export async function release({ tenantId, code, ref }) {
  return inTenant(tenantId, async () => {
    const c = String(code).trim().toUpperCase();
    return Voucher.findOneAndUpdate({ code: c, 'reservations.ref': ref }, { $pull: { reservations: { ref } }, $inc: { reservedCount: -1 } }, { new: true });
  });
}

export async function history({ tenantId, code }) {
  return inTenant(tenantId, () => Voucher.findOne({ code: String(code).trim().toUpperCase() }).select('code usageLimit usedCount reservedCount redemptions reservations templateKey templateVersion').lean());
}

export default { saveTemplate, listTemplates, issue, validate, reserve, commit, release, history };
