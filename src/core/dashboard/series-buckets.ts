export interface WeekPoint {
  /** Monday of the week in Algeria time, yyyy-mm-dd. */
  week: string;
  created: number;
  won: number;
}

export interface MonthPoint {
  /** Month in Algeria time, yyyy-mm. */
  month: string;
  collectedCents: bigint;
}

/** Today's date in Africa/Algiers as yyyy-mm-dd. */
function algiersDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Mondays of the last `count` weeks in Algeria time, oldest first, the current week last. */
export function weekKeys(now: Date, count: number): string[] {
  const today = new Date(`${algiersDate(now)}T00:00:00Z`);
  const sinceMonday = (today.getUTCDay() + 6) % 7;
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    keys.push(dayKey(new Date(today.getTime() - (sinceMonday + i * 7) * 86_400_000)));
  }
  return keys;
}

/** The last `count` months (yyyy-mm) in Algeria time, oldest first, the current month last. */
export function monthKeys(now: Date, count: number): string[] {
  const [y, m] = algiersDate(now).split('-').map(Number) as [number, number];
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  return keys;
}

export interface WeekCount {
  kind: 'created' | 'won';
  week: string;
  n: number;
}

/** Zero-filled weekly series: one point per key, counts summed from the aggregate rows. */
export function fillWeeks(keys: string[], rows: WeekCount[]): WeekPoint[] {
  const points = new Map<string, WeekPoint>(keys.map((week) => [week, { week, created: 0, won: 0 }]));
  for (const r of rows) {
    const p = points.get(r.week);
    if (p) p[r.kind] += r.n;
  }
  return [...points.values()];
}

/** Zero-filled monthly series: one point per key, cents summed from the aggregate rows. */
export function fillMonths(keys: string[], rows: { month: string; cents: bigint }[]): MonthPoint[] {
  const points = new Map<string, MonthPoint>(keys.map((month) => [month, { month, collectedCents: 0n }]));
  for (const r of rows) {
    const p = points.get(r.month);
    if (p) p.collectedCents += r.cents;
  }
  return [...points.values()];
}
