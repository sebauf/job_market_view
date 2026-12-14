'use client';

import { useLinkStatus } from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { Spinner } from './Spinner';

/**
 * Indicateur de chargement d'un lien interne (`next/link`), **à placer à
 * l'intérieur** du `<Link>` : `useLinkStatus` (Next.js 15.3+) dit si la
 * navigation déclenchée par *ce* lien attend encore la réponse du serveur.
 * Les pages lisent toutes le backend à la requête : sans retour visuel, un
 * toucher semble ne rien faire pendant une à plusieurs secondes.
 *
 * - au repos, affiche `idle` (rien par défaut, ou par exemple l'icône d'un
 *   onglet, le numéro d'une page) ;
 * - en attente, affiche la roue à sa place et pose `aria-busy="true"` sur le
 *   lien, que `globals.css` utilise pour le curseur et l'atténuation.
 *
 * Le lien parent reste un composant serveur : seul ce petit morceau tourne
 * côté client. Sans JavaScript, le lien marche normalement, sans indicateur.
 */
export function LinkPending({ idle = null, className }: { idle?: ReactNode; className?: string }) {
  const { pending } = useLinkStatus();
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const link = marker.current?.closest('a');
    if (!link) return;
    if (pending) link.setAttribute('aria-busy', 'true');
    else link.removeAttribute('aria-busy');
  }, [pending]);

  return (
    <span ref={marker} className="contents" data-link-pending={pending ? '' : undefined}>
      {pending ? <Spinner className={className} /> : idle}
    </span>
  );
}
