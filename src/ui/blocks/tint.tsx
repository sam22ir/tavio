import type { LucideIcon } from 'lucide-react';
import { Chip } from '@heroui/react';
import { cn } from '@/ui/lib/cn';
import { Avatar, AvatarFallback } from '@/ui/primitives/avatar';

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

/** Round icon tile: a HeroUI Avatar whose fallback carries the tint and an icon. */
export function TintIcon({ icon: Icon, tint = 'info', className }: { icon: LucideIcon; tint?: Tint; className?: string }) {
  return (
    <Avatar aria-hidden="true" className={cn('size-10', className)}>
      <AvatarFallback className={TINT[tint]}>
        <Icon className="size-5" />
      </AvatarFallback>
    </Avatar>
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
