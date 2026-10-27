// Dealer scope rules. Pure: no database access, so the decisions can be unit-tested.

export const DEALER_ROLE_KEY = 'dealer';

/**
 * Value of the app.dealer_id GUC for staff. Every dealer-scoped RLS policy reads it: 'all' sees every row,
 * a dealer uuid sees that dealer's rows, and anything else (unset or empty) sees none.
 */
export const DEALER_SCOPE_ALL = 'all';

/**
 * Why a membership's role and dealer binding do not fit together, or null when they do. A dealer role needs a
 * dealer, and a dealer binding needs the dealer role.
 */
export function membershipScopeError(roleKey: string, dealerId: string | null): string | null {
  if (roleKey === DEALER_ROLE_KEY && dealerId === null) return 'dealer membership has no dealer';
  if (roleKey !== DEALER_ROLE_KEY && dealerId !== null) return 'dealer binding on a non-dealer membership';
  return null;
}

/** The GUC value withTenant sets for a tenant: 'all' for staff, the lowercase dealer uuid otherwise. */
export function dealerScopeGuc(dealerId: string | null): string {
  return dealerId === null ? DEALER_SCOPE_ALL : dealerId.toLowerCase();
}
