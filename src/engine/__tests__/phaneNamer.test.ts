import { describe, expect, it } from 'vitest';
import { namePhane } from '../phaneNamer';
import { analyzeBasics, analyzeMolecule } from '../analysisEngine';
import {
  buildCycloparaphenylene12,
  buildMixedCyclophane,
} from '../../model/phaneExamples';
import type { BondOrder, Element, Molecule } from '../../types/molecule';

type Unit = {
  elements: Element[];
  incoming: number;
  outgoing: number;
};

const benzene: Unit = {
  elements: ['C', 'C', 'C', 'C', 'C', 'C'],
  incoming: 0,
  outgoing: 3,
};
const thiophene: Unit = {
  elements: ['S', 'C', 'C', 'C', 'C'],
  incoming: 1,
  outgoing: 4,
};
const pyridine: Unit = {
  elements: ['N', 'C', 'C', 'C', 'C', 'C'],
  incoming: 1,
  outgoing: 4,
};

function assembly(
  units: Unit[],
  { close = true, resonance = false } = {}
): Molecule {
  const atoms: Molecule['atoms'] = [];
  const bonds: Molecule['bonds'] = [];
  const connect = (a: string, b: string, order: BondOrder) =>
    bonds.push({ id: `b${bonds.length}`, a, b, order });
  units.forEach(({ elements }, i) => {
    elements.forEach((element, j) => {
      const id = `r${i}-${j}`;
      atoms.push({
        id,
        element,
        x: i * 100 + 30 * Math.cos(j),
        y: 30 * Math.sin(j),
      });
      const order = (
        elements.length === 5 ? j % 2 === 1 : j % 2 === Number(resonance)
      )
        ? 2
        : 1;
      connect(id, `r${i}-${(j + 1) % elements.length}`, order);
    });
  });
  const count = close ? units.length : units.length - 1;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % units.length;
    connect(
      `r${i}-${units[i].outgoing}`,
      `r${next}-${units[next].incoming}`,
      1
    );
  }
  return { atoms, bonds };
}

const nanohoop =
  '1,2,3,4,5,6,7,8,9,10,11,12(1,4)-dodecabenzenacyclododecaphane';
const mixedPhane =
  '1(2,5)-pyridina-3(2,5)-thiophena-2,4(1,4)-dibenzenacyclotetraphane';

describe('direct cyclic aromatic assemblies', () => {
  it('constructs the phane name of the 12 para-linked benzenes', () => {
    const molecule = buildCycloparaphenylene12();
    expect(namePhane(molecule)).toEqual({
      name: nanohoop,
      preferred: true,
      commonName: '[12]cycloparaphenylene',
    });
    expect(analyzeMolecule(molecule, 'en')).toMatchObject({
      status: 'ok',
      formula: 'C72H48',
      ringCount: 13,
      name: nanohoop,
    });
  });

  it('constructs a descriptive (non-PIN) phane for four directly linked nodes', () => {
    const molecule = buildMixedCyclophane();
    expect(namePhane(molecule)).toEqual({ name: mixedPhane, preferred: false });
    expect(analyzeMolecule(molecule, 'en')).toMatchObject({
      status: 'ok',
      formula: 'C21H13NS',
      ringCount: 5,
      name: mixedPhane,
      ruleTrace: [expect.stringContaining('not a preferred IUPAC name')],
    });
  });

  it('does not depend on atom order, IDs, edge order/direction or Kekulé choice', () => {
    const { atoms, bonds } = assembly([benzene, thiophene, benzene, pyridine], {
      resonance: true,
    });
    const rename = new Map(atoms.map((atom, i) => [atom.id, String(1000 - i)]));
    expect(
      namePhane({
        atoms: atoms
          .reverse()
          .map((atom) => ({ ...atom, id: rename.get(atom.id)! })),
        bonds: bonds
          .reverse()
          .map((b) => ({ ...b, a: rename.get(b.b)!, b: rename.get(b.a)! })),
      })?.name
    ).toBe(mixedPhane);
  });

  it('distinguishes regioisomers with the same formula', () => {
    const molecule = assembly([
      benzene,
      thiophene,
      { ...benzene, outgoing: 2 },
      pyridine,
    ]);
    expect(analyzeBasics(molecule, 'en').formula).toBe('C21H13NS');
    expect(namePhane(molecule)?.name).not.toBe(mixedPhane);
    expect(namePhane(molecule)?.name).toContain('(1,3)');
  });

  it('does not claim an open assembly or nonaromatic impostor', () => {
    const units = [benzene, thiophene, benzene, pyridine];
    expect(namePhane(assembly(units, { close: false }))).toBeNull();
    const molecule = assembly(units);
    molecule.bonds[0].order = 1;
    molecule.bonds[1].order = 2;
    expect(namePhane(molecule)).toBeNull();
  });
});
