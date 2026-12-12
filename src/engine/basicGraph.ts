import type { AtomId, Element, Molecule } from '../types/molecule'
import { buildAdjacency, getBondKey } from '../utils/graphUtils'

export const STANDARD_VALENCE: Record<Element, number> = {
  C: 4, N: 3, O: 2, S: 2, F: 1, Cl: 1, Br: 1, I: 1,
}

/** Cheap graph and local-valence facts. No cycle enumeration or naming. */
export function inspectGraph(molecule: Molecule) {
  const elements = new Map(molecule.atoms.map(({ id, element }) => [id, element]))
  const pairs = new Set<string>()
  let malformed: 'unknownAtom' | 'selfBond' | 'duplicateBond' | undefined
  const bonds = molecule.bonds.filter(({ a, b }) => {
    const key = getBondKey(a, b)
    const issue = !elements.has(a) || !elements.has(b) ? 'unknownAtom'
      : a === b ? 'selfBond'
      : pairs.has(key) ? 'duplicateBond'
      : undefined
    malformed ??= issue
    if (issue) return false
    pairs.add(key)
    return true
  })
  const adjacency = buildAdjacency({ atoms: molecule.atoms, bonds })
  const seen = new Set<AtomId>()
  const stack: AtomId[] = []
  let components = 0
  for (const root of elements.keys()) {
    if (seen.has(root)) continue
    seen.add(root)
    stack.push(root)
    components += 1
    while (stack.length) {
      for (const neighbor of adjacency.get(stack.pop()!) ?? []) {
        if (seen.has(neighbor.atomId)) continue
        seen.add(neighbor.atomId)
        stack.push(neighbor.atomId)
      }
    }
  }

  const nitroAtoms = new Set<AtomId>()
  const sulfonicSulfur = new Set<AtomId>()
  for (const { id, element } of molecule.atoms) {
    if (element !== 'N' && element !== 'S') continue
    let doubleO = 0
    let singleC = 0
    let singleO: AtomId | undefined
    for (const { atomId, bond } of adjacency.get(id) ?? []) {
      const other = elements.get(atomId)
      if (other === 'O' && bond.order === 2) doubleO += 1
      if (other === 'O' && bond.order === 1) singleO ??= atomId
      if (other === 'C' && bond.order === 1) singleC += 1
    }
    if (singleO === undefined || singleC === 0) continue
    if (element === 'N' && doubleO >= 1) {
      nitroAtoms.add(id)
      nitroAtoms.add(singleO)
    }
    if (element === 'S' && doubleO === 2) sulfonicSulfur.add(id)
  }

  const implicitH = new Map<AtomId, number>()
  const valenceOverflow: AtomId[] = []
  let unknownElement: string | undefined
  for (const { id, element } of molecule.atoms) {
    if (!Object.hasOwn(STANDARD_VALENCE, element)) {
      unknownElement ??= element
      continue
    }
    const sum = (adjacency.get(id) ?? []).reduce((acc, { bond }) => acc + bond.order, 0)
    const limit = STANDARD_VALENCE[element]
    implicitH.set(id, nitroAtoms.has(id) ? 0 : Math.max(0, limit - sum))
    const max = element === 'N' && nitroAtoms.has(id) ? 4 : sulfonicSulfur.has(id) ? 6 : limit
    if (sum > max) valenceOverflow.push(id)
  }
  return {
    malformed, unknownElement, components, implicitH, valenceOverflow,
    // The cycle-space dimension, also the size of any independent cycle basis.
    ringCount: bonds.length - elements.size + components,
  }
}
