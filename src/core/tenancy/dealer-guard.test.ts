import { describe, expect, it } from 'vitest';
import { dealerMayRenderPage, dealerMayRunAction, dealerMayShowApp } from './dealer-guard';

const DEALER = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('dealerMayRunAction', () => {
  it('lets staff run any action, module or not', () => {
    expect(dealerMayRunAction(null, undefined)).toBe(true);
    expect(dealerMayRunAction(null, 'crm')).toBe(true);
  });

  it('lets a dealer run only products actions', () => {
    expect(dealerMayRunAction(DEALER, 'products')).toBe(true);
    expect(dealerMayRunAction(DEALER, 'contacts')).toBe(false);
    expect(dealerMayRunAction(DEALER, 'sales')).toBe(false);
  });

  it('denies a dealer an action that names no module (deny by default)', () => {
    expect(dealerMayRunAction(DEALER, undefined)).toBe(false);
    expect(dealerMayRunAction(DEALER, '')).toBe(false);
  });
});

describe('dealerMayRenderPage', () => {
  it('renders every page for staff', () => {
    expect(dealerMayRenderPage(null, false)).toBe(true);
  });

  it('renders a page for a dealer only when it opts in', () => {
    expect(dealerMayRenderPage(DEALER, false)).toBe(false);
    expect(dealerMayRenderPage(DEALER, true)).toBe(true);
  });
});

describe('dealerMayShowApp', () => {
  it('shows every app to staff and only products to a dealer', () => {
    expect(dealerMayShowApp(null, 'crm')).toBe(true);
    expect(dealerMayShowApp(DEALER, 'products')).toBe(true);
    expect(dealerMayShowApp(DEALER, 'crm')).toBe(false);
    expect(dealerMayShowApp(DEALER, 'settings')).toBe(false);
  });
});
