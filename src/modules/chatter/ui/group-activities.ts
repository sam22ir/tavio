import { addDays } from '../service/timing';
import { deadlineTone } from './activity-filter';

export interface GroupedActivities<T> {
  overdue: T[];
  today: T[];
  upcoming: T[];
}

/**
 * Buckets activities by due date against `today` (a YYYY-MM-DD date in the company timezone, see todayIso).
 * Each bucket is ordered by due date, earliest first; ties keep their input order.
 */
export function groupActivities<T extends { dueDate: string }>(rows: readonly T[], today: string): GroupedActivities<T> {
  const out: GroupedActivities<T> = { overdue: [], today: [], upcoming: [] };
  const sorted = [...rows].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  for (const r of sorted) {
    const tone = deadlineTone(r.dueDate, today);
    out[tone === 'planned' ? 'upcoming' : tone].push(r);
  }
  return out;
}

/** Whole calendar days between two YYYY-MM-DD dates (`to` minus `from`). Pure date arithmetic, no timezone. */
export function daysBetween(from: string, to: string): number {
  const ms = (d: string) => Date.parse(`${addDays(d, 0)}T00:00:00Z`);
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}
