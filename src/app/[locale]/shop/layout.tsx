import type { ReactNode } from 'react';
import { IntlScope } from '@/i18n/intl-scope';

export default function ShopLayout({ children }: { children: ReactNode }) {
  return <IntlScope namespaces={['website']}>{children}</IntlScope>;
}
