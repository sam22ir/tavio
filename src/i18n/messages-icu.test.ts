import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

// A stray `{` or `}` in a message (JSON examples, set notation) is parsed as an ICU argument and fails at runtime with
// IntlError INVALID_MESSAGE. Literal braces must be quoted: '{...}'. This checks the automation namespace in every locale.
const ROOT = join(process.cwd(), 'messages');

function leaves(value: unknown, path: string[], out: string[]) {
  if (typeof value === 'string') out.push(path.join('.'));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) leaves(v, [...path, k], out);
}

describe('automation messages are valid ICU', () => {
  for (const locale of readdirSync(ROOT)) {
    it(`${locale}/automation.json has no unquoted braces`, () => {
      const automation = JSON.parse(readFileSync(join(ROOT, locale, 'automation.json'), 'utf8'));
      const invalid: string[] = [];
      const t = createTranslator({
        locale,
        messages: { automation },
        namespace: 'automation',
        // The automation namespace has no real ICU arguments, so any error (INVALID_MESSAGE, MISSING_VALUE) is an unquoted brace.
        onError: (error) => {
          invalid.push(error.message);
        },
      });
      const paths: string[] = [];
      leaves(automation, [], paths);
      for (const path of paths) {
        (t as unknown as (key: string) => string)(path);
      }
      expect(invalid).toEqual([]);
    });
  }
});
