import { findBridges, jaccard, JobSkills, MAX_BRIDGES, MIN_SHARED_SKILLS } from './job-bridges';

function job(romeCode: string, skills: string[], regulated = false): JobSkills {
  return { romeCode, label: `Métier ${romeCode}`, regulated, skills };
}

describe('Passerelles — règles', () => {
  it('calcule l’indice de Jaccard', () => {
    expect(jaccard(new Set(['a', 'b', 'c']), new Set(['b', 'c', 'd']))).toBe(0.5);
    expect(jaccard(new Set(), new Set())).toBe(0);
  });

  it('classe les métiers proches, compétences partagées en clair, accents et casse ignorés', () => {
    const source = job('M1805', ['Développer', 'Tester', 'Documenter', 'Déployer']);
    const bridges = findBridges(source, [
      source,
      job('M1806', ['developper', 'TESTER', 'Documenter', 'Animer']),
      job('M1810', ['Développer', 'Tester', 'Documenter', 'Déployer', 'Former'], true),
      job('K2304', ['Trier', 'Tester']),
    ]);

    expect(bridges.map((bridge) => [bridge.romeCode, bridge.similarity])).toEqual([
      ['M1810', 0.8],
      ['M1806', 0.6],
    ]);
    expect(bridges[0].regulated).toBe(true);
    expect(bridges[1].sharedSkills).toEqual(['developper', 'TESTER', 'Documenter']);
  });

  it('écarte les métiers sous le minimum de compétences partagées', () => {
    const source = job('A', ['x', 'y']);
    expect(MIN_SHARED_SKILLS).toBe(3);
    expect(findBridges(source, [job('B', ['x', 'y'])])).toEqual([]);
  });

  it('borne le nombre de passerelles', () => {
    const skills = ['a', 'b', 'c'];
    const candidates = Array.from({ length: MAX_BRIDGES + 3 }, (_, i) => job(`C${String(i).padStart(4, '0')}`, skills));
    expect(findBridges(job('S', skills), candidates)).toHaveLength(MAX_BRIDGES);
  });
});
