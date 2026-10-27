import Image from 'next/image';
import { screenSrc } from './DeviceFrame';
import { RevealItem, RevealList } from './motion/Reveal';

const SCREENS = ['dashboard', 'crm-kanban', 'invoice', 'pos'] as const;

/**
 * Four real Revora screens side by side, each cropped to the same 4:3 window on its top-left corner.
 * Used where a text page needs the product on it; the screens are the app's own screenshots.
 */
export function ScreenStrip({ locale, className }: { locale: string; className?: string }) {
  return (
    <RevealList className={`grid grid-cols-2 gap-1.5 md:grid-cols-4 ${className ?? ''}`}>
      {SCREENS.map((name) => (
        <RevealItem key={name} className="aspect-[4/3] overflow-hidden bg-[var(--s-tone)]">
          <Image
            src={screenSrc(name, locale)}
            alt=""
            width={1440}
            height={900}
            sizes="(min-width: 768px) 25vw, 50vw"
            className="h-full w-full object-cover object-left-top"
          />
        </RevealItem>
      ))}
    </RevealList>
  );
}
