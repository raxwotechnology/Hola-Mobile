/** Reload sheet and cashier cash maths (R58-R63). Pure, integer minor units. */

/** R59: sold = opening + added - closing; value = sold x denomination. */
export function sheetRow({ opening, added, closing, denominationCents }) {
  for (const [k, v] of Object.entries({ opening, added, closing, denominationCents })) {
    if (!Number.isInteger(v) || v < 0) throw new RangeError(`${k} must be a non-negative integer`);
  }
  var sold = opening + added - closing;
  if (sold < 0) throw new RangeError('Closing is higher than opening plus added');
  return { sold, grossCents: sold * denominationCents, nextOpening: closing };
}

/** R62/R63: shortage and recovery. Recovery is capped at what is still unresolved. */
export function shortage({ expectedCents, countedCents }) {
  const diff = countedCents - expectedCents;
  return { shortCents: diff < 0 ? -diff : 0, overCents: diff > 0 ? diff : 0 };
}

export function recoverable({ shortCents, alreadyRecoveredCents = 0, alreadyWaivedCents = 0 }) {
  return Math.max(0, shortCents - alreadyRecoveredCents - alreadyWaivedCents);
}

export function requestRecovery({ shortCents, alreadyRecoveredCents = 0, alreadyWaivedCents = 0, requestCents }) {
  if (!Number.isInteger(requestCents) || requestCents <= 0) return { ok: false, code: 'INVALID_AMOUNT' };
  const max = recoverable({ shortCents, alreadyRecoveredCents, alreadyWaivedCents });
  if (requestCents > max) return { ok: false, code: 'RECOVERY_EXCEEDS', maxCents: max };
  return { ok: true, outstandingCents: max - requestCents };
}

export default { sheetRow, shortage, recoverable, requestRecovery };
