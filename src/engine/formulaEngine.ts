import type { Molecule } from '../types/molecule'
import { inspectGraph } from './basicGraph'

export interface FormulaResult {
  carbon: number
  hydrogen: number
  formula: string
  /** Element counts including implicit H (Hill order when rendered). */
  counts: Map<string, number>
}

/**
 * Molecular formula in Hill order (C first, H second, the rest
 * alphabetical), using perception's implicit-H counts (nitro and sulfonic
 * patterns special-cased there). E.g. nitrobenzene C6H5NO2, ethyl
 * ethanoate C4H8O2, N-methylethanamide C3H7NO.
 */
export const computeFormula = (molecule: Molecule, graph = inspectGraph(molecule)): FormulaResult => {
  if (molecule.atoms.length === 0) {
    return { carbon: 0, hydrogen: 0, formula: '-', counts: new Map() }
  }
  const counts = new Map<string, number>()
  for (const atom of molecule.atoms) {
    counts.set(atom.element, (counts.get(atom.element) ?? 0) + 1)
  }
  let hydrogen = 0
  for (const count of graph.implicitH.values()) {
    hydrogen += count
  }
  if (hydrogen > 0) counts.set('H', (counts.get('H') ?? 0) + hydrogen)

  const order = (element: string): number => (element === 'C' ? 0 : counts.has('C') && element === 'H' ? 1 : 2)
  const sorted = [...counts.entries()].sort((a, b) => {
    const byClass = order(a[0]) - order(b[0])
    if (byClass !== 0) return byClass
    return a[0].localeCompare(b[0])
  })
  const formula = sorted.map(([element, count]) => (count === 1 ? element : `${element}${count}`)).join('')
  return {
    carbon: counts.get('C') ?? 0,
    hydrogen: counts.get('H') ?? 0,
    formula,
    counts,
  }
}
