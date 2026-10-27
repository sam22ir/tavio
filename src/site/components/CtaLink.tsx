import Link from 'next/link';
import { cn } from '@/ui/lib/cn';

const ARROW = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="square" className="s-flip-rtl" aria-hidden>
    <path d="M7 17 17 7M9 7h8v8" />
  </svg>
);

/**
 * Flat square action. `dark` and `accent` are filled; `light` is the quiet underlined link,
 * and becomes a white block on a night field via `solid`. Always a real anchor.
 */
export function CtaLink({
  href,
  label,
  variant = 'dark',
  arrow = true,
  solid = false,
  className,
}: {
  href: string;
  label: string;
  variant?: 'dark' | 'light' | 'accent';
  arrow?: boolean;
  solid?: boolean;
  className?: string;
}) {
  return (
    <Link href={href} className={cn('s-btn', `s-btn-${variant}`, solid && 's-btn-solid', className)}>
      <span>{label}</span>
      {arrow ? <span className="s-btn-icon">{ARROW}</span> : null}
    </Link>
  );
}
