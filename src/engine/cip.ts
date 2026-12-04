import type { AtomId, Element } from '../types/molecule'
import type { PerceivedMolecule } from './perception'

/**
 * Cahn–Ingold–Prelog ranking (Blue Book P-92), reimplemented from the
 * published rules (RDKit's CIPMol.cpp follows the same sphere-expansion
 * idea): compare substituents sphere by sphere, atomic numbers in
 * descending order, double/triple bonds expanded as duplicate (phantom)
 * atoms, implicit hydrogens counted as atomic number 1.
 */

export const ATOMIC_NUMBER: Record<Element, number> = {
  C: 6,
  N: 7,
  O: 8,
  F: 9,
  S: 16,
  Cl: 17,
  Br: 35,
  I: 53,
}

const MAX_DEPTH = 8

interface CipNode {
  atom: AtomId
  /** Phantom atoms (duplicates from multiple bonds, or revisited ring atoms) do not expand. */
  phantom: boolean
  parent: AtomId | null
  ancestors: Set<AtomId>
}

const nodeAtomicNumber = (node: CipNode, perceived: PerceivedMolecule): number => {
  if (node.atom === 'H') return 1
  const atom = perceived.atomById.get(node.atom)
  return atom ? ATOMIC_NUMBER[atom.element] : 0
}

const expandSphere = (nodes: CipNode[], perceived: PerceivedMolecule): CipNode[] => {
  const next: CipNode[] = []
  for (const node of nodes) {
    if (node.phantom) continue
    const neighbors = perceived.adjacency.get(node.atom) ?? []
    for (const n of neighbors) {
      if (n.atomId === node.parent) continue
      const isRevisit = node.ancestors.has(n.atomId)
      for (let k = 0; k < n.bond.order; k += 1) {
        next.push({
          atom: n.atomId,
          phantom: k > 0 || isRevisit,
          parent: node.atom,
          ancestors: new Set([...node.ancestors, node.atom]),
        })
      }
    }
    // Implicit hydrogens count as atomic number 1.
    const hCount = perceived.implicitH.get(node.atom) ?? 0
    for (let k = 0; k < hCount; k += 1) {
      next.push({ atom: 'H', phantom: true, parent: node.atom, ancestors: new Set([...node.ancestors, node.atom]) })
    }
  }
  next.sort((a, b) => nodeAtomicNumber(b, perceived) - nodeAtomicNumber(a, perceived))
  return next
}

/**
 * Compare two substituents rooted at `a` and `b` (both attached to a common
 * centre; `fromA`/`fromB` is that centre, excluded from the expansion).
 * Returns -1 if `a` outranks `b`, 1 if `b` outranks `a`, 0 on a tie.
 */
export const compareCipSubstituents = (
  a: AtomId,
  b: AtomId,
  fromA: AtomId,
  fromB: AtomId,
  perceived: PerceivedMolecule,
): number => {
  let sphereA: CipNode[] = [{ atom: a, phantom: false, parent: fromA, ancestors: new Set([fromA]) }]
  let sphereB: CipNode[] = [{ atom: b, phantom: false, parent: fromB, ancestors: new Set([fromB]) }]

  for (let depth = 0; depth < MAX_DEPTH; depth += 1) {
    const numsA = sphereA.map((n) => nodeAtomicNumber(n, perceived)).sort((x, y) => y - x)
    const numsB = sphereB.map((n) => nodeAtomicNumber(n, perceived)).sort((x, y) => y - x)
    const len = Math.max(numsA.length, numsB.length)
    for (let i = 0; i < len; i += 1) {
      const av = numsA[i] ?? 0
      const bv = numsB[i] ?? 0
      if (av !== bv) return av > bv ? -1 : 1
    }
    sphereA = expandSphere(sphereA, perceived)
    sphereB = expandSphere(sphereB, perceived)
    if (sphereA.length === 0 && sphereB.length === 0) break
  }
  return 0
}

/** Rank the neighbours of `centre` by CIP priority, highest first. */
export const cipRank = (
  centre: AtomId,
  neighbours: AtomId[],
  perceived: PerceivedMolecule,
): AtomId[] => {
  return [...neighbours].sort((a, b) => compareCipSubstituents(a, b, centre, centre, perceived))
}

/**
 * Environment signature of a substituent (used for the meso check): the
 * CIP sphere lists flattened into a string. Two stereocentres with the
 * same signature sit in identical chemical environments.
 */
export const cipEnvironmentSignature = (
  root: AtomId,
  from: AtomId,
  perceived: PerceivedMolecule,
): string => {
  let sphere: CipNode[] = [{ atom: root, phantom: false, parent: from, ancestors: new Set([from]) }]
  const parts: string[] = []
  for (let depth = 0; depth < 5; depth += 1) {
    const nums = sphere.map((n) => nodeAtomicNumber(n, perceived)).sort((x, y) => y - x)
    parts.push(nums.join(','))
    sphere = expandSphere(sphere, perceived)
    if (sphere.length === 0) break
  }
  return parts.join('|')
}
