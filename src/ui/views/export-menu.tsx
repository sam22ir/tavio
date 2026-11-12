'use client';

import { Dropdown } from '@heroui/react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/ui/primitives/button';

interface ExportMenuProps {
  /** Trigger label. */
  label: string;
  items: { href: string; label: string }[];
}

/** Export dropdown on HeroUI's Dropdown. Items are plain links with `download`, so React Aria does not route them client-side and the file downloads. */
export function ExportMenu({ label, items }: ExportMenuProps) {
  return (
    <Dropdown>
      <Button type="button" variant="outline">
        {label}
        <ChevronDown aria-hidden="true" className="size-3.5 opacity-60" />
      </Button>
      <Dropdown.Popover placement="bottom end" className="min-w-56 rounded-2xl">
        <Dropdown.Menu aria-label={label}>
          {items.map((item) => (
            <Dropdown.Item key={item.href} id={item.href} href={item.href} download textValue={item.label}>
              {item.label}
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
