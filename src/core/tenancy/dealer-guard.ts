// App-level deny-by-default for dealer users. Pure decisions: the callers (defineAction, withPageCtx, loadShell,
// tenantForUser, the shell's app list) do the I/O and act on the result.
//
// A dealer user reaches only the products module. Everything else is refused unless a caller explicitly opts in,
// so a new page or action is closed to dealers until someone decides otherwise.

import { DEALER_SCOPE_ALL } from './dealer-scope';

/** Where a dealer user is sent when a page is not theirs. */
export const DEALER_HOME_PATH = '/products';

/** The only module a dealer user may use. */
export const DEALER_MODULE = 'products';

/** Whether a server action of `module` (undefined when the action names none) may run for this tenant. */
export function dealerMayRunAction(dealerId: string | null, module: string | undefined): boolean {
  if (dealerId === null) return true;
  return module === DEALER_MODULE;
}

/** Whether a page may render for this tenant. Pages opt in with allowDealer; products pages are the only opt-ins. */
export function dealerMayRenderPage(dealerId: string | null, allowDealer: boolean): boolean {
  return dealerId === null || allowDealer;
}

/** Whether a launcher app is shown in the shell for this tenant. */
export function dealerMayShowApp(dealerId: string | null, appId: string): boolean {
  return dealerId === null || appId === DEALER_MODULE;
}

/** The GUC value a tenant carries, for logs and tests. */
export function tenantScopeLabel(dealerId: string | null): string {
  return dealerId === null ? DEALER_SCOPE_ALL : 'dealer';
}
