import { describe, expect, it } from 'vitest';
import {
  formatCount,
  formatDate,
  formatDay,
  formatDays,
  formatEuros,
  formatKiloEuros,
  formatMonth,
  formatSalaryRange,
  formatCompany,
  formatShare,
} from './format';

/** Espaces insécables d'Intl ramenées à des espaces simples, pour des attentes lisibles. */
const plain = (text: string | null) => text?.replace(/[  ]/g, ' ') ?? null;

describe('mise en forme', () => {
  it('affiche la date à l’heure de Paris, pas en UTC', () => {
    expect(formatDate('2026-12-08T23:30:00Z')).toBe('9 décembre 2026');
  });

  it('affiche le jour d’une photographie tel quel, sans glisser à la veille', () => {
    expect(formatDay('2026-12-10')).toBe('10 déc.');
  });

  it('affiche une durée en jours, avec une décimale sous deux jours', () => {
    expect(formatDays(12.4)).toBe('12 j');
    expect(formatDays(0.5)).toBe('0,5 j');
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

  it.each([
    ['Tri Nord', 'DIRECTEMPLOI', 'Tri Nord'],
    [null, 'DIRECTEMPLOI', 'Entreprise non communiquée (offre DirectEmploi)'],
    [null, 'INDEED', 'Entreprise non communiquée (offre Indeed)'],
    [null, 'STAFFSANTE', 'Entreprise non communiquée (offre STAFFSANTE)'],
    [null, null, 'Entreprise non communiquée'],
  ])('nomme l’entreprise %p (partenaire %p)', (company, via, expected) => {
    expect(formatCompany(company, via)).toBe(expected);
  });
});
