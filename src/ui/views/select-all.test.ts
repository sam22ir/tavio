// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { syncDuplicateTicks } from './select-all';

function page(ids: string[]): HTMLFormElement {
  document.body.innerHTML = `<form id="f"></form>
    <table>${ids.map((id) => `<tr><td><input type="checkbox" name="ids" value="${id}" form="f"></td></tr>`).join('')}</table>
    <ul>${ids.map((id) => `<li><input type="checkbox" name="ids" value="${id}" form="f"></li>`).join('')}</ul>`;
  return document.getElementById('f') as HTMLFormElement;
}
const boxes = (value: string) => [...document.querySelectorAll<HTMLInputElement>(`input[value="${value}"]`)];

describe('select all, then untick one row', () => {
  it('leaves the unticked lead out of what the form submits', () => {
    const form = page(['a', 'b', 'c']);
    for (const box of document.querySelectorAll<HTMLInputElement>('input[name=ids]')) box.checked = true;

    const rowB = boxes('b')[0]!;
    rowB.checked = false;
    syncDuplicateTicks(document, 'ids', rowB);

    expect(boxes('b').map((b) => b.checked)).toEqual([false, false]);
    expect(new Set(new FormData(form).getAll('ids'))).toEqual(new Set(['a', 'c']));
  });

  it('also works from the mobile copy', () => {
    const form = page(['a', 'b']);
    for (const box of document.querySelectorAll<HTMLInputElement>('input[name=ids]')) box.checked = true;
    const mobileA = boxes('a')[1]!;
    mobileA.checked = false;
    syncDuplicateTicks(document, 'ids', mobileA);
    expect(new Set(new FormData(form).getAll('ids'))).toEqual(new Set(['b']));
  });
});
