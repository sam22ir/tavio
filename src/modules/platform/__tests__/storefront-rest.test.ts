import { describe, expect, it } from 'vitest';
import { centsToDzdText } from '@/modules/products/service/products';
import { financeSettingsPatch } from '@/modules/credit_sales/service/finance';
import { SCOPE_PERMS, categoryPatchBody, productBody, productPatchBody, quoteQuery } from '../service/rest';
import { API_SCOPES } from '../constants';

describe('storefront REST bodies', () => {
  it('keeps the legacy POST /products body valid and leaves storefront fields unset', () => {
    const parsed = productBody.parse({ name: 'Lave-linge', kind: 'goods', uomId: '6f1c8a5e-6a2b-4c3d-8e9f-0a1b2c3d4e5f', salePrice: '112000' });
    expect(parsed.published).toBeUndefined();
    expect(parsed.photos).toBeUndefined();
    expect(parsed.cost).toBe('0');
  });

  it('accepts storefront fields on POST /products', () => {
    const parsed = productBody.safeParse({
      name: 'Frigo', kind: 'goods', uomId: '6f1c8a5e-6a2b-4c3d-8e9f-0a1b2c3d4e5f', salePrice: '96000',
      published: true, photos: ['https://cdn.example.com/a.jpg'], badges: ['Promo'], nameAr: 'ثلاجة',
    });
    expect(parsed.success).toBe(true);
  });

  it('PUT/PATCH product: partial, strict, centimes for salePriceCents', () => {
    expect(productPatchBody.safeParse({ published: true, salePriceCents: '11200000' }).success).toBe(true);
    expect(productPatchBody.safeParse({}).success).toBe(true);
    expect(productPatchBody.safeParse({ salePriceCents: '112000.00' }).success).toBe(false);
    expect(productPatchBody.safeParse({ photos: ['not a url'] }).success).toBe(false);
    expect(productPatchBody.safeParse({ kind: 'service' }).success).toBe(false);
  });

  it('category PATCH is strict', () => {
    expect(categoryPatchBody.safeParse({ name: 'Électroménager', parentId: null }).success).toBe(true);
    expect(categoryPatchBody.safeParse({ unknown: 1 }).success).toBe(false);
  });

  it('quote query needs integer centimes and an integer month count', () => {
    expect(quoteQuery.safeParse({ cashCents: '20800000', months: '36' }).success).toBe(true);
    expect(quoteQuery.safeParse({ cashCents: '208000.5', months: '36' }).success).toBe(false);
    expect(quoteQuery.safeParse({ cashCents: '20800000', months: '0' }).success).toBe(false);
  });

  it('finance settings PUT body is strict', () => {
    expect(financeSettingsPatch.safeParse({ marginPercentPerYear: '8.5', minBasketCents: '4000000' }).success).toBe(true);
    expect(financeSettingsPatch.safeParse({ marginPercentPerYear: 8 }).success).toBe(false);
    expect(financeSettingsPatch.safeParse({ salary: 1 }).success).toBe(false);
  });
});

describe('scopes', () => {
  it('registers the new scopes and maps them to permissions', () => {
    expect(API_SCOPES).toEqual(expect.arrayContaining(['leads:read', 'settings:read', 'settings:write']));
    expect(SCOPE_PERMS['leads:read']).toEqual(['crm.lead.read']);
    expect(SCOPE_PERMS['products:read']).toContain('products.category.read');
    expect(SCOPE_PERMS['products:write']).toContain('products.category.write');
    expect(SCOPE_PERMS['settings:write']).toContain('credit_sales.contract.write');
  });
});

describe('centsToDzdText', () => {
  it('formats centimes as DZD text that parseDzd reads back', () => {
    expect(centsToDzdText(BigInt(20800000))).toBe('208000.00');
    expect(centsToDzdText(BigInt(5))).toBe('0.05');
    expect(centsToDzdText(BigInt(11250))).toBe('112.50');
  });
});
