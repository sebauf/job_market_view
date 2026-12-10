import type { DailyFigures as Figures } from '@/lib/api';
import { formatCount, formatDays, formatEuros, formatShare } from '@/lib/format';
import { salaryText, sampleText } from './SalaryValue';
import { StatCard } from './StatCard';

/** « Q1 – Q3 », ou `null` si l'un manque (salaire masqué, distribution vide). */
export function quartilesText(q1: number | null, q3: number | null, format: (value: number) => string): string | null {
  return q1 !== null && q3 !== null ? `moitié centrale : ${format(q1)} – ${format(q3)}` : null;
}

/**
 * Chiffres du jour d'un périmètre : offres (stock et flux depuis la veille),
 * ancienneté, salaires. Médianes toujours accompagnées de leur effectif ; le
 * masquage des salaires sous l'effectif minimal vient du backend.
 */
export function DailyFiguresGrid({ figures, scanComplete }: { figures: Figures; scanComplete: boolean | null }) {
  const { age, lifetime, salary } = figures;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatCard value={formatCount(figures.openOffers)} label="offres ouvertes" />
        <StatCard value={`+${formatCount(figures.newOffers)}`} label="nouvelles depuis la veille" />
        <StatCard value={formatCount(figures.closedOffers)} label="fermées depuis la veille" />
        <StatCard
          value={age.median !== null ? formatDays(age.median) : '—'}
          label="âge médian des offres ouvertes"
          hint={
            age.over30DaysShare !== null
              ? `${formatShare(age.over30DaysShare)} en ligne depuis plus de 30 j`
              : null
          }
        />
        <StatCard
          value={lifetime.median !== null ? formatDays(lifetime.median) : '—'}
          label="durée de vie médiane des offres fermées"
          hint={lifetime.sampleSize > 0 ? `sur ${formatCount(lifetime.sampleSize)} offres fermées` : 'aucune offre fermée'}
        />
        <StatCard
          value={salaryText(salary)}
          label="salaire médian brut annuel"
          hint={quartilesText(salary.q1, salary.q3, formatEuros) ?? sampleText(salary)}
        />
      </div>
      {scanComplete === false && (
        <p className="text-[11px] text-warn">
          Collecte incomplète ce jour-là : le stock reste plausible, mais les nouvelles et les fermées sont sous-estimées.
        </p>
      )}
    </div>
  );
}
