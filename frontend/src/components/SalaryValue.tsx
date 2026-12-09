import type { Salary } from '@/lib/api';
import { formatCount, formatEuros } from '@/lib/format';

/**
 * Médiane de salaire **toujours accompagnée de son effectif** (convention du
 * dépôt). Le masquage sous l'effectif minimal est décidé par le backend
 * (`median: null`) : ici on l'affiche, on ne le recalcule pas.
 */
export function salaryText(salary: Salary): string {
  return salary.median !== null ? formatEuros(salary.median) : 'Effectif insuffisant';
}

export function sampleText(salary: Salary): string {
  if (salary.median !== null) return `médiane sur ${formatCount(salary.sampleSize)} offres`;
  return `${formatCount(salary.sampleSize)} offre${salary.sampleSize > 1 ? 's' : ''} à salaire lisible, ${salary.minSampleSize} requises`;
}

export function SalaryValue({ salary, compact = false }: { salary: Salary; compact?: boolean }) {
  return (
    <span className="inline-flex flex-col">
      <span className={salary.median !== null ? 'font-semibold tabular-nums' : 'text-faint'}>{salaryText(salary)}</span>
      {!compact && <span className="text-[11px] text-faint">{sampleText(salary)}</span>}
    </span>
  );
}
