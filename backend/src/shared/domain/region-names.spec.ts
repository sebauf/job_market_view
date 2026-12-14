import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REGION_NAMES } from './region-names';

describe('REGION_NAMES', () => {
  it('reste égale à la table du pipeline, seule propriétaire', () => {
    const source = readFileSync(join(__dirname, '../../../../pipeline/src/refine/regions.py'), 'utf8');
    const block = /REGION_NAMES[^{]*\{([^}]*)\}/.exec(source)?.[1] ?? '';
    const pipeline = Object.fromEntries([...block.matchAll(/"(\d{2})":\s*"([^"]+)"/g)].map((m) => [m[1], m[2]]));

    expect(pipeline).toEqual(REGION_NAMES);
  });
});
