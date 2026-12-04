import type { AtomId, BondOrder, BondStereo, Element, Molecule } from '../types/molecule'

/**
 * Programmatic molecule construction (used by the retained-name table, the
 * example gallery, and the tests). Atoms are [element, x, y]; bonds are
 * [indexA, indexB, order, stereo?]; A is the narrow end for stereo. Returned `ids` map spec index -> atom id.
 */

export interface BuiltMolecule {
  molecule: Molecule
  ids: AtomId[]
}

let counter = 0

export const buildMolecule = (
  atoms: Array<[Element, number, number]>,
  bonds: Array<[number, number, BondOrder, BondStereo?]>,
): BuiltMolecule => {
  const ids = atoms.map((_, i) => `b${counter}-${i}`)
  counter += 1
  return {
    molecule: {
      atoms: atoms.map(([element, x, y], i) => ({ id: ids[i], element, x, y })),
      bonds: bonds.map(([a, b, order, stereo], i) => ({
        id: `bb${counter}-${i}`,
        a: ids[a],
        b: ids[b],
        order,
        ...(order === 1 && stereo && stereo !== 'none' ? { stereo, stereoFrom: ids[a] } : {}),
      })),
    },
    ids,
  }
}

/** Zigzag carbon chain of `count` carbons, left to right. */
export const zigzag = (count: number, x0 = 80, y0 = 300, dx = 70, dy = 42): Array<[Element, number, number]> => {
  const atoms: Array<[Element, number, number]> = []
  for (let i = 0; i < count; i += 1) {
    atoms.push(['C', x0 + i * dx, y0 + (i % 2 === 0 ? 0 : -dy)])
  }
  return atoms
}

/** Straight horizontal chain of `count` carbons. */
export const straight = (count: number, x0 = 80, y0 = 300, dx = 70): Array<[Element, number, number]> => {
  const atoms: Array<[Element, number, number]> = []
  for (let i = 0; i < count; i += 1) {
    atoms.push(['C', x0 + i * dx, y0])
  }
  return atoms
}

/** Regular polygon ring of `count` atoms, centered at (cx, cy). */
export const ring = (
  count: number,
  cx = 320,
  cy = 300,
  r = 95,
  startAngle = -Math.PI / 2,
  element: Element = 'C',
): Array<[Element, number, number]> => {
  const atoms: Array<[Element, number, number]> = []
  for (let i = 0; i < count; i += 1) {
    const angle = startAngle + (i * 2 * Math.PI) / count
    atoms.push([element, cx + r * Math.cos(angle), cy + r * Math.sin(angle)])
  }
  return atoms
}

/** Bonds closing a ring of `count` atoms (0-1-2-...-0). */
export const ringBonds = (count: number, doubleAt: number[] = []): Array<[number, number, BondOrder]> => {
  const bonds: Array<[number, number, BondOrder]> = []
  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count
    bonds.push([i, j, doubleAt.includes(i) ? 2 : 1])
  }
  return bonds
}

/** Chain bonds 0-1-2-...-(count-1), with optional multiple bonds at given positions. */
export const chainBonds = (
  count: number,
  multiple: Record<number, BondOrder> = {},
): Array<[number, number, BondOrder]> => {
  const bonds: Array<[number, number, BondOrder]> = []
  for (let i = 0; i < count - 1; i += 1) {
    bonds.push([i, i + 1, multiple[i] ?? 1])
  }
  return bonds
}

/** Attach a single atom above atom `index` (zigzag substituent position). */
export const above = (atoms: Array<[Element, number, number]>, index: number, element: Element): number => {
  const [, x, y] = atoms[index]
  atoms.push([element, x + 14, y - 58])
  return atoms.length - 1
}

/** Attach a single atom below atom `index`. */
export const below = (atoms: Array<[Element, number, number]>, index: number, element: Element): number => {
  const [, x, y] = atoms[index]
  atoms.push([element, x + 14, y + 58])
  return atoms.length - 1
}
