import { describe, expect, it } from 'vitest';
import { manifest } from '../manifest';
import { buildOpenApiDocument } from '../service/openapi';

describe('platform manifest', () => {
  it('declares module_id-prefixed permissions with allowed verbs', () => {
    for (const perm of manifest.permissions) {
      expect(perm.startsWith('platform.')).toBe(true);
      expect(perm).toMatch(/\.(read|write)$/);
    }
  });

  it('only depends on modules built before this one', () => {
    expect(manifest.depends).toEqual(['contacts', 'products']);
  });

  it('places the settings menu at order 95', () => {
    expect(manifest.menus[0]).toMatchObject({ href: '/settings/platform', order: 95 });
  });
});

describe('openapi document', () => {
  it('lists every public path with its scope', () => {
    const doc = buildOpenApiDocument('https://tavio.example');
    const paths = doc.paths as Record<string, Record<string, { 'x-scope'?: string }>>;
    // Revora Cash paths are checked in their own test below.
    expect(Object.keys(paths).filter((p) => !p.startsWith('/api/v1/cash/')).sort()).toEqual([
      '/api/v1/auth/verify',
      '/api/v1/categories',
      '/api/v1/categories/{id}',
      '/api/v1/contacts',
      '/api/v1/finance-settings',
      '/api/v1/invoices',
      '/api/v1/leads',
      '/api/v1/leads/{id}',
      '/api/v1/openapi.json',
      '/api/v1/products',
      '/api/v1/products/{id}',
      '/api/v1/quote',
    ]);
    expect(paths['/api/v1/finance-settings']?.put?.['x-scope']).toBe('settings:write');
    expect(paths['/api/v1/leads/{id}']?.get?.['x-scope']).toBe('leads:read');
    expect(paths['/api/v1/products']?.post?.['x-scope']).toBe('products:write');
    expect(paths['/api/v1/leads']?.post?.['x-scope']).toBe('leads:write');
  });
});

describe('openapi cash paths', () => {
  it('lists every cash route with the scope the route table checks', () => {
    const doc = buildOpenApiDocument('https://tavio.example');
    const paths = doc.paths as Record<string, Record<string, { 'x-scope'?: string }>>;
    const cash = Object.keys(paths).filter((p) => p.startsWith('/api/v1/cash/')).sort();
    expect(cash).toEqual([
      '/api/v1/cash/balances',
      '/api/v1/cash/collections',
      '/api/v1/cash/collections/{id}',
      '/api/v1/cash/collections/{id}/assign',
      '/api/v1/cash/collections/{id}/cancel',
      '/api/v1/cash/collections/{id}/collect',
      '/api/v1/cash/collections/{id}/fail',
      '/api/v1/cash/collections/{id}/receive',
      '/api/v1/cash/couriers',
      '/api/v1/cash/dealers',
      '/api/v1/cash/dealers/{id}/statement',
      '/api/v1/cash/deposits',
      '/api/v1/cash/deposits/{id}/reverse',
      '/api/v1/cash/payouts',
      '/api/v1/cash/payouts/{id}/reverse',
      '/api/v1/cash/remittances',
    ]);
    for (const path of cash) {
      for (const [method, op] of Object.entries(paths[path] ?? {})) {
        expect(op['x-scope'], `${method} ${path}`).toBe(method === 'get' ? 'cash:read' : 'cash:write');
      }
    }
  });
});
