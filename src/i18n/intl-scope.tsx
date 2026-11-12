import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';

type Tree = { [key: string]: unknown };

function isTree(value: unknown): value is Tree {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Copies the subtree at a dotted path (`site.nav`) from `source` into `target`, keeping the same nesting. */
function copyPath(source: Tree, target: Tree, path: string): void {
  const keys = path.split('.');
  let from: unknown = source;
  let to: Tree = target;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]!;
    if (!isTree(from) || !(key in from)) return;
    const next = from[key];
    if (i === keys.length - 1) {
      to[key] = next;
      return;
    }
    if (!isTree(to[key])) to[key] = {};
    to = to[key] as Tree;
    from = next;
  }
}

/**
 * Sends only the named message namespaces (top-level or dotted, e.g. `auth`, `site.nav`) to the client components below.
 * A client component that calls useTranslations() for a namespace not listed here fails at runtime, so list every one it uses.
 * `exclude` instead sends everything except those top-level namespaces (for the staff app, which calls useTranslations() without a namespace).
 */
export async function IntlScope({
  namespaces,
  exclude,
  children,
}: {
  namespaces?: readonly string[];
  exclude?: readonly string[];
  children: ReactNode;
}) {
  const all = (await getMessages()) as Tree;
  let messages: Tree;
  if (namespaces) {
    messages = {};
    for (const path of namespaces) copyPath(all, messages, path);
  } else {
    messages = Object.fromEntries(Object.entries(all).filter(([key]) => !exclude?.includes(key)));
  }
  return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
}

/** Namespaces only the public marketing site uses; the staff app never reads them on the client. */
export const SITE_NAMESPACES = ['site', 'site_company', 'site_features', 'site_pricing', 'site_services'] as const;
