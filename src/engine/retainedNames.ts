import type { AtomId, Element } from '../types/molecule'
import { buildMolecule, zigzag, ring, ringBonds, chainBonds, above, below, type BuiltMolecule } from '../model/moleculeBuilder'
import { perceive, type PerceivedMolecule } from './perception'

/**
 * Retained / common names (handbook §8). The main name stays systematic;
 * the retained name is a separate field shown as a对照.
 *
 * Lookup is by a canonical signature: a Weisfeiler–Lehman-style iterative
 * ranking (element + degree + implicit H, refined by neighbour ranks and
 * bond orders), with ranks assigned in sorted label order so the result is
 * independent of atom ordering. Stereo-sensitive entries (crotonic acid)
 * additionally record the expected systematic English name; the caller
 * clears the retained name when the computed systematic name differs.
 */

export interface RetainedEntry {
  zh: string
  en: string
  /** Expected systematic English name, for stereo-sensitive entries. */
  systematicEn?: string
  /** Expected systematic Chinese name, for stereo-sensitive entries. */
  systematicZh?: string
  build: () => BuiltMolecule
}

interface ResolvedEntry {
  zh: string
  en: string
  systematicEn?: string
  systematicZh?: string
  signature: string
}

/** Canonical WL-style signature of a perceived molecule. */
/** Short deterministic hash (djb2) for a WL label, to keep the signature compact. */
const hashLabel = (s: string): string => {
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

export const canonicalSignature = (perceived: PerceivedMolecule): string => {
  const { adjacency, implicitH, molecule, rings } = perceived
  const atoms = molecule.atoms
  const n = atoms.length
  // Aromatic ring bonds are Kekulé-form independent: the two Kekulé forms
  // of a benzene ring (double bonds at 0,2,4 vs 1,3,5) are the same molecule,
  // so every bond inside an aromatic ring is normalised to 'ar' here.
  const aromaticBond = new Set<string>()
  for (const ring of rings) {
    if (!ring.aromatic) continue
    for (let i = 0; i < ring.atoms.length; i += 1) {
      const a = ring.atoms[i]
      const b = ring.atoms[(i + 1) % ring.atoms.length]
      aromaticBond.add([a, b].sort().join('|'))
    }
  }
  const bondKey = (a: AtomId, b: AtomId, order: 1 | 2 | 3): string =>
    aromaticBond.has([a, b].sort().join('|')) ? 'ar' : String(order)
  // Initial labels: element + degree + implicit H + charge.
  let labels = new Map<AtomId, string>()
  for (const atom of atoms) {
    const degree = (adjacency.get(atom.id) ?? []).length
    const h = implicitH.get(atom.id) ?? 0
    labels.set(atom.id, `${atom.element}|${degree}|${h}|${atom.charge ?? 0}`)
  }
  // Weisfeiler–Lehman refinement: each atom's new label is its old label
  // plus the sorted multiset of (bond order, neighbour label). The label is
  // hashed at every step so it stays compact. The final signature is the
  // sorted multiset of the hashed labels — the actual label CONTENT, not
  // just the rank ordering (sorted ranks 0..n-1 are identical for every
  // molecule whose atoms all end up distinct, e.g. styrene vs m-xylene).
  for (let iter = 0; iter < n; iter += 1) {
    const next = new Map<AtomId, string>()
    for (const atom of atoms) {
      const neighbours = (adjacency.get(atom.id) ?? [])
        .map((nb) => `${bondKey(atom.id, nb.atomId, nb.bond.order)}:${labels.get(nb.atomId)}`)
        .sort()
        .join(',')
      next.set(atom.id, hashLabel(`${labels.get(atom.id)}[${neighbours}]`))
    }
    labels = next
  }
  const sorted = [...labels.values()].sort()
  // Prefix with the Hill formula INCLUDING implicit H, to separate formula
  // classes (styrene C8H8 vs m-xylene C8H10).
  const elementCounts = new Map<string, number>()
  for (const atom of atoms) elementCounts.set(atom.element, (elementCounts.get(atom.element) ?? 0) + 1)
  let totalH = 0
  for (const atom of atoms) totalH += implicitH.get(atom.id) ?? 0
  if (totalH > 0) elementCounts.set('H', (elementCounts.get('H') ?? 0) + totalH)
  const hillOrder = (e: string): number => (e === 'C' ? 0 : e === 'H' ? 1 : 2)
  const formula = [...elementCounts.entries()]
    .sort((a, b) => hillOrder(a[0]) - hillOrder(b[0]) || a[0].localeCompare(b[0]))
    .map(([e, c]) => `${e}${c}`)
    .join('')
  return `${formula}|${n}|${sorted.join(',')}`
}

/** Attach an atom radially outward from a ring atom (ring centred at cx, cy). */
const radial = (
  atoms: Array<[Element, number, number]>,
  index: number,
  element: Element,
  cx = 320,
  cy = 300,
  distance = 62,
): number => {
  const [, x, y] = atoms[index]
  const dx = x - cx
  const dy = y - cy
  const len = Math.hypot(dx, dy) || 1
  atoms.push([element, x + (dx / len) * distance, y + (dy / len) * distance])
  return atoms.length - 1
}

/** Benzene ring (Kekulé, double bonds at 0, 2, 4) with substituents attached
 *  radially at the given ring indices. Each substituent is a builder that
 *  receives the atoms list and the attachment ring index, and returns the
 *  index of the atom bonded to the ring. */
const benzene = (
  substituents: Array<{ at: number; build: (atoms: Array<[Element, number, number]>, ringIndex: number) => number }>,
): BuiltMolecule => {
  const atoms = ring(6)
  const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
  for (const sub of substituents) {
    const root = sub.build(atoms, sub.at)
    bonds.push([sub.at, root, 1])
  }
  return buildMolecule(atoms, bonds)
}

const methylAt = (atoms: Array<[Element, number, number]>, ringIndex: number): number =>
  radial(atoms, ringIndex, 'C')

const hydroxyAt = (atoms: Array<[Element, number, number]>, ringIndex: number): number =>
  radial(atoms, ringIndex, 'O')

const aminoAt = (atoms: Array<[Element, number, number]>, ringIndex: number): number =>
  radial(atoms, ringIndex, 'N')

/** -COOH attached to a ring atom. Returns the carbonyl carbon index; the
 *  two oxygens are appended after it (double-bonded, then single-bonded). */
const carboxyAt = (atoms: Array<[Element, number, number]>, ringIndex: number): number => {
  const c = radial(atoms, ringIndex, 'C')
  const [, cx, cy] = atoms[c]
  atoms.push(['O', cx + 42, cy - 34])
  atoms.push(['O', cx + 42, cy + 34])
  return c
}

/** Carboxy bonds must be added after the ring bond; this helper builds a
 *  benzene + COOH molecule directly. */
const benzoicAcidLike = (extra: Array<{ at: number; build: (atoms: Array<[Element, number, number]>, ringIndex: number) => number }>): BuiltMolecule => {
  const atoms = ring(6)
  const bonds: Array<[number, number, 1 | 2 | 3, 'wedge' | 'hash' | undefined]> = (
    ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
  ).map(([a, b, o]) => [a, b, o, undefined] as [number, number, 1 | 2 | 3, 'wedge' | 'hash' | undefined])
  const c = carboxyAt(atoms, 0)
  bonds.push([0, c, 1, undefined])
  // The two oxygens added by carboxyAt are the last two atoms.
  bonds.push([c, atoms.length - 2, 2, undefined])
  bonds.push([c, atoms.length - 1, 1, undefined])
  for (const sub of extra) {
    const root = sub.build(atoms, sub.at)
    bonds.push([sub.at, root, 1, undefined])
  }
  return buildMolecule(
    atoms,
    bonds.map(([a, b, o]) => [a, b, o] as [number, number, 1 | 2 | 3]),
  )
}

const RETAINED_TABLE: RetainedEntry[] = [
  {
    zh: '甲醛',
    en: 'formaldehyde',
    build: () => buildMolecule([['C', 200, 300], ['O', 270, 300]], [[0, 1, 2]]),
  },
  {
    zh: '乙醛',
    en: 'acetaldehyde',
    build: () => {
      const atoms = zigzag(2)
      const o = above(atoms, 1, 'O')
      return buildMolecule(atoms, [...chainBonds(2), [1, o, 2]])
    },
  },
  {
    zh: '丙酮',
    en: 'acetone',
    build: () => {
      const atoms = zigzag(3)
      const o = above(atoms, 1, 'O')
      return buildMolecule(atoms, [...chainBonds(3), [1, o, 2]])
    },
  },
  {
    zh: '甲酸',
    en: 'formic acid',
    build: () => {
      const atoms: Array<[Element, number, number]> = [['C', 200, 300], ['O', 270, 258], ['O', 270, 342]]
      return buildMolecule(atoms, [[0, 1, 2], [0, 2, 1]])
    },
  },
  {
    zh: '乙酸',
    en: 'acetic acid',
    build: () => {
      const atoms = zigzag(2)
      const oDouble = above(atoms, 1, 'O')
      const oSingle = below(atoms, 1, 'O')
      return buildMolecule(atoms, [...chainBonds(2), [1, oDouble, 2], [1, oSingle, 1]])
    },
  },
  {
    zh: '草酸',
    en: 'oxalic acid',
    build: () => {
      const atoms = zigzag(2)
      const o1 = above(atoms, 0, 'O')
      const o2 = below(atoms, 0, 'O')
      const o3 = above(atoms, 1, 'O')
      const o4 = below(atoms, 1, 'O')
      return buildMolecule(atoms, [...chainBonds(2), [0, o1, 2], [0, o2, 1], [1, o3, 2], [1, o4, 1]])
    },
  },
  {
    zh: '苯甲酸',
    en: 'benzoic acid',
    build: () => benzoicAcidLike([]),
  },
  {
    zh: '水杨酸',
    en: 'salicylic acid',
    build: () => benzoicAcidLike([{ at: 1, build: hydroxyAt }]),
  },
  {
    zh: '甘油',
    en: 'glycerol',
    build: () => {
      const atoms = zigzag(3)
      const o1 = above(atoms, 0, 'O')
      const o2 = above(atoms, 1, 'O')
      const o3 = above(atoms, 2, 'O')
      return buildMolecule(atoms, [...chainBonds(3), [0, o1, 1], [1, o2, 1], [2, o3, 1]])
    },
  },
  {
    zh: '乙二醇',
    en: 'ethylene glycol',
    build: () => {
      const atoms = zigzag(2)
      const o1 = above(atoms, 0, 'O')
      const o2 = above(atoms, 1, 'O')
      return buildMolecule(atoms, [...chainBonds(2), [0, o1, 1], [1, o2, 1]])
    },
  },
  {
    zh: '苯酚',
    en: 'phenol',
    build: () => benzene([{ at: 0, build: hydroxyAt }]),
  },
  {
    zh: '苯胺',
    en: 'aniline',
    build: () => benzene([{ at: 0, build: aminoAt }]),
  },
  {
    zh: '甲苯',
    en: 'toluene',
    build: () => benzene([{ at: 0, build: methylAt }]),
  },
  {
    zh: '邻二甲苯',
    en: 'o-xylene',
    build: () => benzene([{ at: 0, build: methylAt }, { at: 1, build: methylAt }]),
  },
  {
    zh: '间二甲苯',
    en: 'm-xylene',
    build: () => benzene([{ at: 0, build: methylAt }, { at: 2, build: methylAt }]),
  },
  {
    zh: '对二甲苯',
    en: 'p-xylene',
    build: () => benzene([{ at: 0, build: methylAt }, { at: 3, build: methylAt }]),
  },
  {
    zh: '苯乙烯',
    en: 'styrene',
    build: () => {
      const atoms = ring(6)
      const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
      const v1 = radial(atoms, 0, 'C')
      bonds.push([0, v1, 1])
      const [, x, y] = atoms[v1]
      atoms.push(['C', x + 58, y - 18])
      const v2 = atoms.length - 1
      bonds.push([v1, v2, 2])
      return buildMolecule(atoms, bonds)
    },
  },
  {
    zh: '萘',
    en: 'naphthalene',
    build: () => {
      // Two fused 6-rings sharing the right edge (atoms 1-2 of the first
      // ring). Kekulé form with the shared bond double: first ring double
      // bonds at 1-2, 3-4, 5-0; second ring at 1-2, e1-e2, e3-e4.
      const atoms = ring(6)
      const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [1, 3, 5]) as Array<[number, number, 1 | 2 | 3]>
      // Second ring centre is 82.3 to the right of the shared edge (402.3, 300).
      const e1 = atoms.length
      atoms.push(['C', 484.6, 205])
      const e2 = atoms.length
      atoms.push(['C', 566.9, 252.5])
      const e3 = atoms.length
      atoms.push(['C', 566.9, 347.5])
      const e4 = atoms.length
      atoms.push(['C', 484.6, 395])
      bonds.push([2, e1, 1], [e1, e2, 2], [e2, e3, 1], [e3, e4, 2], [e4, 1, 1])
      return buildMolecule(atoms, bonds)
    },
  },
  {
    zh: '尿素',
    en: 'urea',
    build: () => {
      const atoms: Array<[Element, number, number]> = [
        ['C', 200, 300],
        ['O', 200, 228],
        ['N', 140, 330],
        ['N', 260, 330],
      ]
      return buildMolecule(atoms, [[0, 1, 2], [0, 2, 1], [0, 3, 1]])
    },
  },
  {
    zh: '乙醚',
    en: 'diethyl ether',
    build: () => {
      const atoms: Array<[Element, number, number]> = [
        ['C', 80, 300],
        ['C', 150, 300],
        ['O', 220, 300],
        ['C', 290, 300],
        ['C', 360, 300],
      ]
      return buildMolecule(atoms, [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 4, 1]])
    },
  },
  {
    zh: '氯仿',
    en: 'chloroform',
    build: () => {
      const atoms: Array<[Element, number, number]> = [
        ['C', 200, 300],
        ['Cl', 140, 250],
        ['Cl', 260, 250],
        ['Cl', 200, 360],
      ]
      return buildMolecule(atoms, [[0, 1, 1], [0, 2, 1], [0, 3, 1]])
    },
  },
  {
    zh: '四氯化碳',
    en: 'carbon tetrachloride',
    build: () => {
      const atoms: Array<[Element, number, number]> = [
        ['C', 200, 300],
        ['Cl', 140, 250],
        ['Cl', 260, 250],
        ['Cl', 140, 350],
        ['Cl', 260, 350],
      ]
      return buildMolecule(atoms, [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]])
    },
  },
  {
    zh: '阿司匹林',
    en: 'aspirin',
    build: () => {
      // 2-acetoxybenzoic acid: benzene + COOH at 0, -O-CO-CH3 at 1.
      const built = benzoicAcidLike([])
      const { molecule, ids } = built
      const atoms: Array<[Element, number, number]> = molecule.atoms.map((a) => [a.element, a.x, a.y])
      const bonds: Array<[number, number, 1 | 2 | 3]> = molecule.bonds.map((b) => [
        ids.indexOf(b.a),
        ids.indexOf(b.b),
        b.order,
      ])
      // Attach -O- at ring atom 1, then C(=O)-CH3.
      const oIdx = radial(atoms, 1, 'O')
      bonds.push([1, oIdx, 1])
      const [, ox, oy] = atoms[oIdx]
      atoms.push(['C', ox + 52, oy - 20])
      const cIdx = atoms.length - 1
      bonds.push([oIdx, cIdx, 1])
      atoms.push(['O', ox + 88, oy - 52])
      const oDouble = atoms.length - 1
      bonds.push([cIdx, oDouble, 2])
      atoms.push(['C', ox + 88, oy + 12])
      const ch3 = atoms.length - 1
      bonds.push([cIdx, ch3, 1])
      return buildMolecule(atoms, bonds)
    },
  },
  {
    zh: '乳酸',
    en: 'lactic acid',
    build: () => {
      const atoms = zigzag(3)
      const oH = above(atoms, 1, 'O')
      const oDouble = above(atoms, 2, 'O')
      const oSingle = below(atoms, 2, 'O')
      return buildMolecule(atoms, [...chainBonds(3), [1, oH, 1], [2, oDouble, 2], [2, oSingle, 1]])
    },
  },
  {
    zh: '柠檬酸',
    en: 'citric acid',
    build: () => {
      // HOOC-CH2-C(OH)(COOH)-CH2-COOH
      const atoms = zigzag(3)
      const oH = above(atoms, 1, 'O')
      const cA = below(atoms, 0, 'C')
      const cB = below(atoms, 1, 'C')
      const cC = below(atoms, 2, 'C')
      const oA1 = above(atoms, cA, 'O')
      const oA2 = below(atoms, cA, 'O')
      const oB1 = above(atoms, cB, 'O')
      const oB2 = below(atoms, cB, 'O')
      const oC1 = above(atoms, cC, 'O')
      const oC2 = below(atoms, cC, 'O')
      return buildMolecule(atoms, [
        ...chainBonds(3),
        [1, oH, 1],
        [0, cA, 1],
        [1, cB, 1],
        [2, cC, 1],
        [cA, oA1, 2],
        [cA, oA2, 1],
        [cB, oB1, 2],
        [cB, oB2, 1],
        [cC, oC1, 2],
        [cC, oC2, 1],
      ])
    },
  },
  {
    zh: '巴豆酸',
    en: 'crotonic acid',
    systematicEn: '(2E)-but-2-enoic acid',
    systematicZh: '(2E)-丁-2-烯酸',
    build: () => {
      // CH3-CH=CH-COOH, zigzag gives the (E) geometry.
      const atoms = zigzag(4)
      const oDouble = above(atoms, 3, 'O')
      const oSingle = below(atoms, 3, 'O')
      return buildMolecule(atoms, [...chainBonds(4, { 1: 2 }), [3, oDouble, 2], [3, oSingle, 1]])
    },
  },
  {
    zh: '丙氨酸',
    en: 'alanine',
    build: () => {
      const atoms = zigzag(3)
      const n = above(atoms, 1, 'N')
      const oDouble = above(atoms, 2, 'O')
      const oSingle = below(atoms, 2, 'O')
      return buildMolecule(atoms, [...chainBonds(3), [1, n, 1], [2, oDouble, 2], [2, oSingle, 1]])
    },
  },
  {
    zh: '丙烯酸',
    en: 'acrylic acid',
    build: () => {
      const atoms = zigzag(3)
      const oDouble = above(atoms, 2, 'O')
      const oSingle = below(atoms, 2, 'O')
      return buildMolecule(atoms, [...chainBonds(3, { 0: 2 }), [2, oDouble, 2], [2, oSingle, 1]])
    },
  },
  {
    zh: '丙烯腈',
    en: 'acrylonitrile',
    build: () => {
      const atoms = zigzag(3)
      atoms.push(['N', atoms[2][1] + 70, atoms[2][2]])
      const nIdx = atoms.length - 1
      return buildMolecule(atoms, [...chainBonds(3, { 0: 2 }), [2, nIdx, 3]])
    },
  },
]

/** Resolved table: signature -> entry (computed once at module load). */
const RESOLVED: Map<string, ResolvedEntry> = new Map()
for (const entry of RETAINED_TABLE) {
  try {
    const built = entry.build()
    const perceived = perceive(built.molecule)
    const signature = canonicalSignature(perceived)
    if (!RESOLVED.has(signature)) {
      RESOLVED.set(signature, { zh: entry.zh, en: entry.en, systematicEn: entry.systematicEn, systematicZh: entry.systematicZh, signature })
    }
  } catch {
    // A broken table entry must not break naming; it is simply unavailable.
  }
}

export const lookupRetainedName = (
  perceived: PerceivedMolecule,
): { zh: string; en: string; systematicEn?: string; systematicZh?: string } | null => {
  const signature = canonicalSignature(perceived)
  const hit = RESOLVED.get(signature)
  if (!hit) return null
  return { zh: hit.zh, en: hit.en, systematicEn: hit.systematicEn, systematicZh: hit.systematicZh }
}

/** Urea special case: a carbonyl carbon with two nitrogens and no carbon. */
export const isUrea = (perceived: PerceivedMolecule): boolean => {
  const { adjacency, atomById } = perceived
  for (const atom of perceived.molecule.atoms) {
    if (atom.element !== 'C') continue
    const neighbours = adjacency.get(atom.id) ?? []
    const nCount = neighbours.filter((n) => atomById.get(n.atomId)?.element === 'N').length
    const cCount = neighbours.filter((n) => atomById.get(n.atomId)?.element === 'C').length
    const oDouble = neighbours.some((n) => atomById.get(n.atomId)?.element === 'O' && n.bond.order === 2)
    if (nCount === 2 && cCount === 0 && oDouble) return true
  }
  return false
}

export const RETAINED_COUNT = RETAINED_TABLE.length
