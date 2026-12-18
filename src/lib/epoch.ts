
function isoWeek(date: Date): { year: number; week: number } {
  const t = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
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
