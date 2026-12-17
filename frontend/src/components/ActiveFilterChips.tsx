import Link from 'next/link';
import { formatEuros } from '@/lib/format';
import { offerSourceName } from '@/lib/offer-sources';
import { buildOfferQueryString, type OfferListParams } from '@/lib/search-params';
import { LinkPending } from './LinkPending';

interface Chip {
  key: string;
  label: string;
  /** Recherche identique, sans ce filtre, page 1. */
  href: string;
}

/** « 30 000 € – 45 000 € », « 30 000 € et plus », « jusqu'à 45 000 € ». */
export function salaryRangeLabel(min: number | null, max: number | null): string | null {
  if (min !== null && max !== null) return `${formatEuros(min)} – ${formatEuros(max)}`;
  if (min !== null) return `${formatEuros(min)} et plus`;
  if (max !== null) return `jusqu’à ${formatEuros(max)}`;
  return null;
}

function chipsOf(params: OfferListParams, labels: ReadonlyMap<string, string>): Chip[] {
  const base = { ...params, page: 1 };
  const chips: Chip[] = params.rome.map((code) => ({
    key: `rome-${code}`,
    label: labels.get(code) ?? code,
    href: `/offers${buildOfferQueryString({ ...base, rome: params.rome.filter((other) => other !== code) })}`,
  }));
  const salary = salaryRangeLabel(params.salaryMin, params.salaryMax);
  if (salary !== null) {
    chips.push({
      key: 'salary',
      label: salary,
      href: `/offers${buildOfferQueryString({ ...base, salaryMin: null, salaryMax: null })}`,
    });
  }
  if (params.source !== null) {
    chips.push({
      key: 'source',
      label: `Source : ${offerSourceName(params.source)}`,
      href: `/offers${buildOfferQueryString({ ...base, source: null })}`,
    });
  }
  return chips;
}

/**
 * Filtres avancés actifs, en puces : chacune est un **lien** vers la même
 * recherche sans elle. Un toucher suffit à retirer un filtre, sans rouvrir le
 * panneau ni JavaScript.
 */
export function ActiveFilterChips({ params, labels }: { params: OfferListParams; labels: ReadonlyMap<string, string> }) {
  const chips = chipsOf(params, labels);
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Filtres actifs" className="flex flex-wrap gap-1.5">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Link
            href={chip.href}
            className="flex max-w-[16rem] items-center gap-1 rounded-full bg-accent-soft py-1 pr-2 pl-3 text-xs font-medium text-accent hover:bg-accent hover:text-on-accent transition-colors"
          >
            <span className="truncate">{chip.label}</span>
            <LinkPending
              className="size-3"
              idle={
                <span aria-hidden="true" className="text-sm leading-none">
                  ×
                </span>
              }
            />
            <span className="sr-only">(retirer ce filtre)</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
