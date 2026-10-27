import { describe, expect, it } from 'vitest';
import { dealerScopeGuc, membershipScopeError } from './dealer-scope';

const DEALER = '3F2504E0-4F89-41D3-9A0C-0305E82C3301';

describe('membershipScopeError', () => {
  it('refuses a dealer role without a dealer', () => {
    expect(membershipScopeError('dealer', null)).not.toBeNull();
  });

  it('refuses a dealer binding on a non-dealer role', () => {
    for (const roleKey of ['owner', 'admin', 'manager', 'staff', 'custom']) {
      expect(membershipScopeError(roleKey, DEALER)).not.toBeNull();
    }
  });

  it('accepts a dealer role bound to a dealer, and staff roles without one', () => {
    expect(membershipScopeError('dealer', DEALER)).toBeNull();
    for (const roleKey of ['owner', 'admin', 'manager', 'staff']) {
      expect(membershipScopeError(roleKey, null)).toBeNull();
    }
  });
});

describe('dealerScopeGuc', () => {
  it("maps staff (no dealer) to 'all'", () => {
    expect(dealerScopeGuc(null)).toBe('all');
  });

  it('maps a dealer to its lowercase uuid, so it matches dealer_id::text', () => {
    expect(dealerScopeGuc(DEALER)).toBe(DEALER.toLowerCase());
  });
});
