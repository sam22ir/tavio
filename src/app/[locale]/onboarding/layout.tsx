import type { ReactNode } from 'react';
import { IntlScope } from '@/i18n/intl-scope';

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return <IntlScope namespaces={['onboarding']}>{children}</IntlScope>;
}
