// Repairs phone numbers that an Excel import saved in exponent notation ("6.64376688E8" for 0664376688).
// Only rows whose phone is in that notation are touched; each is expanded exactly (no float) and, when it is a bare
// 9-digit Algerian mobile (5/6/7…), given its leading 0 back. Anything that does not come out as a clean number is
// reported and left alone.
// Dry run by default. Pass --apply to write.
// Run with: DATABASE_URL=... ./node_modules/.bin/tsx scripts/repair-exponent-phones.ts [--apply]
import { Pool } from 'pg';
import { expandExponent } from '../src/core/io/xlsx-read';

const apply = process.argv.includes('--apply');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

const TABLES = [
  { table: 'leads', columns: ['phone'] },
  { table: 'partners', columns: ['phone', 'phone_alt'] },
] as const;
const EXPONENT = /^\s*[+-]?\d+(?:\.\d+)?[eE][+-]?\d+\s*$/;

function repaired(value: string): string | null {
  const full = expandExponent(value.trim());
  if (!/^\d+$/.test(full)) return null;
  return /^[567]\d{8}$/.test(full) ? `0${full}` : full;
}

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: url });
  try {
    let fixed = 0;
    let skipped = 0;
    for (const { table, columns } of TABLES) {
      for (const column of columns) {
        const { rows } = await pool.query<{ id: string; v: string }>(
          `select id, ${column} as v from ${table} where ${column} ~ '^\\s*[+-]?[0-9]+(\\.[0-9]+)?[eE][+-]?[0-9]+\\s*$'`,
        );
        for (const row of rows) {
          if (!EXPONENT.test(row.v)) continue;
          const next = repaired(row.v);
          if (next === null) {
            skipped += 1;
            console.log(`${table}.${column} ${row.id}: ${row.v} -> (cannot repair, left as is)`);
            continue;
          }
          console.log(`${table}.${column} ${row.id}: ${row.v} -> ${next}`);
          if (apply) {
            await pool.query(`update ${table} set ${column} = $1 where id = $2 and ${column} = $3`, [next, row.id, row.v]);
          }
          fixed += 1;
        }
      }
    }
    console.log(apply ? `Repaired ${fixed} value(s), left ${skipped}.` : `Dry run: ${fixed} value(s) would be repaired, ${skipped} left. Re-run with --apply.`);
  } finally {
    await pool.end();
  }
}

void main();
