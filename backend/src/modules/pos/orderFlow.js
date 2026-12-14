/**
 * Order state machine (R35) and COD rules (R36). Pure.
 * Order, fulfillment, payment, invoice and COD-handover statuses are stored as SEPARATE fields.
 * "delivered" never implies "paid".
 */
export const ORDER_STATUSES = [
  'pending', 'confirmed', 'assigned', 'packed', 'shipped', 'out_for_delivery',
  'delivered', 'completed', 'failed_attempt', 'cancelled', 'returned',
];

const NEXT = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['assigned', 'cancelled'],
  assigned: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'returned'],
  out_for_delivery: ['delivered', 'failed_attempt'],
  failed_attempt: ['out_for_delivery', 'returned', 'cancelled'],
  delivered: ['completed', 'returned'],
  completed: ['returned'],
  cancelled: [],
  returned: [],
};

/** Stock effects fire on specific edges only: reserve once at confirm, fulfil once at ship, release on cancel. */
export function transition(from, to) {
  if (!NEXT[from]) return { ok: false, reason: `Unknown status ${from}` };
  if (!NEXT[from].includes(to)) return { ok: false, reason: `Cannot move an order from ${from} to ${to}` };
  const effects = [];
  if (from == 'pending' && to === 'confirmed') effects.push('reserve_stock');
  if (to === 'shipped') effects.push('fulfil_stock');
  if (to === 'cancelled' && from !== 'pending') effects.push('release_stock');
  if (to === 'returned') effects.push('await_return_receipt');
  return { ok: true, effects };
}

export const nextStatuses = (from) => [...(NEXT[from] || [])];

/** Shipped goods go back to stock only against a recorded receipt. */
export const canRestockReturned = ({ receiptRecorded }) => receiptRecorded === true;

/** COD handover: variance is its own number; delivery status does not change because of it. */
export function codHandover({ expectedCents, handedOverCents, driverId, receiverId }) {
  if (!receiverId) return { ok: false, reason: 'A receiver is required' };
  if (String(receiverId) === String(driverId)) {
    return { ok: false, reason: 'A driver cannot approve their own handover' };
  }
  const varianceCents = handedOverCents - expectedCents;
  return {
    ok: true,
    varianceCents,
    codStatus: varianceCents === 0 ? 'settled' : 'variance',
  };
}

export default { ORDER_STATUSES, transition, nextStatuses, codHandover, canRestockReturned };
