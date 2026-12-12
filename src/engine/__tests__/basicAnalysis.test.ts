import { expect, it } from 'vitest';
import { analyzeBasics, analyzeMolecule } from '../analysisEngine';
import type { Molecule } from '../../types/molecule';

function linkedTriangles(count: number): Molecule {
  const atoms: Molecule['atoms'] = [];
  const bonds: Molecule['bonds'] = [];
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      atoms.push({ id: `a${i}-${j}`, element: 'C', x: 0, y: 0 });
      bonds.push({ id: `b${i}-${j}`, a: `a${i}-${j}`, b: `a${i}-${(j+1)%3}`, order: 1 });
    }
    if (i) bonds.push({ id: `join${i}`, a: `a${i-1}-1`, b: `a${i}-0`, order: 1 });
  }
  return { atoms, bonds };
}

it('computes the formula and independent ring count on a connected graph with 120,000 rings', () => {
  const result = analyzeMolecule(linkedTriangles(120_000));
  expect(result).toMatchObject({
    formula: 'C360000H480002',
    atomCount: 360000, bondCount: 479999, ringCount: 120000,
    status: 'unsupported', name: '-',
  });
}, 20000);

it('reports basic facts even when disconnected structures are not named', () => {
  const result = analyzeBasics({
    atoms: [
      { id: 'a', element: 'O', x: 0, y: 0 },
      { id: 'b', element: 'O', x: 2, y: 2 },
    ],
    bonds: [],
  });
  expect(result).toMatchObject({ status: 'illegal', ringCount: 0, formula: 'H4O2' });
});
