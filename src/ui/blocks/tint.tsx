import type { LucideIcon } from 'lucide-react';
import { Chip } from '@heroui/react';
import { cn } from '@/ui/lib/cn';

export type Tint = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'violet';

/** Pastel tint + deep tone of one hue (tokens in globals.css). Used for icon tiles, chips and feed rows. */
export const TINT: Record<Tint, string> = {
  success: 'bg-tint-success text-tint-success-fg',
  warning: 'bg-tint-warning text-tint-warning-fg',
  danger: 'bg-tint-danger text-tint-danger-fg',
  info: 'bg-tint-info text-tint-info-fg',
  neutral: 'bg-tint-neutral text-tint-neutral-fg',
  violet: 'bg-tint-violet text-tint-violet-fg',
};

export function TintIcon({ icon: Icon, tint = 'info', className }: { icon: LucideIcon; tint?: Tint; className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', TINT[tint], className)}>
      <Icon className="size-5" />
    </span>
  );
}

/** HeroUI Chip colour per tint (soft variant). Violet has no HeroUI colour, so it keeps its own tint classes on a default chip. */
const CHIP_COLOR = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  info: 'accent',
  neutral: 'default',
  violet: 'default',
} as const satisfies Record<Tint, 'success' | 'warning' | 'danger' | 'accent' | 'default'>;

export function StatusChip({ tint = 'neutral', children, className }: { tint?: Tint; children: React.ReactNode; className?: string }) {
  return (
    <Chip color={CHIP_COLOR[tint]} variant="soft" className={cn('gap-1 px-2 leading-4 whitespace-nowrap', tint === 'violet' && TINT.violet, className)}>
      {children}
    </Chip>
  );
}
