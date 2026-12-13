/**
 * Epoch notation: one number for when a thing was sealed.
 *
 *   '2026-03-18'  -> 2026.12   (year.ISO-week)
 *   '2026-03'     -> 2026.11   (month resolves to its first week)
 *   '2026'        -> 2026      (year only — no false precision)
 *   'unrecorded'  -> Unrecorded
 *
 * Why ISO week and not a fraction of the year: a week number is how a build is
 * actually stamped, it is unambiguous, and it never implies day precision that
 * the source data does not have. A year-only epoch keeps just the year, because
 * inventing ".00" would claim a precision that is not there.
 */

function isoWeek(date: Date): { year: number; week: number } {
  const t = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;          // Monday = 1 ... Sunday = 7
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);  // nearest Thursday
  const year = t.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { year, week };
}

export function epochLabel(epoch: string): string {
  if (epoch === 'unrecorded') return 'Unrecorded';

  const parts = epoch.split('-');
  if (parts.length === 1) return epoch;

  const y = Number(parts[0]);
  const m = Number(parts[1]) || 1;
  const d = Number(parts[2]) || 1;

  const iso = isoWeek(new Date(Date.UTC(y, m - 1, d)));
  return `${iso.year}.${String(iso.week).padStart(2, '0')}`;
}

/**
 * Decimal year, for a continuous axis: 2026.05 style.
 * Used only where the plan asks for it — the catalogue uses ISO weeks instead,
 * and mixing the two units on one axis is exactly the mistake the plan records.
 */
export function decimalYear(epoch: string): number | null {
  if (epoch === 'unrecorded' || epoch === 'ongoing') return null;
  const parts = epoch.split('-').map(Number);
  const y = parts[0];
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const start = Date.UTC(y, 0, 1);
  const end = Date.UTC(y + 1, 0, 1);
  const at = Date.UTC(y, m - 1, d);
  return y + (at - start) / (end - start);
}

/** Symbol appended to a date whose precision is not recorded. */
export function precisionMark(precision: string | null | undefined): string {
  if (precision === 'inferred' || precision === 'predicted') return '≈';
  return '';
}
