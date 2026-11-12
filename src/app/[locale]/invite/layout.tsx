import type { ReactNode } from 'react';
import { IntlScope } from '@/i18n/intl-scope';

export default function InviteLayout({ children }: { children: ReactNode }) {
  return <IntlScope namespaces={['team']}>{children}</IntlScope>;
}
