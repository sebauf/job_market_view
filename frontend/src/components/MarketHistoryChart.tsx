'use client';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MarketHistory, MarketHistoryPoint } from '@/lib/api';
import { formatCount } from '@/lib/format';
import { MARKET_SOURCE_URL, ratioText } from './JobseekersSection';

/** Indicateurs proposés, une seule série à la fois, comme `DailyTrendChart`. */
export const HISTORY_METRICS = {
  offersAll: {
    label: 'Offres du trimestre',
    value: (point: MarketHistoryPoint) => point.offersAll,
    format: formatCount,
  },
  jobseekersAbc: {
    label: 'Demandeurs (A, B, C)',
    value: (point: MarketHistoryPoint) => point.jobseekersAbc,
    format: formatCount,
  },
  jobseekersPerOffer: {
    label: 'Demandeurs par offre',
    value: (point: MarketHistoryPoint) => point.jobseekersPerOffer,
    format: ratioText,
  },
} as const;

export type HistoryMetric = keyof typeof HISTORY_METRICS;

/** `2026T2` → « T2 2026 ». */
export function quarterLabel(period: string): string {
  const [year, quarter] = period.split('T');
  return `T${quarter} ${year}`;
}

/** 0,123 → « +12 % » ; « — » si la variation n'est pas calculable. */
export function changeText(change: number | null): string {
  if (change === null) return '—';
  const percent = Math.round(change * 100);
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)} %`;
}

/**
 * Le marché du métier depuis 2021 selon France Travail : offres enregistrées
 * et demandeurs d'emploi, trimestre par trimestre. Remonte bien avant notre
 * propre collecte, qui ne date que du premier balayage. Tableau des valeurs en
 * dessous, pour qui ne lit pas un graphique.
 */
export function MarketHistoryChart({ history, scopeLabel }: { history: MarketHistory; scopeLabel: string }) {
  const [metric, setMetric] = useState<HistoryMetric>('offersAll');
  const definition = HISTORY_METRICS[metric];

  if (history.points.length === 0) {
    return <p className="text-sm text-muted">Données de France Travail pas encore collectées pour ce métier.</p>;
  }
  const data = history.points.map((point) => ({ ...point, value: definition.value(point) }));
  const yoy = history.yearOverYear;

  return (
    <div className="space-y-3 text-sm">
      {yoy !== null && (
        <div className="grid grid-cols-2 gap-2 text-center">
          <Change value={yoy.offersAll12m} label={`offres sur 12 mois, par rapport au ${quarterLabel(yoy.previousPeriod)}`} />
          <Change value={yoy.jobseekersAbc} label={`demandeurs, par rapport au ${quarterLabel(yoy.previousPeriod)}`} />
        </div>
      )}

      <div role="radiogroup" aria-label="Indicateur" className="flex flex-wrap gap-1.5">
        {(Object.keys(HISTORY_METRICS) as HistoryMetric[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={metric === key}
            onClick={() => setMetric(key)}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
              metric === key
                ? 'bg-accent-soft text-accent border-accent-soft'
                : 'text-muted border-border hover:bg-surface-hover'
            }`}
          >
            {HISTORY_METRICS[key].label}
          </button>
        ))}
      </div>

      <div className="h-56 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
            <XAxis
              dataKey="period"
              tickFormatter={quarterLabel}
              tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
              tickLine={false}
              axisLine={{ stroke: 'var(--color-border)' }}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(value: number) => definition.format(value)}
              tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
              tickLine={false}
              axisLine={false}
              width={64}
              domain={[0, 'auto']}
            />
            <Tooltip content={<QuarterTooltip format={definition.format} />} cursor={{ stroke: 'var(--color-ghost)' }} />
            <Line
              type="monotone"
              dataKey="value"
              stroke="var(--color-chart)"
              strokeWidth={2}
              dot={{ r: 3, strokeWidth: 2, stroke: 'var(--color-surface)', fill: 'var(--color-chart)' }}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <details>
        <summary className="cursor-pointer text-muted hover:text-foreground">Voir les valeurs</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-xs text-faint">
            <tr>
              <th className="py-1 font-medium">Trimestre</th>
              <th className="py-1 font-medium text-right">Offres</th>
              <th className="py-1 font-medium text-right">Demandeurs</th>
              <th className="py-1 font-medium text-right">Par offre</th>
            </tr>
          </thead>
          <tbody>
            {[...history.points].reverse().map((point) => (
              <tr key={point.period} className="border-t border-border-subtle">
                <td className="py-1">{quarterLabel(point.period)}</td>
                <td className="py-1 text-right">{formatCount(point.offersAll)}</td>
                <td className="py-1 text-right">{formatCount(point.jobseekersAbc)}</td>
                <td className="py-1 text-right">{ratioText(point.jobseekersPerOffer)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>

      <p className="text-xs text-faint leading-relaxed">
        {scopeLabel}. Offres enregistrées dans le trimestre, toutes sources (France Travail et partenaires) ;
        demandeurs en catégories A, B, C en fin de trimestre ; effectifs arrondis à la dizaine, ratio masqué sous{' '}
        {history.minOffersForRatio} offres ; évolution sur un an comparée au même trimestre, pour neutraliser les
        saisons.
        {history.pendingPeriod !== null &&
          ` Le ${quarterLabel(history.pendingPeriod)} est publié mais encore en cours de collecte : il apparaîtra d’ici quelques jours.`}{' '}
        Source :{' '}
        <a href={MARKET_SOURCE_URL} className="underline hover:text-muted" target="_blank" rel="noopener noreferrer">
          France Travail, API Marché du travail
        </a>
        {history.latestPeriodLabel !== null && `, jusqu’au ${history.latestPeriodLabel}`}.
      </p>
    </div>
  );
}

function Change({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="rounded-xl bg-surface-hover px-2 py-2">
      <p className="text-lg font-semibold tabular-nums text-foreground">{changeText(value)}</p>
      <p className="text-[11px] text-muted">{label}</p>
    </div>
  );
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: MarketHistoryPoint & { value: number | null } }[];
  format: (value: number) => string;
}

function QuarterTooltip({ active, payload, format }: TooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-foreground">{quarterLabel(point.period)}</p>
      <p className="text-foreground tabular-nums">{point.value !== null ? format(point.value) : 'Moins de 30 offres'}</p>
    </div>
  );
}
