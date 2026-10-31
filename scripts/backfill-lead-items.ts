// Fills lead_items for leads that came from Revora Facilité before the table existed, by parsing the
// product lines of their "Demande de financement" note ("- <name> — <price> DA").
// Dry run by default: prints what it would insert. Pass --apply to write.
// Run with: DATABASE_URL=... ./node_modules/.bin/tsx scripts/backfill-lead-items.ts [--apply]
// Leads that already have items are skipped, so it is safe to run again.
import { Pool } from 'pg';

const apply = process.argv.includes('--apply');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

interface Parsed {
  name: string;
  priceCents: bigint;
}

/** Lines look like "- BATTEUR A MAIN — 94 832 DA". The thousands separator is a (narrow) no-break space. */
export function parseNote(body: string): Parsed[] {
  const out: Parsed[] = [];
  for (const line of body.split('\n')) {
    if (!line.startsWith('- ')) continue;
    const rest = line.slice(2);
    const cut = rest.lastIndexOf(' — ');
    if (cut < 0) continue;
    const digits = rest.slice(cut + 3).replace(/\D/g, '');
    const name = rest.slice(0, cut).trim();
    if (!name || !digits) continue;
    out.push({ name, priceCents: BigInt(digits) * 100n });
  }
  return out;
}

async function main(): Promise<void> {
  const pool = new Pool({ connectionString: url });
  try {
    const { rows } = await pool.query<{ company_id: string; record_id: string; body: string }>(
      `select m.company_id, m.record_id, m.body
         from messages m
        where m.entity = 'crm.lead' and m.body like 'Demande de financement (Revora Facilité)%'
          and not exists (select 1 from lead_items i where i.lead_id = m.record_id)`,
    );
    let leadsFilled = 0;
    for (const row of rows) {
      const items = parseNote(row.body);
      console.log(`lead ${row.record_id}: ${items.length} item(s)`);
      for (const i of items) console.log(`  - ${i.name} | ${i.priceCents / 100n} DZD`);
      if (!apply || items.length === 0) continue;
      const client = await pool.connect();
      try {
        await client.query('begin');
        for (const [position, i] of items.entries()) {
          await client.query(
            `insert into lead_items (company_id, lead_id, name, quantity, unit_price_cents, position) values ($1, $2, $3, 1, $4, $5)`,
            [row.company_id, row.record_id, i.name, i.priceCents.toString(), position],
          );
        }
        await client.query('commit');
        leadsFilled += 1;
      } catch (e) {
        await client.query('rollback');
        throw e;
      } finally {
        client.release();
      }
    }
    console.log(apply ? `Inserted items for ${leadsFilled} lead(s).` : 'Dry run: nothing written. Re-run with --apply.');
  } finally {
    await pool.end();
  }
}

void main();
