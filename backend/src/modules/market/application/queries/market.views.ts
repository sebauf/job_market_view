import { contractCategoryLabel } from 'src/shared/domain/contract-category';
import { MIN_SALARY_SAMPLE, publishableMedian } from '../../domain/salary-policy';
import { SalarySample } from '../ports/market.read-model';

/** Médiane telle que l'API la publie : masquée sous l'effectif minimal, effectif toujours donné. */
export interface SalaryView {
  median: number | null;
  sampleSize: number;
  minSampleSize: number;
}

export function toSalaryView(sample: SalarySample): SalaryView {
  return {
    median: publishableMedian(sample.median, sample.sampleSize),
    sampleSize: sample.sampleSize,
    minSampleSize: MIN_SALARY_SAMPLE,
  };
}

export interface ContractShareView {
  category: string;
  label: string;
  count: number;
  /** Part des offres ouvertes du périmètre, entre 0 et 1. */
  share: number;
}

/** Répartition par contrat, de la plus fréquente à la plus rare. */
export function toContractShares(contracts: { category: string; count: number }[], total: number): ContractShareView[] {
  return [...contracts]
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
    .map(({ category, count }) => ({
      category,
      label: contractCategoryLabel(category),
      count,
      share: total > 0 ? count / total : 0,
    }));
}

export function isoOrNull(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}
