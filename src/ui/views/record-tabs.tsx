'use client';

import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/primitives/tabs';

export interface RecordTab {
  value: string;
  label: string;
  content: ReactNode;
}

/** Tabs for a record page. Every panel stays mounted, so switching tabs keeps unsaved form input. */
export function RecordTabs({ tabs }: { tabs: RecordTab[] }) {
  return (
    // The tab strip is full width on phones and only as wide as its tabs from sm up.
    <Tabs defaultValue={tabs[0]?.value} className="flex min-w-0 flex-col gap-4 sm:[&_.tabs\_\_list-container]:max-w-full sm:[&_.tabs\_\_list-container]:self-start">
      <TabsList className="sm:[&_[role=tab]]:min-w-28">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value}>
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} forceMount>
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
