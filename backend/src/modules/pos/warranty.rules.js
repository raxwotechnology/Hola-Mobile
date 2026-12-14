/** R42 warranty rules and the public-lookup throttle. Pure. */
export function addMonths(date, months) {
  var d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

export const isValid = (w, now = new Date()) => w.status === 'active' && new Date(w.expiresAt) >= now;

/** What the public may see: validity and guidance only. No name, phone, invoice number or price. */
export function publicView(w, now = new Date()) {
  if (!w || !isValid(w, now)) return { valid: false, message: 'No active warranty was found for this device. Please contact the shop.' };
  return { valid: true, expiresOn: new Date(w.expiresAt).toISOString().slice(0, 10), message: 'This device is under warranty. Bring it to the shop with your receipt to make a claim.' };
}

/** Sliding-window limiter. In-memory: fine for one server, use a shared store (Redis) if there are several. */
export function createLimiter({ max = 5, windowMs = 60000, now = () => Date.now() } = {}) {
  const hits = new Map();
  return (key) => {
    const t = now();
    const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (list.length >= max) { hits.set(key, list); return false; }
    list.push(t); hits.set(key, list);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((x) => t - x < windowMs)) hits.delete(k);
    return true;
  };
}
