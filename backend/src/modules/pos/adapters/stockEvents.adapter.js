// TEMP: replace with Gayan's stock service (validate/reserve/commit/release/move).
// The existing POS checkout already deducts stock when the invoice is created, so the "fulfil at shipping"
// event here only records that it happened once; it does NOT deduct a second time.
import * as stock from './stock.adapter.js';

const imeis = (invoice) => (invoice.lines || []).map((l) => l.imei).filter(Boolean);

export async function reserve({ tenantId, branchId, order, invoice }) {
  const cartId = `order:${order._id}`;
  for (const imei of imeis(invoice)) await stock.reserveImei(tenantId, branchId, imei, 60 * 24 * 7, cartId);
  // TODO(Gayan): quantity (non-IMEI) reservation once reserve() exists.
  return { reservedImeis: imeis(invoice).length };
}

export async function release({ tenantId, branchId, invoice }) {
  for (const imei of imeis(invoice)) await stock.releaseImei(tenantId, branchId, imei);
  return { releasedImeis: imeis(invoice).length };
}

export async function fulfil() {
  // TODO(Gayan): commit() against the reservation. Nothing to deduct today (see header).
  return { committed: true };
}

export default { reserve, release, fulfil };
