'use client';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SalaryTrendPoint } from '@/lib/api';
import { formatCount, formatEuros, formatKiloEuros, formatMonth, formatMonthShort } from '@/lib/format';

/**
 * Salaire médian par mois de publication : une seule série, donc ni légende
 * ni couleur à décoder (titre de section suffisant). Trait de 2 px, points de
 * 8 px, grille discrète ; un mois sans médiane publiable laisse un trou plutôt
 * qu'une ligne inventée. Info-bulle au toucher / survol, et le tableau des
 * valeurs juste en dessous pour qui ne lit pas un graphique.
 */
export function SalaryTrendChart({ points }: { points: SalaryTrendPoint[] }) {
  const data = points.map((point) => ({ ...point, median: point.salary.median }));
  const hasValue = data.some((point) => point.median !== null);

  return (
    <div>
      {hasValue ? (
        <div className="h-56 -ml-2">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
              <XAxis
                dataKey="month"
                tickFormatter={formatMonthShort}
                tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border)' }}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={formatKiloEuros}
                tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
                tickLine={false}
                axisLine={false}
                width={64}
                domain={['auto', 'auto']}
              />
              <Tooltip content={<TrendTooltip />} cursor={{ stroke: 'var(--color-ghost)' }} />
              <Line
                type="monotone"
                dataKey="median"
                stroke="var(--color-chart)"
                strokeWidth={2}
                dot={{ r: 4, strokeWidth: 2, stroke: 'var(--color-surface)', fill: 'var(--color-chart)' }}
                activeDot={{ r: 6 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-muted">Pas encore assez d’offres à salaire lisible pour tracer une courbe.</p>
      )}

      {points.some((point) => point.beforeCollection) && (
        <p className="mt-2 text-[11px] text-faint">
          Les mois antérieurs au début de la collecte ne comptent que les offres encore en ligne à ce moment-là :
          les offres vite pourvues y manquent.
        </p>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted hover:text-foreground">Voir les valeurs</summary>
        <table className="mt-2 w-full text-left tabular-nums">
          <thead className="text-xs text-faint">
            <tr>
              <th className="py-1 font-medium">Mois</th>
              <th className="py-1 font-medium text-right">Médiane</th>
              <th className="py-1 font-medium text-right">Offres à salaire lisible</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.month} className="border-t border-border-subtle">
                <td className="py-1">
                  {formatMonth(point.month)}
                  {point.beforeCollection ? ' *' : ''}
                </td>
                <td className="py-1 text-right">
                  {point.salary.median !== null ? formatEuros(point.salary.median) : '—'}
                </td>
                <td className="py-1 text-right">{formatCount(point.salary.sampleSize)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: SalaryTrendPoint & { median: number | null } }[];
}

function TrendTooltip({ active, payload }: TooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-sm">
      <p className="font-medium text-foreground">{formatMonth(point.month)}</p>
      <p className="text-foreground tabular-nums">
        {point.median !== null ? formatEuros(point.median) : 'Effectif insuffisant'}
      </p>
      <p className="text-faint">sur {formatCount(point.salary.sampleSize)} offres à salaire lisible</p>
    </div>
  );
}
