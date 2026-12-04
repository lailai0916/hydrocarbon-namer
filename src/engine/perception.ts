import type { Atom, AtomId, Element, Molecule } from '../types/molecule'
import { buildAdjacency, getBondBetween, type AdjacentNode } from '../utils/graphUtils'
import { FUNCTIONAL_GROUPS, type GroupKind } from '../model/functionalGroups'

/** Groups that can be a principal (suffix) group. Nitro, halo, alkene,
 * alkyne, ether and thioether are prefix-only and never a principal group:
 * a lone -Cl is a chloro substituent, not a suffix. */
export const SUFFIX_CAPABLE_KINDS: Set<GroupKind> = new Set([
  'carboxylic-acid',
  'sulfonic-acid',
  'anhydride',
  'ester',
  'acyl-halide',
  'amide',
  'nitrile',
  'aldehyde',
  'ketone',
  'phenol',
  'alcohol',
  'amine',
  'thiol',
])

export interface DetectedGroup {
  kind: GroupKind
  priority: number
  /** Anchor carbon: the carbonyl/nitrile carbon, or the carbon bearing the group. */
  anchorC?: AtomId
  carbonylC?: AtomId
  hetero?: AtomId
  /** Ester: alkoxy oxygen + first carbon of the alkoxy chain. */
  alkoxyO?: AtomId
  alkoxyC?: AtomId
  /** Amide/amine: nitrogen + carbon roots attached to it (excluding the carbonyl C). */
  n?: AtomId
  nRoots?: AtomId[]
  /** Ether/thioether: the two carbon roots on the heteroatom. */
  sideRoots?: AtomId[]
  /** Anhydride: the two carbonyl carbons + the bridging oxygen. */
  carbonylC1?: AtomId
  carbonylC2?: AtomId
  bridgeO?: AtomId
  /** Acyl halide / halo: the halogen atom. */
  halogen?: AtomId
  /** Sulfonic acid: the sulfur atom. */
  sulfur?: AtomId
}

export interface Ring {
  atoms: AtomId[]
  size: number
  aromatic: boolean
}

export type RingSystemKind = 'single' | 'fused' | 'spiro' | 'bridged' | 'complex'

export interface RingSystem {
  ringIndices: number[]
  kind: RingSystemKind
}

export interface PerceivedMolecule {
  molecule: Molecule
  adjacency: Map<AtomId, AdjacentNode[]>
  atomById: Map<AtomId, Atom>
  /** Implicit hydrogen count per atom. */
  implicitH: Map<AtomId, number>
  /** Atoms whose valence exceeds the standard (before pattern exceptions). */
  valenceOverflow: AtomId[]
  groups: DetectedGroup[]
  rings: Ring[]
  ringSystems: RingSystem[]
  ringAtomSet: Set<AtomId>
  /** Atoms claimed by the nitro pattern (N and its O-), for formula/validation. */
  nitroAtoms: Set<AtomId>
  sulfonicSulfur: Set<AtomId>
}

const STANDARD_VALENCE: Record<Element, number> = {
  C: 4,
  N: 3,
  O: 2,
  S: 2,
  F: 1,
  Cl: 1,
  Br: 1,
  I: 1,
}

const bondOrderSum = (adjacency: Map<AtomId, AdjacentNode[]>, atomId: AtomId): number => {
  return (adjacency.get(atomId) ?? []).reduce((sum, n) => sum + n.bond.order, 0)
}

const neighborsOf = (adjacency: Map<AtomId, AdjacentNode[]>, atomId: AtomId): AdjacentNode[] => {
  return adjacency.get(atomId) ?? []
}

const isHalogen = (element: Element): boolean => element === 'F' || element === 'Cl' || element === 'Br' || element === 'I'

/* ------------------------------------------------------------------ */
/* SSSR via Horton's minimum cycle basis                               */
/* ------------------------------------------------------------------ */

const edgeKey = (a: AtomId, b: AtomId): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

const bfsTree = (
  adjacency: Map<AtomId, AdjacentNode[]>,
  root: AtomId,
): { parent: Map<AtomId, AtomId | null>; order: AtomId[] } => {
  const parent = new Map<AtomId, AtomId | null>()
  const queue: AtomId[] = [root]
  parent.set(root, null)
  const order: AtomId[] = []
  while (queue.length > 0) {
    const current = queue.shift() as AtomId
    order.push(current)
    for (const n of adjacency.get(current) ?? []) {
      if (!parent.has(n.atomId)) {
        parent.set(n.atomId, current)
        queue.push(n.atomId)
      }
    }
  }
  return { parent, order }
}

const pathInTree = (parent: Map<AtomId, AtomId | null>, from: AtomId, to: AtomId): AtomId[] | null => {
  const pathFrom: AtomId[] = []
  let cursor: AtomId | null = from
  const seen = new Set<AtomId>()
  while (cursor !== null && !seen.has(cursor)) {
    seen.add(cursor)
    pathFrom.push(cursor)
    cursor = parent.get(cursor) ?? null
  }
  const pathTo: AtomId[] = []
  cursor = to
  while (cursor !== null && !seen.has(cursor)) {
    pathTo.push(cursor)
    cursor = parent.get(cursor) ?? null
  }
  if (cursor === null) {
    return null
  }
  // cursor is the LCA; pathFrom ends at LCA, pathTo ends just before LCA
  const lcaIndex = pathFrom.indexOf(cursor)
  const path = [...pathFrom.slice(0, lcaIndex + 1), ...pathTo.reverse()]
  return path
}

const canonicalCycleKey = (edges: Set<string>): string => [...edges].sort().join(';')

const findSSSR = (molecule: Molecule, adjacency: Map<AtomId, AdjacentNode[]>): AtomId[][] => {
  const atomIds = molecule.atoms.map((a) => a.id)
  const cyclomatic = molecule.bonds.length - atomIds.length + 1
  if (cyclomatic <= 0) {
    return []
  }

  const treeEdges = new Set<string>()
  const allEdges = new Set<string>()
  for (const bond of molecule.bonds) {
    allEdges.add(edgeKey(bond.a, bond.b))
  }

  // Collect candidate cycles from shortest-path trees rooted at every vertex.
  const candidates = new Map<string, { edges: Set<string>; atoms: AtomId[] }>()
  for (const root of atomIds) {
    const { parent } = bfsTree(adjacency, root)
    const treeEdgeSet = new Set<string>()
    for (const [child, p] of parent) {
      if (p !== null) treeEdgeSet.add(edgeKey(child, p))
    }
    for (const bond of molecule.bonds) {
      const key = edgeKey(bond.a, bond.b)
      if (treeEdgeSet.has(key)) continue
      const path = pathInTree(parent, bond.a, bond.b)
      if (!path || path.length < 2) continue
      // The cycle is path(a..b) plus the edge (a,b); require it to be simple.
      const cycleAtoms = path
      if (new Set(cycleAtoms).size !== cycleAtoms.length) continue
      const edges = new Set<string>()
      for (let i = 0; i < cycleAtoms.length - 1; i += 1) {
        edges.add(edgeKey(cycleAtoms[i], cycleAtoms[i + 1]))
      }
      edges.add(key)
      const ckey = canonicalCycleKey(edges)
      if (!candidates.has(ckey)) {
        candidates.set(ckey, { edges, atoms: cycleAtoms })
      }
    }
    void treeEdges
  }

  // Greedy minimum cycle basis: shortest first, keep GF(2)-independent cycles.
  const sorted = [...candidates.values()].sort((a, b) => a.atoms.length - b.atoms.length)
  const basis = new Map<string, Set<string>>() // leading edge -> basis vector
  const sssr: AtomId[][] = []

  const reduce = (edges: Set<string>): Set<string> | null => {
    let current = new Set(edges)
    while (current.size > 0) {
      const leading = [...current].sort()[0]
      const basisVector = basis.get(leading)
      if (!basisVector) {
        return current
      }
      const next = new Set<string>()
      for (const e of current) {
        if (!basisVector.has(e)) next.add(e)
      }
      for (const e of basisVector) {
        if (!current.has(e)) next.add(e)
      }
      current = next
    }
    return null
  }

  for (const candidate of sorted) {
    if (sssr.length >= cyclomatic) break
    const reduced = reduce(candidate.edges)
    if (!reduced) continue
    const leading = [...reduced].sort()[0]
    basis.set(leading, reduced)
    sssr.push(candidate.atoms)
  }

  return sssr
}

/* ------------------------------------------------------------------ */
/* Aromaticity (Hückel 4n+2)                                           */
/* ------------------------------------------------------------------ */

const isAromaticRing = (
  ringAtoms: AtomId[],
  adjacency: Map<AtomId, AdjacentNode[]>,
  atomById: Map<AtomId, Atom>,
  implicitH: Map<AtomId, number>,
): boolean => {
  const ringSet = new Set(ringAtoms)
  let pi = 0
  for (const atomId of ringAtoms) {
    const atom = atomById.get(atomId)
    if (!atom) return false
    const neighbors = neighborsOf(adjacency, atomId)
    const inRing = neighbors.filter((n) => ringSet.has(n.atomId))
    if (inRing.length !== 2) return false
    const orderSum = bondOrderSum(adjacency, atomId)
    if (atom.element === 'C') {
      // sp2 carbon: one single + one double bond inside the ring (in-ring
      // sum 3). The TOTAL bond order sum cannot be used: a substituted ring
      // carbon (e.g. the C bearing -NO2 in nitrobenzene) has total 4.
      // Bridgehead exception: in-ring sum 2 with a double bond elsewhere
      // (in the fused ring, or exocyclic) is still sp2.
      const inRingSum = inRing.reduce((sum, n) => sum + n.bond.order, 0)
      const hasDouble = neighbors.some((n) => n.bond.order >= 2)
      if (inRingSum !== 3 && !(inRingSum === 2 && hasDouble)) return false
      const doubleInRing = inRing.filter((n) => n.bond.order === 2).length
      pi += doubleInRing // each double bond contributes 2 pi electrons; counted once per bond below
    } else if (atom.element === 'O' || atom.element === 'S') {
      // Lone-pair donor (furan/thiophene type): two single bonds in the ring.
      if (orderSum !== 2) return false
      pi += 2
    } else if (atom.element === 'N') {
      if (orderSum === 3) {
        // Pyridine-type N: lone pair not in the pi system.
        const doubleInRing = inRing.filter((n) => n.bond.order === 2).length
        if (doubleInRing !== 1) return false
        pi += 1 // the double bond contributes via the C side; see below
      } else if (orderSum === 2) {
        // Pyrrole-type N (has H): lone pair in the pi system.
        if ((implicitH.get(atomId) ?? 0) < 1) return false
        pi += 2
      } else {
        return false
      }
    } else {
      return false
    }
  }
  // Each double bond in the ring contributes 2 pi electrons. The loop above
  // counted each double bond once (from the carbon side) or via donors.
  // Recompute cleanly: 2 per ring double bond + 2 per lone-pair donor.
  let piClean = 0
  const seenBonds = new Set<string>()
  for (const atomId of ringAtoms) {
    for (const n of neighborsOf(adjacency, atomId)) {
      if (!ringSet.has(n.atomId)) continue
      const key = edgeKey(atomId, n.atomId)
      if (seenBonds.has(key)) continue
      seenBonds.add(key)
      if (n.bond.order === 2) piClean += 2
    }
  }
  for (const atomId of ringAtoms) {
    const atom = atomById.get(atomId)
    if (!atom) continue
    if ((atom.element === 'O' || atom.element === 'S') && bondOrderSum(adjacency, atomId) === 2) {
      piClean += 2
    }
    if (atom.element === 'N' && bondOrderSum(adjacency, atomId) === 2 && (implicitH.get(atomId) ?? 0) >= 1) {
      piClean += 2
    }
  }
  void pi
  return piClean >= 2 && (piClean - 2) % 4 === 0
}

/* ------------------------------------------------------------------ */
/* Functional-group detection                                          */
/* ------------------------------------------------------------------ */

const detectGroups = (
  molecule: Molecule,
  adjacency: Map<AtomId, AdjacentNode[]>,
  atomById: Map<AtomId, Atom>,
  ringAtomSet: Set<AtomId>,
  aromaticRings: Set<number>,
  rings: Ring[],
): { groups: DetectedGroup[]; nitroAtoms: Set<AtomId>; sulfonicSulfur: Set<AtomId> } => {
  const groups: DetectedGroup[] = []
  const nitroAtoms = new Set<AtomId>()
  const sulfonicSulfur = new Set<AtomId>()
  const claimed = new Set<AtomId>() // atoms already assigned to a group

  const atom = (id: AtomId): Atom | undefined => atomById.get(id)
  const elementOf = (id: AtomId): Element | undefined => atom(id)?.element

  const ringIndexOf = (atomId: AtomId): number => rings.findIndex((r) => r.atoms.includes(atomId))
  const isAromaticAtom = (atomId: AtomId): boolean => {
    const idx = ringIndexOf(atomId)
    return idx >= 0 && aromaticRings.has(idx)
  }

  const push = (group: DetectedGroup): void => {
    groups.push(group)
  }

  // 1. Anhydride: O bridging two carbonyl carbons.
  for (const a of molecule.atoms) {
    if (a.element !== 'O') continue
    const nbrs = neighborsOf(adjacency, a.id)
    if (nbrs.length !== 2) continue
    const carbonyls = nbrs.filter((n) => {
      const nb = atom(n.atomId)
      if (!nb || nb.element !== 'C') return false
      return neighborsOf(adjacency, n.atomId).some(
        (m) => m.atomId !== a.id && elementOf(m.atomId) === 'O' && m.bond.order === 2,
      )
    })
    if (carbonyls.length === 2) {
      push({
        kind: 'anhydride',
        priority: FUNCTIONAL_GROUPS.anhydride.priority,
        carbonylC1: carbonyls[0].atomId,
        carbonylC2: carbonyls[1].atomId,
        bridgeO: a.id,
        anchorC: carbonyls[0].atomId,
      })
      claimed.add(a.id)
      claimed.add(carbonyls[0].atomId)
      claimed.add(carbonyls[1].atomId)
    }
  }

  // 2. Carbonyl groups: acid / ester / amide / acyl halide / ketone / aldehyde.
  for (const a of molecule.atoms) {
    if (a.element !== 'C') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const oxo = nbrs.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 2)
    if (!oxo) continue
    const others = nbrs.filter((n) => n.atomId !== oxo.atomId)
    const oSingle = others.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 1)
    const nSingle = others.find((n) => elementOf(n.atomId) === 'N' && n.bond.order === 1)
    const xSingle = others.find((n) => isHalogen(elementOf(n.atomId) as Element) && n.bond.order === 1)
    const carbons = others.filter((n) => elementOf(n.atomId) === 'C')

    if (oSingle) {
      const oNbrs = neighborsOf(adjacency, oSingle.atomId).filter((m) => m.atomId !== a.id)
      const alkoxyC = oNbrs.find((m) => elementOf(m.atomId) === 'C')
      if (alkoxyC) {
        push({
          kind: 'ester',
          priority: FUNCTIONAL_GROUPS.ester.priority,
          carbonylC: a.id,
          anchorC: a.id,
          hetero: oSingle.atomId,
          alkoxyO: oSingle.atomId,
          alkoxyC: alkoxyC.atomId,
        })
      } else {
        push({
          kind: 'carboxylic-acid',
          priority: FUNCTIONAL_GROUPS['carboxylic-acid'].priority,
          carbonylC: a.id,
          anchorC: a.id,
          hetero: oSingle.atomId,
        })
      }
      claimed.add(a.id)
      claimed.add(oSingle.atomId)
      continue
    }
    if (nSingle) {
      const nNbrs = neighborsOf(adjacency, nSingle.atomId).filter((m) => m.atomId !== a.id)
      const nRoots = nNbrs.filter((m) => elementOf(m.atomId) === 'C').map((m) => m.atomId)
      push({
        kind: 'amide',
        priority: FUNCTIONAL_GROUPS.amide.priority,
        carbonylC: a.id,
        anchorC: a.id,
        hetero: nSingle.atomId,
        n: nSingle.atomId,
        nRoots,
      })
      claimed.add(a.id)
      claimed.add(nSingle.atomId)
      continue
    }
    if (xSingle) {
      push({
        kind: 'acyl-halide',
        priority: FUNCTIONAL_GROUPS['acyl-halide'].priority,
        carbonylC: a.id,
        anchorC: a.id,
        hetero: xSingle.atomId,
        halogen: xSingle.atomId,
      })
      claimed.add(a.id)
      claimed.add(xSingle.atomId)
      continue
    }
    if (carbons.length === 2) {
      push({
        kind: 'ketone',
        priority: FUNCTIONAL_GROUPS.ketone.priority,
        carbonylC: a.id,
        anchorC: a.id,
        hetero: oxo.atomId,
      })
      claimed.add(a.id)
      continue
    }
    // One carbon neighbour (or none) -> aldehyde.
    push({
      kind: 'aldehyde',
      priority: FUNCTIONAL_GROUPS.aldehyde.priority,
      carbonylC: a.id,
      anchorC: a.id,
      hetero: oxo.atomId,
    })
    claimed.add(a.id)
  }

  // 3. Nitrile: C≡N (N terminal).
  for (const a of molecule.atoms) {
    if (a.element !== 'N') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const triple = nbrs.find((n) => n.bond.order === 3 && elementOf(n.atomId) === 'C')
    if (triple && nbrs.length === 1) {
      push({
        kind: 'nitrile',
        priority: FUNCTIONAL_GROUPS.nitrile.priority,
        carbonylC: triple.atomId,
        anchorC: triple.atomId,
        hetero: a.id,
        n: a.id,
      })
      claimed.add(a.id)
      claimed.add(triple.atomId)
    }
  }

  // 4. Nitro / nitroso.
  for (const a of molecule.atoms) {
    if (a.element !== 'N') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const oDouble = nbrs.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 2)
    const oSingle = nbrs.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 1)
    const cSingle = nbrs.find((n) => elementOf(n.atomId) === 'C' && n.bond.order === 1)
    if (oDouble && oSingle && cSingle) {
      push({
        kind: 'nitro',
        priority: FUNCTIONAL_GROUPS.nitro.priority,
        anchorC: cSingle.atomId,
        hetero: a.id,
        n: a.id,
      })
      nitroAtoms.add(a.id)
      nitroAtoms.add(oSingle.atomId)
      claimed.add(a.id)
      claimed.add(oSingle.atomId)
      continue
    }
    if (oDouble && cSingle && nbrs.length === 2) {
      push({
        kind: 'nitroso',
        priority: FUNCTIONAL_GROUPS.nitroso.priority,
        anchorC: cSingle.atomId,
        hetero: a.id,
        n: a.id,
      })
      claimed.add(a.id)
    }
  }

  // 5. Sulfonic acid: S(=O)2(-OH)-C.
  for (const a of molecule.atoms) {
    if (a.element !== 'S') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const oDoubles = nbrs.filter((n) => elementOf(n.atomId) === 'O' && n.bond.order === 2)
    const oSingle = nbrs.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 1)
    const cSingle = nbrs.find((n) => elementOf(n.atomId) === 'C' && n.bond.order === 1)
    if (oDoubles.length === 2 && oSingle && cSingle) {
      push({
        kind: 'sulfonic-acid',
        priority: FUNCTIONAL_GROUPS['sulfonic-acid'].priority,
        anchorC: cSingle.atomId,
        hetero: a.id,
        sulfur: a.id,
      })
      sulfonicSulfur.add(a.id)
      claimed.add(a.id)
      claimed.add(oSingle.atomId)
    }
  }

  // 6. Oxygen groups: alcohol / phenol / ether (skip claimed oxygens).
  for (const a of molecule.atoms) {
    if (a.element !== 'O') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    // A double-bonded O is an oxo (=O) oxygen, not an alcohol/ether O.
    if (nbrs.some((n) => n.bond.order === 2)) continue
    const carbons = nbrs.filter((n) => elementOf(n.atomId) === 'C')
    if (carbons.length === 2) {
      push({
        kind: 'ether',
        priority: FUNCTIONAL_GROUPS.ether.priority,
        anchorC: carbons[0].atomId,
        hetero: a.id,
        sideRoots: [carbons[0].atomId, carbons[1].atomId],
      })
      claimed.add(a.id)
      continue
    }
    if (carbons.length === 1) {
      const c = carbons[0].atomId
      if (isAromaticAtom(c)) {
        push({
          kind: 'phenol',
          priority: FUNCTIONAL_GROUPS.phenol.priority,
          anchorC: c,
          hetero: a.id,
        })
      } else {
        push({
          kind: 'alcohol',
          priority: FUNCTIONAL_GROUPS.alcohol.priority,
          anchorC: c,
          hetero: a.id,
        })
      }
      claimed.add(a.id)
    }
  }

  // 7. Amines: N with 1-3 carbon neighbours (not claimed).
  for (const a of molecule.atoms) {
    if (a.element !== 'N') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const carbons = nbrs.filter((n) => elementOf(n.atomId) === 'C' && n.bond.order === 1)
    if (carbons.length >= 1 && carbons.length <= 3 && nbrs.length === carbons.length) {
      push({
        kind: 'amine',
        priority: FUNCTIONAL_GROUPS.amine.priority,
        anchorC: carbons[0].atomId,
        hetero: a.id,
        n: a.id,
        // N-substituents are the carbons on N OTHER than the anchor carbon
        // (a primary amine has none; a secondary amine has one).
        nRoots: carbons.slice(1).map((c) => c.atomId),
      })
      claimed.add(a.id)
    }
  }

  // 8. Sulfur groups: thiol / thioether.
  for (const a of molecule.atoms) {
    if (a.element !== 'S') continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const carbons = nbrs.filter((n) => elementOf(n.atomId) === 'C')
    if (carbons.length === 2) {
      push({
        kind: 'thioether',
        priority: FUNCTIONAL_GROUPS.thioether.priority,
        anchorC: carbons[0].atomId,
        hetero: a.id,
        sideRoots: [carbons[0].atomId, carbons[1].atomId],
      })
      claimed.add(a.id)
      continue
    }
    if (carbons.length === 1) {
      push({
        kind: 'thiol',
        priority: FUNCTIONAL_GROUPS.thiol.priority,
        anchorC: carbons[0].atomId,
        hetero: a.id,
        sulfur: a.id,
      })
      claimed.add(a.id)
    }
  }

  // 9. Halogens.
  for (const a of molecule.atoms) {
    if (!isHalogen(a.element)) continue
    if (claimed.has(a.id)) continue
    const nbrs = neighborsOf(adjacency, a.id)
    const c = nbrs.find((n) => elementOf(n.atomId) === 'C')
    if (c) {
      push({
        kind: 'halo',
        priority: FUNCTIONAL_GROUPS.halo.priority,
        anchorC: c.atomId,
        hetero: a.id,
        halogen: a.id,
      })
      claimed.add(a.id)
    }
  }

  void ringAtomSet
  return { groups, nitroAtoms, sulfonicSulfur }
}

/* ------------------------------------------------------------------ */
/* Main entry                                                          */
/* ------------------------------------------------------------------ */

export const perceive = (molecule: Molecule): PerceivedMolecule => {
  const adjacency = buildAdjacency(molecule)
  const atomById = new Map(molecule.atoms.map((a) => [a.id, a]))

  // Implicit hydrogens (first pass, before nitro/sulfonic special-casing).
  const implicitH = new Map<AtomId, number>()
  for (const a of molecule.atoms) {
    const valence = STANDARD_VALENCE[a.element]
    const sum = bondOrderSum(adjacency, a.id)
    implicitH.set(a.id, Math.max(0, valence - sum))
  }

  // Rings (SSSR) + aromaticity.
  const sssrAtoms = findSSSR(molecule, adjacency)
  const ringAtomSet = new Set<AtomId>()
  for (const ring of sssrAtoms) {
    for (const id of ring) ringAtomSet.add(id)
  }
  const rings: Ring[] = sssrAtoms.map((atoms) => ({
    atoms,
    size: atoms.length,
    aromatic: false,
  }))
  const aromaticRings = new Set<number>()
  rings.forEach((ring, index) => {
    if (isAromaticRing(ring.atoms, adjacency, atomById, implicitH)) {
      ring.aromatic = true
      aromaticRings.add(index)
    }
  })

  // Ring systems + classification.
  const ringSystems: RingSystem[] = []
  const assigned = new Set<number>()
  for (let i = 0; i < rings.length; i += 1) {
    if (assigned.has(i)) continue
    const system = [i]
    assigned.add(i)
    let grew = true
    while (grew) {
      grew = false
      for (let j = 0; j < rings.length; j += 1) {
        if (assigned.has(j)) continue
        const shared = rings[j].atoms.some((a) => system.some((k) => rings[k].atoms.includes(a)))
        if (shared) {
          system.push(j)
          assigned.add(j)
          grew = true
        }
      }
    }
    let kind: RingSystemKind = 'single'
    if (system.length > 1) {
      const sharedCounts = new Map<string, number>()
      for (let x = 0; x < system.length; x += 1) {
        for (let y = x + 1; y < system.length; y += 1) {
          const shared = rings[system[x]].atoms.filter((a) => rings[system[y]].atoms.includes(a))
          sharedCounts.set(`${x}-${y}`, shared.length)
          void shared
        }
      }
      const counts = [...sharedCounts.values()]
      const maxShared = Math.max(...counts)
      const allShareBond = system.every((_, xi) => {
        if (xi === 0) return true
        return counts.some((c) => c >= 2)
      })
      void allShareBond
      if (counts.every((c) => c === 1)) {
        kind = 'spiro'
      } else if (counts.every((c) => c === 2)) {
        // Shared pairs are bonded -> fused; not bonded -> bridged.
        let fused = true
        for (let x = 0; x < system.length; x += 1) {
          for (let y = x + 1; y < system.length; y += 1) {
            const shared = rings[system[x]].atoms.filter((a) => rings[system[y]].atoms.includes(a))
            if (shared.length === 2) {
              const bond = getBondBetween(adjacency, shared[0], shared[1])
              if (!bond) fused = false
            }
          }
        }
        kind = fused ? 'fused' : 'bridged'
      } else if (maxShared >= 2) {
        kind = 'bridged'
      } else {
        kind = 'complex'
      }
    }
    ringSystems.push({ ringIndices: system, kind })
  }

  // Functional groups.
  const { groups, nitroAtoms, sulfonicSulfur } = detectGroups(
    molecule,
    adjacency,
    atomById,
    ringAtomSet,
    aromaticRings,
    rings,
  )

  // Fix implicit H for nitro O- (single-bonded O on a nitro N has no H).
  for (const nId of nitroAtoms) {
    const a = atomById.get(nId)
    if (!a) continue
    if (a.element === 'O') implicitH.set(nId, 0)
    if (a.element === 'N') implicitH.set(nId, 0)
  }

  // Valence overflow (before pattern exceptions).
  const valenceOverflow: AtomId[] = []
  for (const a of molecule.atoms) {
    const sum = bondOrderSum(adjacency, a.id)
    const limit = STANDARD_VALENCE[a.element]
    if (nitroAtoms.has(a.id) && a.element === 'N') continue // nitro N may reach 4
    if (sulfonicSulfur.has(a.id)) continue // S(VI) may reach 6
    if (sum > limit) valenceOverflow.push(a.id)
  }

  return {
    molecule,
    adjacency,
    atomById,
    implicitH,
    valenceOverflow,
    groups,
    rings,
    ringSystems,
    ringAtomSet,
    nitroAtoms,
    sulfonicSulfur,
  }
}

/** Highest-priority group kind present, or null. */
export const principalGroupKind = (perceived: PerceivedMolecule): GroupKind | null => {
  let best: DetectedGroup | null = null
  for (const g of perceived.groups) {
    if (!best || g.priority > best.priority) best = g
  }
  return best ? best.kind : null
}

/** All detected groups of a given kind. */
export const groupsOfKind = (perceived: PerceivedMolecule, kind: GroupKind): DetectedGroup[] => {
  return perceived.groups.filter((g) => g.kind === kind)
}
