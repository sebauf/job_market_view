/** Bloc titré d'un écran. */
export function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="bg-surface rounded-2xl border border-border p-4">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {subtitle ? <p className="text-xs text-muted mt-0.5">{subtitle}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}
