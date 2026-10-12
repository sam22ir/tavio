'use server';

import { getLocale } from 'next-intl/server';
import type { Locale } from '@/core/ctx';
import { withTenant } from '@/core/db/tenant';
import { uploadFile } from '@/core/files/service';
import { tenantForUser } from '@/core/tenancy/tenant-access';
import { defineAction, toFormAction } from '@/core/actions/define-action';
import type { FormState } from '@/core/entities/types';
import { archiveProduct, createProduct, productInput, productUpdateInput, setProductImage, updateProduct } from './service/products';
import { categoryInput, createCategory } from './service/categories';
import { z } from 'zod';

const MODULE = 'products';

export const createProductAction = defineAction(
  { perm: 'products.product.write', schema: productInput, module: MODULE },
  (ctx, input) => createProduct(ctx, input),
);

export const updateProductAction = defineAction(
  { perm: 'products.product.write', schema: productUpdateInput, module: MODULE },
  (ctx, input) => updateProduct(ctx, input),
);

export const archiveProductAction = defineAction(
  { perm: 'products.product.write', schema: z.object({ id: z.uuid() }), module: MODULE },
  (ctx, input) => archiveProduct(ctx, input.id),
);

export const createCategoryAction = defineAction(
  { perm: 'products.category.write', schema: categoryInput, module: MODULE },
  (ctx, input) => createCategory(ctx, input),
);

// Form handlers for <form action> / useActionState. Redirects are prefixed with the current locale.
const createProductForm = toFormAction(createProductAction, {
  schema: productInput,
  redirectTo: (v) => `/products/${v.id}`,
});
const updateProductForm = toFormAction(updateProductAction, {
  schema: productUpdateInput,
  redirectTo: () => '/products',
});

async function withLocale(state: FormState): Promise<FormState> {
  if (!state.redirectTo) return state;
  return { ...state, redirectTo: `/${await getLocale()}${state.redirectTo}` };
}

export async function createProductFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  return withLocale(await createProductForm(prev, fd));
}

export async function updateProductFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  return withLocale(await updateProductForm(prev, fd));
}

/** Uploads a product image (JPEG, PNG or WebP) and makes it the main image. Form fields: productId, image. */
export async function uploadProductImageFormAction(prev: FormState, fd: FormData): Promise<FormState> {
  const locale = (await getLocale()) as Locale;
  const productId = fd.get('productId');
  const image = fd.get('image');
  if (typeof productId !== 'string' || !/^[0-9a-f-]{36}$/i.test(productId)) return { ok: false, message: 'products.images.errors.notFound' };
  if (!(image instanceof File) || image.size === 0) return { ok: false, message: 'products.images.errors.required' };

  const tenant = await tenantForUser({ locale });
  if (!tenant.ok) return { ok: false, message: 'products.images.errors.session' };
  const bytes = new Uint8Array(await image.arrayBuffer());
  const result = await withTenant(tenant.value, async (ctx) => {
    const up = await uploadFile(ctx, {
      entity: 'products.product',
      recordId: productId,
      fileName: image.name || 'image',
      contentType: image.type,
      bytes,
      kind: 'product_image',
    });
    if (!up.ok) return { ok: false, message: up.error.code === 'VALIDATION' ? 'products.images.errors.invalid' : 'products.images.errors.save' };
    const set = await setProductImage(ctx, productId, up.value.id);
    if (!set.ok) return { ok: false, message: 'products.images.errors.save' };
    return { ok: true, message: 'products.images.saved' };
  });
  return { ...prev, ...result };
}
