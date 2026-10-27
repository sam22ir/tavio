import type { Tx } from './db/types';
export type Locale = 'fr' | 'ar' | 'en';
export interface Ctx {
  readonly userId: string;
  readonly companyId: string;
  /** The dealer this caller acts for, or null for Revora's own staff. Required: every construction site states it. */
  readonly dealerId: string | null;
  readonly perms: ReadonlySet<string>;
  readonly locale: Locale;
  readonly tx: Tx;
}
