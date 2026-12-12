import { describe, expect, it } from 'vitest';
import { perceive } from '../engine/perception';
import { ezForDoubleBond, rsForCenter } from '../engine/stereo';
import type { Molecule } from '../types/molecule';
import { buildMolecule, chainBonds, ringBonds } from './moleculeBuilder';
import { STAMP_BOND } from './templates';
import { tidyMolecule } from './tidyMolecule';

function lengths(molecule: Molecule) {
  const atoms = new Map(molecule.atoms.map((atom) => [atom.id, atom]));
  return molecule.bonds.map(({ a, b }) => {
    const p = atoms.get(a)!,
      q = atoms.get(b)!;
    return Math.hypot(p.x - q.x, p.y - q.y);
  });
}

function expectSameGraph(before: Molecule, after: Molecule) {
  const identities = (molecule: Molecule) =>
    molecule.atoms.map(({ id, element, charge }) => ({ id, element, charge }));
  expect(identities(after)).toEqual(identities(before));
  expect(after.bonds).toBe(before.bonds);
}

describe('tidyMolecule', () => {
  it('normalizes an irregular chain to uniform lengths and 120° bond angles', () => {
    const { molecule } = buildMolecule(
      [
        ['C', 140, 150],
        ['C', 200, 153],
        ['C', 225, 200],
        ['C', 250, 230],
        ['C', 280, 250],
      ],
      chainBonds(5)
    );
    const done = tidyMolecule(molecule);
    expect(done).not.toBe(molecule);
    expectSameGraph(molecule, done);
    for (const length of lengths(done))
      expect(length).toBeCloseTo(STAMP_BOND, 5);
    for (let i = 1; i < 4; i++) {
      const [a, b, c] = done.atoms.slice(i - 1, i + 2);
      const dot = (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y);
      expect(dot / STAMP_BOND ** 2).toBeCloseTo(-0.5, 5);
    }
    expect(tidyMolecule(done)).toBe(done);
  });

  it.each([6, 12])(
    'lays out an irregular %i-member monocycle as a regular polygon',
    (size) => {
      const { molecule } = buildMolecule(
        Array.from({ length: size }, (_, i) => [
          'C',
          150 + i * 4,
          150 + i ** 2 / 10,
        ]),
        ringBonds(size)
      );
      const done = tidyMolecule(molecule);
      expect(done).not.toBe(molecule);
      expectSameGraph(molecule, done);
      const cx = done.atoms.reduce((acc, atom) => acc + atom.x, 0) / size;
      const cy = done.atoms.reduce((acc, atom) => acc + atom.y, 0) / size;
      const radius = STAMP_BOND / (2 * Math.sin(Math.PI / size));
      for (const { x, y } of done.atoms)
        expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(radius, 5);
      for (const length of lengths(done))
        expect(length).toBeCloseTo(STAMP_BOND, 5);
    }
  );

  it('depicts a naphthalene skeleton without atom overlap', () => {
    const { molecule } = buildMolecule(
      Array.from({ length: 10 }, (_, i) => ['C', 150 + i, 150]),
      [
        ...ringBonds(6, [0, 2, 4]),
        [4, 6, 1],
        [6, 7, 2],
        [7, 8, 1],
        [8, 9, 2],
        [9, 5, 1],
      ]
    );
    const done = tidyMolecule(molecule);
    expect(done).not.toBe(molecule);
    expectSameGraph(molecule, done);
    for (const length of lengths(done))
      expect(length).toBeCloseTo(STAMP_BOND, 4);
    for (const [i, atom] of done.atoms.entries()) {
      for (const other of done.atoms.slice(i + 1)) {
        expect(Math.hypot(atom.x - other.x, atom.y - other.y)).toBeGreaterThan(
          STAMP_BOND * 0.9
        );
      }
    }
  });

  it.each([
    ['E', 250],
    ['Z', 130],
  ])('keeps %s geometry for but-2-ene', (isomer, y) => {
    const { molecule } = buildMolecule(
      [
        ['C', 100, 150],
        ['C', 175, 200],
        ['C', 255, 200],
        ['C', 300, y],
      ],
      chainBonds(4, { 1: 2 })
    );
    const config = (drawing: Molecule) =>
      ezForDoubleBond(
        molecule.atoms[1].id,
        molecule.atoms[2].id,
        perceive(drawing)
      )?.descriptor;
    expect(config(molecule)).toBe(isomer);
    const done = tidyMolecule(molecule);
    expect(done).not.toBe(molecule);
    expectSameGraph(molecule, done);
    expect(config(done)).toBe(isomer);
  });

  it.each(['wedge', 'hash'] as const)(
    'preserves the %s and R/S configuration when normalizing 2-butanol',
    (mark) => {
      const { molecule } = buildMolecule(
        [
          ['C', 100, 200],
          ['C', 146, 170],
          ['O', 145, 120],
          ['C', 200, 190],
          ['C', 247, 159],
        ],
        [
          [0, 1, 1],
          [1, 2, 1, mark],
          [1, 3, 1],
          [3, 4, 1],
        ]
      );
      const config = (drawing: Molecule) =>
        rsForCenter(molecule.atoms[1].id, perceive(drawing))?.descriptor;
      expect(config(molecule)).toMatch(/^[RS]$/);
      const done = tidyMolecule(molecule);
      expect(done).not.toBe(molecule);
      expectSameGraph(molecule, done);
      expect(config(done)).toBe(config(molecule));
    }
  );

  it('fits an over-wide drawing using a uniform scale', () => {
    const size = 48;
    const { molecule } = buildMolecule(
      Array.from({ length: size }, (_, i) => ['C', 2 * i, 400]),
      chainBonds(size)
    );
    const done = tidyMolecule(molecule);
    expect(done).not.toBe(molecule);
    const allLengths = lengths(done);
    expect(allLengths[0]).toBeLessThan(STAMP_BOND);
    for (const length of allLengths)
      expect(length).toBeCloseTo(allLengths[0], 4);
    for (const atom of done.atoms) {
      expect(atom.x).toBeGreaterThanOrEqual(48 - 1e-6);
      expect(atom.x).toBeLessThanOrEqual(1232 + 1e-6);
      expect(atom.y).toBeGreaterThanOrEqual(48 - 1e-6);
      expect(atom.y).toBeLessThanOrEqual(712 + 1e-6);
    }
  });

  it('leaves drawings above the automatic layout budget untouched', () => {
    const { molecule } = buildMolecule(
      Array.from({ length: 1001 }, (_, i) => ['C', 2 * i, 400]),
      chainBonds(1001)
    );
    expect(tidyMolecule(molecule)).toBe(molecule);
  });
});
