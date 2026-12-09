import { Clock } from '../clock/clock';

/**
 * Cache mémoire à durée de vie fixe, par clé.
 *
 * Les agrégats sont recalculés sur tout le stock d'offres (plusieurs centaines
 * de milliers de documents) alors que les données ne changent qu'une fois par
 * nuit, après le DAG Airflow : les garder quelques minutes évite de refaire
 * les mêmes agrégations à chaque écran ouvert.
 *
 * La **promesse** est mise en cache, pas son résultat : deux écrans ouverts en
 * même temps partagent le même calcul au lieu d'en lancer deux. Une promesse
 * rejetée est oubliée aussitôt, pour qu'une panne passagère de MongoDB ne reste
 * pas en cache.
 */
export class TtlCache {
  private readonly entries = new Map<string, { expiresAt: number; value: Promise<unknown> }>();

  constructor(
    private readonly ttlMs: number,
    private readonly clock: Clock,
    /** Au-delà, l'entrée la plus ancienne est évincée : borne la mémoire face à des filtres variés. */
    private readonly maxEntries = 500,
  ) {}

  get<T>(key: string, compute: () => Promise<T>): Promise<T> {
    const now = this.clock().getTime();
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > now) return cached.value as Promise<T>;

    const value = compute();
    this.entries.delete(key);
    this.entries.set(key, { expiresAt: now + this.ttlMs, value });
    value.catch(() => {
      if (this.entries.get(key)?.value === value) this.entries.delete(key);
    });
    this.evictOverflow();
    return value;
  }

  private evictOverflow(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
  }
}
