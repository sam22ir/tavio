'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';

export interface Pillar {
  slug: string;
  title: string;
  body: string;
  modules: string[];
  href: string;
}

const TONES = [
  'bg-[#E8EFFC] text-[color:var(--s-ink)]',
  'bg-[#D6E3FA] text-[color:var(--s-ink)]',
  'bg-[#A9C4FF] text-[color:var(--s-ink)]',
  'bg-[var(--s-accent)] text-white',
  'bg-[var(--s-night)] text-white',
];

/**
 * The five growth pillars as one bar of five segments (the live part of the home page): pick a segment and its
 * description and modules open underneath. Arrow keys move between segments. Without script, every pillar is shown
 * in full, one under the other.
 */
export function PillarBar({ pillars }: { pillars: Pillar[] }) {
  const [active, setActive] = useState(0);
  // False while prerendering, true once hydrated: without script every pillar stays visible.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const dir = (document.dir === 'rtl' ? -1 : 1) * (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0);
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + pillars.length) % pillars.length;
    setActive(next);
    document.getElementById(`pillar-tab-${next}`)?.focus();
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div role="tablist" className="s-bar" aria-orientation="horizontal">
        {pillars.map((p, i) => (
          <button
            key={p.slug}
            id={`pillar-tab-${i}`}
            type="button"
            role="tab"
            aria-selected={active === i}
            aria-controls={`pillar-panel-${i}`}
            tabIndex={active === i ? 0 : -1}
            onClick={() => setActive(i)}
            onKeyDown={(e) => onKey(e, i)}
            className={`flex min-h-[7rem] items-end p-4 text-start font-semibold [font-size:clamp(1.125rem,1.65vw,1.75rem)] leading-[1.05] tracking-[-0.02em] transition-[flex-grow,transform] duration-500 md:min-h-[12rem] md:p-5 ${TONES[i % TONES.length]} ${active === i ? 'md:!flex-[1.6] md:-translate-y-0' : 'md:opacity-95'}`}
          >
            {p.title}
          </button>
        ))}
      </div>
      {pillars.map((p, i) => (
        <div
          key={p.slug}
          id={`pillar-panel-${i}`}
          role="tabpanel"
          aria-labelledby={`pillar-tab-${i}`}
          hidden={ready && active !== i}
          className="s-panel mt-0 grid gap-8 p-6 md:grid-cols-12 md:gap-10 md:p-10"
        >
          <p className="s-lead md:col-span-6">{p.body}</p>
          <ul className="flex flex-col gap-2 text-[1.125rem] md:col-span-3 md:col-start-7">
            {p.modules.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <Link href={p.href} className="s-link self-end text-[1.125rem] md:col-span-2 md:col-start-11 md:justify-self-end" aria-label={p.title}>
            {p.title} <span aria-hidden className="s-flip-rtl inline-block">&rarr;</span>
          </Link>
        </div>
      ))}
    </div>
  );
}
