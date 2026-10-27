import type { ReactNode } from 'react';
import { cn } from '@/ui/lib/cn';

/**
 * Entrances are pure CSS (scroll-driven `animation-timeline: view()`, see site.css): content is in the HTML,
 * visible without script, and simply static where the browser lacks the feature or reduced motion is asked for.
 * `Reveal` lifts one block; `RevealList` + `RevealItem` stagger the children of a list by position.
 */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <div className={cn('s-rise', className)} style={delay ? ({ '--s-delay': `${delay}s` } as React.CSSProperties) : undefined}>
      {children}
    </div>
  );
}

/** List whose `RevealItem` children rise in one after another. */
export function RevealList({ children, className, as = 'ul' }: { children: ReactNode; className?: string; as?: 'ul' | 'div' }) {
  const Tag = as;
  return <Tag className={cn('s-stagger', className)}>{children}</Tag>;
}

/** Child of `RevealList`. */
export function RevealItem({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cn('s-rise', className)}>{children}</li>;
}
