/** Chiffre clé : une valeur, son libellé, et une précision facultative (effectif, période). */
export function StatCard({ value, label, hint }: { value: string; label: string; hint?: string | null }) {
  return (
    <div className="bg-surface rounded-2xl border border-border px-4 py-3">
      <p className="text-xl sm:text-2xl font-bold leading-tight text-foreground tabular-nums">{value}</p>
      <p className="text-xs text-muted mt-0.5">{label}</p>
      {hint ? <p className="text-[11px] text-faint mt-1">{hint}</p> : null}
    </div>
  );
}
