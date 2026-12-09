import { describe, expect, it } from 'vitest';
import {
  formatCount,
  formatDate,
  formatEuros,
  formatKiloEuros,
  formatMonth,
  formatSalaryRange,
  formatShare,
} from './format';

/** Espaces insécables d'Intl ramenées à des espaces simples, pour des attentes lisibles. */
const plain = (text: string | null) => text?.replace(/[  ]/g, ' ') ?? null;

describe('mise en forme', () => {
  it('affiche la date à l’heure de Paris, pas en UTC', () => {
    expect(formatDate('2026-12-08T23:30:00Z')).toBe('9 décembre 2026');
  });

  it('affiche un mois calendaire sans glisser au mois précédent', () => {
    expect(formatMonth('2026-11')).toBe('nov. 2026');
  });

  it('formate les montants et les effectifs à la française', () => {
    expect(plain(formatEuros(26500.4))).toBe('26 500 €');
    expect(plain(formatCount(12345))).toBe('12 345');
    expect(formatKiloEuros(26500)).toBe('26,5 k€');
    expect(plain(formatShare(0.4249))).toBe('42 %');
  });

  it.each([
    [null, null, null],
    [25000, 25000, '25 000 €'],
    [25000, null, '25 000 €'],
    [25000, 30000, '25 000 – 30 000 €'],
  ])('formate la fourchette %p – %p', (min, max, expected) => {
    expect(plain(formatSalaryRange(min, max))).toBe(expected);
  });
});
