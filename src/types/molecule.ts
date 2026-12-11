export type AtomId = string
export type BondId = string

export type Element = 'C' | 'O' | 'N' | 'S' | 'F' | 'Cl' | 'Br' | 'I'

export type BondOrder = 1 | 2 | 3

/** Stereo marking on a single bond: wedge = out of the plane, hash = into the plane. */
export type BondStereo = 'none' | 'wedge' | 'hash'

export interface Atom {
  id: AtomId
  element: Element
  x: number
  y: number
  /** Formal charge. v1 only uses it internally for the nitro group N(+1)/O(-1). */
  charge?: 0 | 1 | -1
}

export interface Bond {
  id: BondId
  a: AtomId
  b: AtomId
  order: BondOrder
  stereo?: BondStereo
  /** Atom at the narrow end of the wedge/hash; stereo is specified here. */
  stereoFrom?: AtomId
}

export interface Molecule {
  atoms: Atom[]
  bonds: Bond[]
}

export type ToolMode =
  | 'select'
  | 'add-carbon'
  | 'add-oxygen'
  | 'add-nitrogen'
  | 'add-sulfur'
  | 'add-fluorine'
  | 'add-chlorine'
  | 'add-bromine'
  | 'add-iodine'
  | 'bond-1'
  | 'bond-2'
  | 'bond-3'
  | 'bond-wedge'
  | 'bond-hash'
  | 'delete'

export type MoleculeType =
  | 'alkane'
  | 'alkene'
  | 'alkyne'
  | 'enyne'
  | 'alcohol'
  | 'phenol'
  | 'ether'
  | 'thiol'
  | 'aldehyde'
  | 'ketone'
  | 'carboxylic-acid'
  | 'ester'
  | 'acyl-halide'
  | 'amide'
  | 'anhydride'
  | 'nitrile'
  | 'amine'
  | 'haloalkane'
  | 'nitro'
  | 'sulfonic-acid'
  | 'quinone'
  | 'cycloalkane'
  | 'cycloalkene'
  | 'arene'
  | 'heterocycle'
  | 'fused'
  | 'spiro'
  | 'bridged'
  | 'multifunctional'
