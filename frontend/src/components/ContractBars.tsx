import type { ContractShare } from '@/lib/api';
import { formatCount, formatShare } from '@/lib/format';

/**
 * Répartition des offres ouvertes par type de contrat : barres horizontales
 * d'une seule teinte (une grandeur, pas des identités), étiquetées en clair —
 * lisibles sur un écran étroit, sans légende ni couleur à décoder.
 */
export function ContractBars({ contracts }: { contracts: ContractShare[] }) {
  if (contracts.length === 0) return <p className="text-sm text-muted">Aucune offre ouverte.</p>;
  const largest = Math.max(...contracts.map((c) => c.share));

  return (
    <ul className="space-y-2.5">
      {contracts.map((contract) => (
        <li key={contract.category} title={`${contract.label} : ${formatCount(contract.count)} offres`}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-foreground">{contract.label}</span>
            <span className="text-muted tabular-nums">
              {formatShare(contract.share)} <span className="text-faint">· {formatCount(contract.count)}</span>
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface-hover" aria-hidden>
            <div
              className="h-2 rounded-full bg-chart"
              style={{ width: `${largest > 0 ? Math.max((contract.share / largest) * 100, 1) : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
