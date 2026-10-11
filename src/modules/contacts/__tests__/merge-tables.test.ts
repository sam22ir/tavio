import * as fs from 'node:fs';
import * as path from 'node:path';
import { getTableColumns, getTableName, is, Table } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { PARTNER_REFERENCES } from '../service/merge';

// Every schema.ts under src/modules and the core db schema files. A new partner_id column must be listed in PARTNER_REFERENCES.
function schemaFiles(): string[] {
  const root = path.resolve(__dirname, '../../../');
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name === 'schema.ts') out.push(f);
    }
  };
  walk(path.join(root, 'modules'));
  for (const e of fs.readdirSync(path.join(root, 'core/db/schema'))) {
    if (e.endsWith('.ts') && e !== 'index.ts') out.push(path.join(root, 'core/db/schema', e));
  }
  return out;
}

describe('merge reference list', () => {
  it('lists every table with a partner_id column in the drizzle schemas', async () => {
    const found = new Set<string>();
    for (const file of schemaFiles()) {
      const mod: Record<string, unknown> = await import(file);
      for (const v of Object.values(mod)) {
        if (!is(v, Table)) continue;
        const cols = getTableColumns(v);
        const col = (cols as Record<string, { name: string }>).partnerId;
        if (col) found.add(`${getTableName(v)}.${col.name}`);
      }
    }
    const listed = new Set(PARTNER_REFERENCES.map((r) => `${r.table}.${r.column}`));
    expect([...found].filter((k) => !listed.has(k))).toEqual([]);
    expect([...listed].filter((k) => !found.has(k))).toEqual([]);
  });

  it('has no duplicate entries', () => {
    const keys = PARTNER_REFERENCES.map((r) => `${r.table}.${r.column}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
