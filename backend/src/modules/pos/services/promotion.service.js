import Promotion from '../models/Promotion.model.js';
import { inTenant } from '../utils/tenant.js';
import { badRequest } from '../../../core/errors.js';
import { applyPromotions } from '../promotions.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

const FIELDS = ['name', 'type', 'percentBps', 'fixedCents', 'buyQty', 'getQty', 'minOrderCents', 'priority', 'stackable', 'target', 'validFrom', 'validTo', 'active'];

/** Newest version of every key, active and inside its date window, in engine shape. */
export async function activeRules(tenantId, now = new Date()) {
  // find() + pick the newest per key in JS: no aggregate, so the tenant plugin's query scoping always applies
  const docs = await inTenant(tenantId, () => Promotion.find().sort({ version: -1 }).lean());
  const newest = new Map();
  for (const d of docs) if (!newest.has(d.key)) newest.set(d.key, d);
  return [...newest.values()]
    .filter((d) => d.active && (!d.validFrom || d.validFrom <= now) && (!d.validTo || d.validTo >= now))
    .map((d) => ({ ...d, id: `${d.key}@${d.version}`, target: d.target || { all: true } }));
}

export async function list(tenantId) {
  return inTenant(tenantId, () => Promotion.find().sort({ key: 1, version: -1 }).lean());
}

/** A new rule or a new version of an existing key. Old versions are kept. */
export async function saveVersion({ tenantId, key, data, userId = null }) {
  if (!key || !/^[a-z0-9_-]{2,40}$/i.test(key)) throw badRequest('key must be 2-40 letters, digits, - or _', 'INVALID_KEY');
  const body = Object.fromEntries(FIELDS.filter((f) => data?.[f] !== undefined).map((f) => [f, data[f]]));
  if (body.type === 'percent' && !(body.percentBps > 0)) throw badRequest('percentBps is required for a percent rule', 'INVALID_RULE');
  if (body.type === 'fixed' && !(body.fixedCents > 0)) throw badRequest('fixedCents is required for a fixed rule', 'INVALID_RULE');
  return inTenant(tenantId, async () => {
    const last = await Promotion.findOne({ key }).sort({ version: -1 }).select('version').lean();
    const doc = await Promotion.create({ ...body, key, version: (last.version || 0) + 1, createdBy: userId });
    await auditAdapter.record({ action: 'pos.promotion_saved', entity: 'Promotion', entityId: doc._id, after: { key, version: doc.version }, tenantId, userId });
    return doc;
  });
}

/** Preview: which rule changed which line. Nothing is saved. */
export async function preview({ tenantId, lines }) {
  return applyPromotions(lines, await activeRules(tenantId));
}

export default { activeRules, list, saveVersion, preview };
