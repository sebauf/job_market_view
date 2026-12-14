'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { Spinner } from './Spinner';

/**
 * Bouton d'envoi qui montre que la réponse est en route : roue de
 * chargement, libellé d'attente (`pendingLabel`, « Recherche… ») et
 * `aria-busy`. Il couvre les deux sortes de formulaires du site :
 *
 * - **formulaire HTML classique** (`method="get"`, filtres des offres,
 *   « Demander ») : le navigateur charge une nouvelle page, React n'en sait
 *   rien. On écoute donc l'événement `submit` du formulaire, émis seulement
 *   une fois la saisie validée, et l'on ne s'allume que si c'est *ce* bouton
 *   qui a envoyé (`event.submitter`) : le panneau des filtres en a deux ;
 * - **Server Action** (connexion, déconnexion) : React gère l'envoi et
 *   `useFormStatus` dit quand il est en cours.
 *
 * Retour arrière : le navigateur peut ressortir la page de son cache
 * (« bfcache ») telle qu'on l'a quittée, roue comprise ; `pageshow` avec
 * `persisted` la remet au repos.
 *
 * Amélioration progressive : sans JavaScript, c'est un bouton ordinaire.
 */
export function SubmitButton({
  children,
  pendingLabel,
  className = '',
  title,
}: {
  children: ReactNode;
  /** Libellé pendant l'attente ; par défaut, le libellé normal garde sa place. */
  pendingLabel?: ReactNode;
  className?: string;
  title?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const { pending: actionPending } = useFormStatus();
  const pending = submitting || actionPending;

  useEffect(() => {
    const self = button.current;
    const form = self?.form;
    if (!self || !form) return;

    const onSubmit = (event: SubmitEvent) => {
      if (event.submitter !== self) return;
      // Une Server Action annule l'envoi natif (`preventDefault`) une fois
      // l'événement propagé jusqu'à React : on regarde après coup, et l'on
      // laisse alors `useFormStatus` décider.
      setTimeout(() => {
        if (!event.defaultPrevented) setSubmitting(true);
      });
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setSubmitting(false);
    };

    form.addEventListener('submit', onSubmit);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      form.removeEventListener('submit', onSubmit);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  return (
    <button
      ref={button}
      type="submit"
      aria-busy={pending || undefined}
      title={title}
      className={`inline-flex items-center justify-center gap-2 ${className}`}
    >
      {pending && <Spinner />}
      {pending && pendingLabel !== undefined ? pendingLabel : children}
    </button>
  );
}
