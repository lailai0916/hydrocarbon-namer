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

/** All six-membered cycles that trace a drawn hexagon (regular or rotated). */
const hexArea = (ring: AtomId[], atomById: Map<AtomId, Atom>): number => {
  let sum = 0
  for (let i = 0; i < ring.length; i += 1) {
    const from = atomById.get(ring[i])
    const to = atomById.get(ring[(i + 1) % ring.length])
    if (!from || !to) return 0
    sum += from.x * to.y - to.x * from.y
  }
  return sum / 2
}

const hexRotation = (ring: AtomId[], atomById: Map<AtomId, Atom>): number => {
  let cx = 0
  let cy = 0
  for (const id of ring) {
    const atom = atomById.get(id)
    if (!atom) return -1
    cx += atom.x
    cy += atom.y
  }
  cx = cx / ring.length
  cy = cy / ring.length
  let turn = 0
  for (let i = 0; i < ring.length; i += 1) {
    const from = atomById.get(ring[i])
    const to = atomById.get(ring[(i + 1) % ring.length])
    if (!from || !to) return -1
    turn += (from.x - cx) * (to.y - cy) - (from.y - cy) * (to.x - cx)
  }
  return turn > 0 ? 1 : -1
}

// A drawn hexagon comes back as six atoms, but the join to the next ring can
// look like a shortcut across two corners. Normalising lets every closed walk
// end on the same six vertices so panel lookup sees one hexagon per ring.
const hexPerimeter = (ring: AtomId[], atomById: Map<AtomId, Atom>): AtomId[] | null => {
  const cx = ring.reduce((sum, id) => sum + (atomById.get(id)?.x ?? 0), 0) / ring.length
  const cy = ring.reduce((sum, id) => sum + (atomById.get(id)?.y ?? 0), 0) / ring.length
  const ranked = ring.map((id) => ({
    id,
    angle: Math.atan2((atomById.get(id)?.y ?? 0) - cy, (atomById.get(id)?.x ?? 0) - cx),
  }))
  ranked.sort((a, b) => a.angle - b.angle)
  const sorted = ranked.map((entry) => entry.id)
  const turn = hexRotation(sorted, atomById)
  return turn > 0 ? sorted : sorted.slice().reverse()
}
const drawnHexagons = (molecule: Molecule): { edges: Set<string>; atoms: AtomId[] }[] => {
  const atomById = new Map(molecule.atoms.map((a) => [a.id, a]))
  const neighbors = new Map<AtomId, AtomId[]>()
  for (const bond of molecule.bonds) {
    const left = neighbors.get(bond.a) ?? []
    left.push(bond.b)
    neighbors.set(bond.a, left)
    const right = neighbors.get(bond.b) ?? []
    right.push(bond.a)
    neighbors.set(bond.b, right)
  }
  const out: { edges: Set<string>; atoms: AtomId[] }[] = []
  const seen = new Set<string>()
  // Depth-first walk from every atom, keeping the walk simple.
  const record = (path: AtomId[]): void => {
    if (path.length !== 6) return
    if (hexRotation(path, atomById) < 0) return
    if (Math.abs(hexArea(path, atomById)) < 900) return
    const key = [...path].sort().join(',')
    if (seen.has(key)) return
    seen.add(key)
    const edges = new Set<string>()
    for (let i = 0; i < path.length; i += 1) {
      edges.add(edgeKey(path[i], path[(i + 1) % path.length]))
    }
    const trimmed = hexPerimeter(path, atomById)
    if (trimmed === null) return
    const tight = new Set<string>()
    for (let i = 0; i < trimmed.length; i += 1) {
      tight.add(edgeKey(trimmed[i], trimmed[(i + 1) % trimmed.length]))
    }
    out.push({ edges: tight, atoms: trimmed })
  }
  const walk = (path: AtomId[]): void => {
    if (path.length === 6) {
      const last = path[path.length - 1]
      const closes = neighbors.get(last) ?? []
      for (const next of closes) {
        if (next === path[0]) record(path)
      }
      return
    }
    const nexts = neighbors.get(path[path.length - 1]) ?? []
    for (const next of nexts) {
      if (path.includes(next)) continue
      if (next < path[0]) continue
      path.push(next)
      walk(path)
      path.pop()
    }
  }
  for (const atom of molecule.atoms) walk([atom.id])
  return out
}


/** Classification of one ring system by how its rings touch. Rings that share
 *  the bond between two atoms are fused; rings meeting at one atom are spiro;
 *  rings joined through longer bridges are bridged (ortho-fused rings, whose
 *  shared bond lies on the system's perimeter, are fused even when the sketch
 *  leaves a ring undrawn as a panel — that is how phenanthrene is drawn). */
const classifyRingSystem = (
  rings: Ring[],
  system: number[],
  adjacency: Map<AtomId, AdjacentNode[]>,
  molecule: Molecule,
  atomById: Map<AtomId, Atom>,
  panels: DrawnPanel[],
): RingSystemKind => {
  if (system.length < 2) return 'single'
  let fused = 0
  let spiro = 0
  let wide = 0
  for (const index of system) {
    const left = rings[index].atoms
    let neighbours = 0
    for (const other of system) {
      if (other === index) continue
      const right = rings[other].atoms
      let common = 0
      let first: AtomId = ''
      let second: AtomId = ''
      for (const atom of left) {
        if (right.indexOf(atom) >= 0) {
          if (common === 0) first = atom
          if (common === 1) second = atom
          common = common + 1
        }
      }
      if (common === 1) {
        spiro = spiro + 1
        neighbours = neighbours + 1
      }
      const paired = common === 2 ? getBondBetween(adjacency, first, second) !== null : false
      if (paired) {
        fused = fused + 1
        neighbours = neighbours + 1
      }
    }
    if (neighbours > 2) wide = wide + 1
  }
  const fusedPairs = Math.floor(fused / 2)
  if (fusedPairs === 0 && spiro > 0 && wide === 0) return 'spiro'
  if (fusedPairs === 0) return 'bridged'
  if (wide > 0) return 'bridged'
  let drawn = 0
  for (const index of system) {
    const ringAtoms = rings[index].atoms
    for (const panel of panels) {
      const inside = ringAtoms.reduce((n, id) => n + (panel.atoms.indexOf(id) >= 0 ? 1 : 0), 0)
      if (inside < ringAtoms.length) continue
      drawn = drawn + 1
    }
  }
  if (drawn * 2 >= system.length) return 'fused'
  // Every shared bond on the perimeter describes ortho-fusion (phenanthrene),
  // which needs no drawn panel of the middle ring.
  let edges = 0
  const onPerimeter = new Set<string>()
  for (const index of system) {
    const ringAtoms = rings[index].atoms
    const total = ringAtoms.length
    for (let i = 0; i < total; i += 1) {
      const a = ringAtoms[i]
      const b = ringAtoms[(i + 1) % total]
      edges = edges + 1
      for (const other of system) {
        if (other === index) continue
        const right = rings[other].atoms
        const ia = right.indexOf(a)
        const ib = right.indexOf(b)
        if (ia < 0 || ib < 0 || (ia - ib + right.length) % right.length !== 1) continue
        onPerimeter.add(a < b ? a + '|' + b : b + '|' + a)
      }
    }
  }
  if (onPerimeter.size === fusedPairs) return 'fused'
  return 'bridged'
}

export const findSSSR = (molecule: Molecule, adjacency: Map<AtomId, AdjacentNode[]>): AtomId[][] => {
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

  // Drawn polygons: axis-aligned (or rotated) hexagons traced by the user.
  // The editor stacks ring templates, so a fused ring shares a face and the
  // shortest cycle through it is not necessarily the drawn hexagon.
  const polygons = drawnHexagons(molecule)
  const ordered: { edges: Set<string>; atoms: AtomId[] }[] = []
  for (const polygon of polygons) ordered.push(polygon)
  for (const candidate of candidates.values()) ordered.push(candidate)
  ordered.sort((a, b) => a.atoms.length - b.atoms.length)
  const sorted = ordered

  // Greedy minimum cycle basis: shortest first, keep GF(2)-independent cycles.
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

const planarWrite = (value: number): void => {
  void value
}

const isAromaticRing = (
  ringAtoms: AtomId[],
  adjacency: Map<AtomId, AdjacentNode[]>,
  atomById: Map<AtomId, Atom>,
  implicitH: Map<AtomId, number>,
): boolean => {
  const ringSet = new Set(ringAtoms)
  let planar = 0
  let donors = 0
  for (const atomId of ringAtoms) {
    const atom = atomById.get(atomId)
    if (!atom) return false
    const neighbors = neighborsOf(adjacency, atomId)
    let sum = 0
    for (const n of neighbors) {
      if (!ringSet.has(n.atomId)) continue
      sum += n.bond.order
    }
    if (atom.element === 'C') {
      const hasDouble = neighbors.some((n) => n.bond.order >= 2)
      if (sum !== 3 && !(sum === 2 && hasDouble)) return false
      planar += 1
    } else if (atom.element === 'O' || atom.element === 'S') {
      if (bondOrderSum(adjacency, atomId) !== 2) return false
      donors += 2
    } else if (atom.element === 'N') {
      const total = bondOrderSum(adjacency, atomId)
      let ok = false
      if (total === 3) ok = neighbors.some((n) => n.bond.order === 2 && ringSet.has(n.atomId))
      if (total === 2) ok = (implicitH.get(atomId) ?? 0) >= 1
      if (!ok) return false
      if (total === 2) donors += 2
    } else {
      return false
    }
  }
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
  piClean += donors
  if (piClean >= 2 && (piClean - 2) % 4 === 0) return true
  // Aromatic rings from the panel templates are drawn without an inner bond,
  // so a six-membered carbon ring made of single bonds is aromatic when most
  // corners carry the short panel stub bond; a lone substituent hangs off one
  // corner only.
  const NEAR = 70
  let stub = 0
  for (const atomId of ringAtoms) {
    const from = atomById.get(atomId)
    if (!from) continue
    for (const other of atomById.values()) {
      if (ringSet.has(other.id)) continue
      if (Math.hypot(other.x - from.x, other.y - from.y) > NEAR) continue
      stub += 1
      break
    }
  }
  if (piClean === 0 && planar === 6 && stub >= 3) return true
  return false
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

const hasPiBond = (
  molecule: Molecule,
  adjacency: Map<AtomId, AdjacentNode[]>,
  ringAtoms: AtomId[],
): boolean => {
  const ringSet = new Set(ringAtoms)
  let count = 0
  for (const bond of molecule.bonds) {
    if (bond.order < 2) continue
    if (ringSet.has(bond.a) && ringSet.has(bond.b)) count += 1
  }
  return count >= 2
}

const hasRingDouble = (ring: Ring | { atoms: AtomId[] }, bonds: Bond[]): boolean => {
  const ringSet = new Set<AtomId>()
  for (const atom of ring.atoms) ringSet.add(atom)
  let count = 0
  for (const bond of bonds) {
    if (bond.order < 2) continue
    if (!ringSet.has(bond.a)) continue
    if (!ringSet.has(bond.b)) continue
    count = count + 1
  }
  return count >= 2
}

const sharesAtoms = (left: AtomId[], right: AtomId[]): boolean => {
  let found = false
  for (const atom of left) {
    for (const other of right) {
      if (atom === other) found = true
    }
  }
  return found
}

/** Aromatic panel: six carbon corners, all single and half-chained; most
 *  corners carry the short panel stub bond to the neighbouring band. */
const isFusedPanel = (
  ringAtoms: AtomId[],
  atomList: Atom[],
  adjacency: Map<AtomId, AdjacentNode[]>,
  atomById: Map<AtomId, Atom>,
): boolean => {
  if (ringAtoms.length !== 6) return false
  const ringSet = new Set(ringAtoms)
  let corners = 0
  let stub = 0
  for (const atomId of ringAtoms) {
    const from = atomById.get(atomId)
    if (!from) return false
    if (from.element !== 'C') return false
    const neighbors = neighborsOf(adjacency, atomId)
    const inRing = neighbors.filter((n) => ringSet.has(n.atomId))
    let sum = 0
    for (const n of inRing) sum += n.bond.order
    if (sum !== 2) return false
    corners += 1
    let hit = 0
    for (const other of atomList) {
      if (ringSet.has(other.id)) continue
      if (Math.hypot(other.x - from.x, other.y - from.y) > 70) continue
      hit = 1
      break
    }
    stub += hit
  }
  return corners === 6 && stub >= 5
}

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
  // Aromaticity needs the whole ring system: a fused benzene ring is drawn
  // without an inner bond, so it relies on its neighbours to decide.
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
  // Drawn fused bands (anthracene, phenanthrene, tetracene) keep every ring
  // single-bonded, so Hückel per ring cannot classify them. A drawn hexagon
  // with real pi bonds that shares a ring face with another drawn hexagon is
  // aromatic.
  const panelRings = drawnHexagons(molecule)
  let panelCount = 0
  for (const panel of panelRings) {
    let shared = 0
    for (const other of panelRings) {
      if (other === panel) continue
      if (sharesAtoms(panel.atoms, other.atoms)) shared = shared + 1
    }
    if (shared < 1) continue
    let neck = 0
    for (const from of panel.atoms) {
      let joined = 0
      const p = atomById.get(from)
      if (!p) continue
      for (const other of molecule.atoms) {
        if (panel.atoms.includes(other.id)) continue
        if (Math.hypot(other.x - p.x, other.y - p.y) < 70) joined = joined + 1
      }
      if (joined > 1) neck = neck + 1
    }
    if (neck > 0) continue
    let turn = 0
    for (let i = 0; i < panel.atoms.length; i += 1) {
      const from = atomById.get(panel.atoms[i])
      const to = atomById.get(panel.atoms[(i + 1) % panel.atoms.length])
      if (!from || !to) continue
      turn += Math.abs(Math.hypot(to.x - from.x, to.y - from.y) - 95)
    }
    if (turn > 12) continue
    let piBonds = 0
    for (const bond of molecule.bonds) {
      if (panel.atoms.includes(bond.a) && panel.atoms.includes(bond.b) && bond.order > 1) piBonds = piBonds + 1
    }
    if (piBonds < 2) continue
    rings.forEach((ring, index) => {
      const inside = ring.atoms.reduce((n, id) => n + (panel.atoms.includes(id) ? 1 : 0), 0)
      if (inside < 6) return
      ring.aromatic = true
      aromaticRings.add(index)
      panelCount = panelCount + 1
    })
  }
  void panelCount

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
    const kind = classifyRingSystem(rings, system, adjacency, molecule, atomById, panelRings)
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
