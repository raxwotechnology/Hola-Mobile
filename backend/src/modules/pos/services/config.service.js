import CommerceConfig from '../models/CommerceConfig.model.js';
import { inTenant } from '../utils/tenant.js';
import { AppError } from '../../../core/errors.js';
import { DEFAULT_VALUES, mergeWithDefaults, validateValues } from '../config.validate.js';
import * as auditAdapter from '../adapters/audit.adapter.js';

/** Active config = highest version. Falls back to defaults (version 0) when none is saved. */
export async function getActive(tenantId) {
  return inTenant(tenantId, async () => {
    const doc = await CommerceConfig.findOne().sort({ version: -1 }).lean();
    return doc ? { version: doc.version, values: mergeWithDefaults(doc.values), createdAt: doc.createdAt } : { version: 0, values: { ...DEFAULT_VALUES } };
  });
}

export async function listVersions(tenantId) {
  return inTenant(tenantId, () => CommerceConfig.find().sort({ version: -1 }).limit(100).lean());
}

/** Validate first, then ONE insert. A failure leaves the active version untouched. */
export async function saveNewVersion({ tenantId, values, note = '', userId = null }) {
  const merged = mergeWithDefaults(values);
  const { ok, errors } = validateValues(merged);
  if (!ok) throw new AppError(422, `Config not saved: ${errors.join('; ')}`, 'CONFIG_INVALID');
  return inTenant(tenantId, async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const last = await CommerceConfig.findOne().sort({ version: -1 }).select('version').lean();
      try {
        const doc = await CommerceConfig.create({ version: (last.version || 0) + 1, values: merged, note, createdBy: userId });
        await auditAdapter.record({ action: 'pos.config_saved', entity: 'CommerceConfig', entityId: doc._id, after: { version: doc.version }, tenantId, userId });
        return doc;
      } catch (err) {
        if (err?.code !== 11000) throw err; // two saves raced for the same version: retry with the next one
      }
    }
    throw new AppError(409, 'Config changed while saving, try again', 'CONFIG_CONFLICT');
  });
}

export default { getActive, listVersions, saveNewVersion };
