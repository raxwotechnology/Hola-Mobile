/** R37: WhatsApp share link. Pure. The app only builds a link; a person taps it, so nothing is sent automatically. */

/** Sri Lankan numbers to international digits: 0771234567 / +94 77 123 4567 / 94771234567 -> 94771234567. */
export function normalizeLkPhone(input) {
  const d = String(input || '').replace(/\D/g, '');
  let n = d;
  if (d.startsWith('0094')) n = d.slice(2);
  else if (d.startsWith('94')) n = d;
  else if (d.startsWith('0')) n = `94${d.slice(1)}`;
  else if (d.length == 9) n = `94${d}`;
  return /^94[1-9]\d{8}$/.test(n) ? n : null;
}

export function whatsappLink({ phone, text }) {
  const n = normalizeLkPhone(phone);
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

/** The typed-back number must match the invoice's customer; a different number needs an explicit reason. */
export function verifyRecipient({ invoicePhone, confirmedPhone, overrideReason }) {
  const a = normalizeLkPhone(invoicePhone);
  const b = normalizeLkPhone(confirmedPhone);
  if (!b) return { ok: false, code: 'INVALID_PHONE' };
  if (a && a === b) return { ok: true, phone: b, override: false };
  if (String(overrideReason || '').trim().length >= 5) return { ok: true, phone: b, override: true };
  return { ok: false, code: 'RECIPIENT_MISMATCH' };
}
