import mongoose from 'mongoose';
import { runWithContext } from '../../../core/tenantContext.js';

export const oid = (v) => (v instanceof mongoose.Types.ObjectId ? v : new mongoose.Types.ObjectId(String(v)));

/** Run fn with the tenant context the tenantPlugin needs (same pattern as the existing services). */
export const inTenant = (tenantId, fn) => runWithContext({ tenantId: oid(tenantId) }, fn);
