import type {
  Atom,
  AtomId,
  Bond,
  BondOrder,
  BondStereo,
  Element,
  Molecule,
} from '../types/molecule';
import {
  STAMP_BOND,
  templateAtomPositions,
  type MoleculeTemplate,
} from './templates';

const createId = (prefix: string): string => {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
};

export const createEmptyMolecule = (): Molecule => ({
  atoms: [],
  bonds: [],
});

export const addCarbonAtom = (
  molecule: Molecule,
  x: number,
  y: number
): Molecule => {
  return addAtom(molecule, 'C', x, y);
};

/** Add an atom of any element at a point. */
export const addAtom = (
  molecule: Molecule,
  element: Element,
  x: number,
  y: number
): Molecule => {
  const atom: Atom = {
    id: createId('a'),
    element,
    x,
    y,
  };

  return {
    ...molecule,
    atoms: [...molecule.atoms, atom],
  };
};

export const moveAtom = (
  molecule: Molecule,
  atomId: AtomId,
  x: number,
  y: number
): Molecule => {
  return {
    ...molecule,
    atoms: molecule.atoms.map((atom) => {
      if (atom.id !== atomId) {
        return atom;
      }

      return {
        ...atom,
        x,
        y,
      };
    }),
  };
};

export const removeAtom = (molecule: Molecule, atomId: AtomId): Molecule => {
  return {
    atoms: molecule.atoms.filter((atom) => atom.id !== atomId),
    bonds: molecule.bonds.filter(
      (bond) => bond.a !== atomId && bond.b !== atomId
    ),
  };
};

const normalizeBondPair = (a: AtomId, b: AtomId): [AtomId, AtomId] => {
  if (a < b) {
    return [a, b];
  }

  return [b, a];
};

/** The same narrow-end convention is used for drawing and CIP analysis. */
export const stereoBondFrom = (bond: Bond, degreeOf: (atom: AtomId) => number): AtomId => {
  if (bond.stereoFrom === bond.a || bond.stereoFrom === bond.b) return bond.stereoFrom;
  // For a mark applied directly to an existing bond, prefer the connected centre.
  return degreeOf(bond.a) >= degreeOf(bond.b) ? bond.a : bond.b;
};

export const upsertBond = (
  molecule: Molecule,
  a: AtomId,
  b: AtomId,
  order: BondOrder,
  stereo?: BondStereo
): Molecule => {
  if (a === b) {
    return molecule;
  }

  const [na, nb] = normalizeBondPair(a, b);

  let hasUpdated = false;
  const nextBonds: Bond[] = molecule.bonds.map((bond) => {
    const [ba, bb] = normalizeBondPair(bond.a, bond.b);
    if (ba === na && bb === nb) {
      hasUpdated = true;
      const marker = order === 1 ? (stereo ?? bond.stereo) : undefined;
      return {
        ...bond,
        order,
        stereo: marker,
        stereoFrom: marker && marker !== 'none'
          ? (stereo ? a : bond.stereoFrom)
          : undefined,
      };
    }

    return bond;
  });

  if (hasUpdated) {
    return {
      ...molecule,
      bonds: nextBonds,
    };
  }

  return {
    ...molecule,
    bonds: [
      ...molecule.bonds,
      {
        id: createId('b'),
        a: na,
        b: nb,
        order,
        ...(order === 1 && stereo && stereo !== 'none' ? { stereo, stereoFrom: a } : {}),
      },
    ],
  };
};

/** Set (or clear) the stereo marking of an existing bond. */
export const setBondStereo = (
  molecule: Molecule,
  bondId: string,
  stereo: BondStereo
): Molecule => {
  return {
    ...molecule,
    bonds: molecule.bonds.map((bond) => {
      if (bond.id !== bondId) return bond;
      if (bond.order !== 1) return bond;
      const stereoFrom = stereo === 'none' ? undefined : stereoBondFrom(
        bond,
        (id) => molecule.bonds.filter((b) => b.a === id || b.b === id).length,
      );
      return { ...bond, stereo, stereoFrom };
    }),
  };
};

/**
 * Stamp a template onto the canvas. `x, y` is the click point; when
 * `attachTo` is given, the template's anchor atom is placed one bond length
 * from that atom (in the direction of the click) and bonded to it.
 */
export const stampTemplate = (
  molecule: Molecule,
  template: MoleculeTemplate,
  x: number,
  y: number,
  attachTo?: AtomId
): Molecule => {
  const target = attachTo
    ? molecule.atoms.find((a) => a.id === attachTo)
    : undefined;
  let anchorPos = { x, y };
  if (target) {
    const dx = x - target.x;
    const dy = y - target.y;
    const len = Math.hypot(dx, dy);
    const ux = len > 1 ? dx / len : 1;
    const uy = len > 1 ? dy / len : 0;
    anchorPos = {
      x: target.x + ux * STAMP_BOND,
      y: target.y + uy * STAMP_BOND,
    };
  }
  // Ring templates are positioned by their centre; the anchor vertex is
  // offset from the centre by the anchor atom's own offset.
  const origin = template.ring
    ? {
        x: anchorPos.x - template.atoms[template.anchor].dx,
        y: anchorPos.y - template.atoms[template.anchor].dy,
      }
    : anchorPos;
  const positions = templateAtomPositions(template, origin.x, origin.y);
  const ids = positions.map(() => createId('a'));
  const atoms: Atom[] = positions.map((p, i) => ({
    id: ids[i],
    element: p.element,
    x: p.x,
    y: p.y,
  }));
  const bonds: Bond[] = template.bonds.map((b) => ({
    id: createId('b'),
    a: ids[b.a],
    b: ids[b.b],
    order: b.order,
    ...(b.order === 1 && b.stereo && b.stereo !== 'none' ? { stereo: b.stereo, stereoFrom: ids[b.a] } : {}),
  }));
  if (target) {
    bonds.push({
      id: createId('b'),
      a: target.id,
      b: ids[template.anchor],
      order: 1,
    });
  }
  return {
    atoms: [...molecule.atoms, ...atoms],
    bonds: [...molecule.bonds, ...bonds],
  };
};

export const removeBond = (molecule: Molecule, bondId: string): Molecule => {
  return {
    ...molecule,
    bonds: molecule.bonds.filter((bond) => bond.id !== bondId),
  };
};

export const getBondByAtoms = (
  molecule: Molecule,
  a: AtomId,
  b: AtomId
): Bond | undefined => {
  const [na, nb] = normalizeBondPair(a, b);

  return molecule.bonds.find((bond) => {
    const [ba, bb] = normalizeBondPair(bond.a, bond.b);
    return ba === na && bb === nb;
  });
};
