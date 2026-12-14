'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Spinner } from './Spinner';

/**
 * Choix d'une région, appliqué dès la sélection : la page est rechargée avec
 * `?region=…` dans l'URL (qui reste la seule source de vérité des filtres).
 *
 * La navigation passe par une transition React : `isPending` reste vrai
 * jusqu'à ce que la nouvelle page soit rendue, le temps d'afficher une roue
 * à côté de la liste (le rechargement demande plusieurs agrégats au backend).
 */
export function ScopeSelect({
  regions,
  value,
}: {
  regions: { code: string; name: string }[];
  value: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex items-center gap-2">
      <span className="sr-only">Région</span>
      <select
        value={value ?? ''}
        aria-busy={pending || undefined}
        onChange={(event) => {
          const region = event.target.value;
          startTransition(() => {
            router.push(region ? `${pathname}?region=${encodeURIComponent(region)}` : pathname);
          });
        }}
        className="w-full sm:w-auto rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground transition-colors hover:border-ghost"
      >
        <option value="">Toute la France</option>
        {regions.map((region) => (
          <option key={region.code} value={region.code}>
            {region.name}
          </option>
        ))}
      </select>
      {pending && <Spinner className="size-4 text-accent" />}
    </label>
  );
}
