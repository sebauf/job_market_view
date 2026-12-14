/**
 * Double de `next/link` (branché dans `vitest.setup.ts`).
 *
 * `Link` devient un simple `<a>` ; `useLinkStatus` renvoie un état réglable,
 * pour tester l'indicateur de chargement d'un lien sans routeur Next.js.
 */
import React from 'react';

let pending = false;

export const linkMock = {
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
    React.createElement('a', { href, ...rest }, children),
  useLinkStatus: () => ({ pending }),
  /** Simule une navigation en attente (`true`) ou terminée (`false`). */
  __setPending(next: boolean) {
    pending = next;
  },
  __reset() {
    pending = false;
  },
};
