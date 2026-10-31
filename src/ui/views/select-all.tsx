'use client';

import { useEffect, useRef } from 'react';

/**
 * A row is rendered twice (desktop table and mobile card) and both copies carry the same value. When one copy changes,
 * the other follows, so a hidden copy can never keep a lead ticked after the user unticked it.
 */
export function syncDuplicateTicks(root: ParentNode, name: string, changed: HTMLInputElement): void {
  for (const other of root.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`)) {
    if (other !== changed && other.value === changed.value) other.checked = changed.checked;
  }
}

/**
 * Header checkbox for a list whose rows carry `<input type="checkbox" name={name}>`. Ticks or clears every row, and
 * shows the in-between state when only some are ticked. Works with plain DOM, so the rows stay server-rendered.
 */
export function SelectAll({ name, label }: { name: string; label: string }) {
  const box = useRef<HTMLInputElement>(null);
  const rows = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`)];

  useEffect(() => {
    const sync = () => {
      const all = rows();
      const ticked = all.filter((r) => r.checked).length;
      if (box.current) {
        box.current.checked = all.length > 0 && ticked === all.length;
        box.current.indeterminate = ticked > 0 && ticked < all.length;
      }
    };
    // Capture phase: runs before other change listeners, so they always see the copies in agreement.
    const mirror = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLInputElement && t.type === 'checkbox' && t.name === name) syncDuplicateTicks(document, name, t);
    };
    document.addEventListener('change', mirror, true);
    document.addEventListener('change', sync);
    return () => {
      document.removeEventListener('change', mirror, true);
      document.removeEventListener('change', sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <input
      ref={box}
      type="checkbox"
      aria-label={label}
      className="size-4 cursor-pointer"
      onChange={(e) => {
        for (const row of rows()) row.checked = e.currentTarget.checked;
        document.dispatchEvent(new Event('change'));
      }}
    />
  );
}
