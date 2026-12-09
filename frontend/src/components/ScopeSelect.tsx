'use client';
import { usePathname, useRouter } from 'next/navigation';

/**
 * Choix d'une région, appliqué dès la sélection : la page est rechargée avec
 * `?region=…` dans l'URL (qui reste la seule source de vérité des filtres).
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

  return (
    <label className="block">
      <span className="sr-only">Région</span>
      <select
        value={value ?? ''}
        onChange={(event) => {
          const region = event.target.value;
          router.push(region ? `${pathname}?region=${encodeURIComponent(region)}` : pathname);
        }}
        className="w-full sm:w-auto rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground"
      >
        <option value="">Toute la France</option>
        {regions.map((region) => (
          <option key={region.code} value={region.code}>
            {region.name}
          </option>
        ))}
      </select>
    </label>
  );
}
