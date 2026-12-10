'use client';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DailyHistoryPoint } from '@/lib/api';
import { formatCount, formatDay, formatDays, formatEuros, formatKiloEuros } from '@/lib/format';

/** Indicateurs proposés, une seule série à la fois : ni légende ni couleur à décoder. */
export const DAILY_METRICS = {
  openOffers: {
    label: 'Offres ouvertes',
    value: (point: DailyHistoryPoint) => point.figures.openOffers,
    format: formatCount,
    axis: formatCount,
  },
  salary: {
    label: 'Salaire médian',
    value: (point: DailyHistoryPoint) => point.figures.salary.median,
    format: formatEuros,
    axis: formatKiloEuros,
  },
  age: {
    label: 'Âge médian',
    value: (point: DailyHistoryPoint) => point.figures.age.median,
    format: formatDays,
    axis: formatDays,
  },
} as const;

export type DailyMetric = keyof typeof DAILY_METRICS;

/**
 * Évolution jour par jour d'un périmètre, d'après les photographies
 * quotidiennes. Un jour sans valeur publiable (salaire sous l'effectif
 * minimal) laisse un trou ; un jour de collecte incomplète est signalé dans
 * l'info-bulle et le tableau. Tableau des valeurs en dessous, pour qui ne
 * lit pas un graphique.
 */
export function DailyTrendChart({ points }: { points: DailyHistoryPoint[] }) {
  const [metric, setMetric] = useState<DailyMetric>('openOffers');
  const definition = DAILY_METRICS[metric];
  const data = points.map((point) => ({ ...point, value: definition.value(point) }));

  if (points.length < 2) {
    return (
      <p className="text-sm text-muted">
        La courbe apparaîtra après deux jours de collecte : chaque nuit ajoute une photographie du marché.
      </p>
    );
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Indicateur" className="mb-3 flex flex-wrap gap-1.5">
        {(Object.keys(DAILY_METRICS) as DailyMetric[]).map((key) => (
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
            {DAILY_METRICS[key].label}
          </button>
        ))}
      </div>

      {data.some((point) => point.value !== null) ? (
        <div className="h-56 -ml-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatDay}
                tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border)' }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis
                tickFormatter={definition.axis}
                tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                tickLine={false}
                axisLine={false}
                width={64}
                domain={['auto', 'auto']}
              />
              <Tooltip
                content={<DayTooltip format={definition.format} />}
                cursor={{ stroke: 'var(--color-ghost)' }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--color-chart)"
                strokeWidth={2}
                dot={points.length <= 31 ? { r: 3, strokeWidth: 2, stroke: 'var(--color-surface)', fill: 'var(--color-chart)' } : false}
                activeDot={{ r: 5 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-muted">Pas encore assez d’offres pour publier cet indicateur.</p>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted hover:text-foreground">Voir les valeurs</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-xs text-faint">
            <tr>
              <th className="py-1 font-medium">Jour</th>
              <th className="py-1 font-medium text-right">Ouvertes</th>
              <th className="py-1 font-medium text-right">Nouvelles</th>
              <th className="py-1 font-medium text-right">Fermées</th>
              <th className="py-1 font-medium text-right">{definition.label}</th>
            </tr>
          </thead>
          <tbody>
            {[...data].reverse().map((point) => (
              <tr key={point.date} className="border-t border-border-subtle">
                <td className="py-1">
                  {formatDay(point.date)}
                  {point.scanComplete ? '' : ' *'}
                </td>
                <td className="py-1 text-right">{formatCount(point.figures.openOffers)}</td>
                <td className="py-1 text-right">{formatCount(point.figures.newOffers)}</td>
                <td className="py-1 text-right">{formatCount(point.figures.closedOffers)}</td>
                <td className="py-1 text-right">{point.value !== null ? definition.format(point.value) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {points.some((point) => !point.scanComplete) && (
          <p className="mt-1 text-[11px] text-faint">* collecte incomplète ce jour-là.</p>
        )}
      </details>
    </div>
  );
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: DailyHistoryPoint & { value: number | null } }[];
  format: (value: number) => string;
}

function DayTooltip({ active, payload, format }: TooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-foreground">{formatDay(point.date)}</p>
      <p className="text-foreground tabular-nums">{point.value !== null ? format(point.value) : 'Effectif insuffisant'}</p>
      {!point.scanComplete && <p className="text-warn">Collecte incomplète</p>}
    </div>
  );
}
