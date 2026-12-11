import type { AtomId, Element, MoleculeType } from '../types/molecule'
import type { Language } from '../i18n'
import { getBondBetween } from '../utils/graphUtils'
import {
  elideE,
  getChainRoot,
  getMultiplier,
  compareNumberArray,
  formatSubstituents,
  createRadicalNamer,
  type SubstituentToken,
} from './namingUtils'
import type { PerceivedMolecule, Ring, DetectedGroup } from './perception'
import { SUFFIX_CAPABLE_KINDS } from './perception'
import type { GroupKind } from '../model/functionalGroups'
import type { SubstituentClassifier } from './substituents'
import { analyzeStereo, buildCisTransAlias } from './stereo'
import { collectRingSubstituents, nameHeterocycle, type RingAttachment } from './heterocycle'

/**
 * Ring naming: single rings (cycloalkane, cycloalkene, benzene), fused
 * systems (naphthalene, decalin, anthracene, phenanthrene), spiro and
 * bridged (von Baeyer) systems, plus rings as substituents (phenyl,
 * naphthyl, cyclohexyl…).
 */

export interface RingNamingResult {
  name: string
  type: MoleculeType
  parentKind: 'ring' | 'benzene' | 'fused' | 'spiro' | 'bridged' | 'heterocycle'
  principalGroup?: string
  stereochemistry?: string
  retainedName?: string
  ruleTrace: string[]
  analysis: string[]
  parentAtoms: AtomId[]
  cisTransAlias?: string
  meso?: boolean
}

export interface RingSubstituentResult {
  name: string
  sortKey: string
}

const edgeKey = (a: AtomId, b: AtomId): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

/* ------------------------------------------------------------------ */
/* Ring as a substituent                                               */
/* ------------------------------------------------------------------ */

export const nameRingSubstituent = (
  ring: Ring,
  attachment: RingAttachment,
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
): RingSubstituentResult | null => {
  const { atom: attachmentAtom } = attachment
  const { atomById } = perceived
  const elements = ring.atoms.map((id) => atomById.get(id)?.element ?? 'C')
  const allCarbon = elements.every((e) => e === 'C')

  // Benzene ring -> phenyl.
  if (ring.aromatic && ring.size === 6 && allCarbon) {
    const ordered = numberRingWithAttachmentFirst(ring, attachment, perceived, language, classify)
  if (!ordered) return null
    const tokens = collectRingSubstituents(ordered, perceived, classify, new Set(), language, attachment)
    if (!tokens) return null
    if (tokens.length === 0) return { name: language === 'en' ? 'phenyl' : '苯基', sortKey: 'phenyl' }
    const formatted = formatSubstituents(tokens, language)
    const name =
      language === 'en' ? `${formatted.text}-phenyl` : `${formatted.text}-苯基`
    return { name, sortKey: 'phenyl' }
  }

  // Naphthalene (fused) -> 1-/2-naphthyl.
  const system = perceived.ringSystems.find((s) => s.ringIndices.includes(perceived.rings.indexOf(ring)))
  if (system && system.kind === 'fused') {
    const locant = fusedLocantOfAtom(attachmentAtom, perceived)
    if (locant) {
      const base = language === 'en' ? 'naphthyl' : '萘基'
      const name = language === 'en' ? `${locant}-${base}` : `${locant}-${base}`
      return { name, sortKey: 'naphthyl' }
    }
  }

  // Heterocycle as a substituent: 2-furyl, 2-pyridyl, ...
  if (!allCarbon) {
    const hetero = nameHeterocycle(ring, perceived, language, classify, new Set(), attachment)
    if (hetero) {
      const locant = hetero.parentAtoms.indexOf(attachmentAtom) + 1
      const baseEn = hetero.enName.replace(/^(furan|thiophene|pyrrole|pyridine|pyrimidine|imidazole|thiazole|pyran|piperidine|morpholine)$/, (m) => {
        const map: Record<string, string> = {
          furan: 'furyl',
          thiophene: 'thienyl',
          pyrrole: 'pyrrolyl',
          pyridine: 'pyridyl',
          pyrimidine: 'pyrimidinyl',
          imidazole: 'imidazolyl',
          thiazole: 'thiazolyl',
          pyran: 'pyranyl',
          piperidine: 'piperidinyl',
          morpholine: 'morpholinyl',
        }
        return map[m] ?? `${m}yl`
      })
      const baseZh = `${hetero.zhName}基`
      const name = language === 'en' ? `${locant}-${baseEn}` : `${locant}-${baseZh}`
      return { name, sortKey: baseEn }
    }
    return null
  }

  // Cycloalkane / cycloalkene as a substituent: cyclohexyl, cyclohex-2-en-1-yl.
  const ordered = numberRingWithAttachmentFirst(ring, attachment, perceived, language, classify)
  if (!ordered) return null
  const tokens = collectRingSubstituents(ordered, perceived, classify, new Set(), language, attachment)
  if (!tokens) return null
  const formatted = formatSubstituents(tokens, language)
  const doubleBonds = ringDoubleBondLocants(ordered, perceived)
  const root = getChainRoot(ring.size, language)
  let base: string
  if (language === 'en') {
    if (doubleBonds.length === 0) {
      base = `cyclo${root}yl`
    } else if (doubleBonds.length === 1) {
      base = `cyclo${root}-${doubleBonds[0]}-en-1-yl`
    } else {
      base = `cyclo${root}a-${doubleBonds.join(',')}-${getMultiplier(doubleBonds.length, 'en')}en-1-yl`
    }
  } else {
    if (doubleBonds.length === 0) {
      base = `环${root}基`
    } else if (doubleBonds.length === 1) {
      base = `环${root}-${doubleBonds[0]}-烯-1-基`
    } else {
      base = `环${root}-${doubleBonds.join(',')}-${getMultiplier(doubleBonds.length, 'zh')}烯-1-基`
    }
  }
  const name = formatted.text.length > 0 ? `${formatted.text}-${base}` : base
  return { name, sortKey: base }
}

/** Number a ring with the attachment atom first; direction by P-14. */
const numberRingWithAttachmentFirst = (
  ring: Ring,
  attachment: RingAttachment,
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
): AtomId[] | null => {
  const n = ring.atoms.length
  const start = ring.atoms.indexOf(attachment.atom)
  if (start < 0) return null
  const candidates: AtomId[][] = []
  for (const dir of [1, -1]) {
    candidates.push(ring.atoms.map((_, i) => ring.atoms[(start + dir * i + n * 2) % n]))
  }
  let best: AtomId[] = []
  let bestKey: { locants: number[]; signature: string } | null = null
  for (const ordered of candidates) {
    const doubleLocants = ringDoubleBondLocants(ordered, perceived)
    const tokens = collectRingSubstituents(ordered, perceived, classify, new Set(), language, attachment)
    if (!tokens) continue
    const formatted = formatSubstituents(tokens, language)
    const key = { locants: [...doubleLocants, ...formatted.locants], signature: formatted.signature }
    if (
      !best ||
      compareNumberArray(key.locants, bestKey?.locants ?? []) < 0 ||
      (compareNumberArray(key.locants, bestKey?.locants ?? []) === 0 &&
        key.signature.localeCompare(bestKey?.signature ?? '', 'en') < 0)
    ) {
      best = ordered
      bestKey = key
    }
  }
  return best.length === 0 ? null : best
}

/** Double-bond locants for a numbered ring (lower atom of each double bond). */
const ringDoubleBondLocants = (ordered: AtomId[], perceived: PerceivedMolecule): number[] => {
  const locants: number[] = []
  const n = ordered.length
  for (let i = 0; i < n; i += 1) {
    const a = ordered[i]
    const b = ordered[(i + 1) % n]
    const bond = getBondBetween(perceived.adjacency, a, b)
    if (bond && bond.order === 2) {
      locants.push(i + 1)
    }
  }
  return locants.sort((x, y) => x - y)
}

/* ------------------------------------------------------------------ */
/* Fused systems                                                       */
/* ------------------------------------------------------------------ */

interface FusedTemplate {
  zh: string
  en: string
  /** Peripheral labels in cyclic order; numbers are positions, 'Xa' are bridgeheads. */
  peripheral: Array<number | string>
  aromatic: boolean
  /** Ring sizes in the system. */
  ringSizes: number[]
  /** Linear acene (naphthalene, tetracene): a row-based numbering where every
   *  peripheral atom is an alpha position. */
  linear?: boolean
}

const FUSED_TEMPLATES: FusedTemplate[] = [
  {
    zh: '萘',
    en: 'naphthalene',
    linear: true,
    peripheral: [1, 2, 3, 4, '4a', 5, 6, 7, 8, '8a'],
    aromatic: true,
    ringSizes: [6, 6],
  },
  {
    zh: '十氢化萘',
    en: 'decahydronaphthalene',
    peripheral: [1, 2, 3, 4, '4a', 5, 6, 7, 8, '8a'],
    aromatic: false,
    ringSizes: [6, 6],
  },
  {
    zh: '蒽',
    en: 'anthracene',
    peripheral: [1, 2, 3, 4, '4a', 9, '10a', 5, 6, 7, 8, '8a', 10, '9a'],
    aromatic: true,
    ringSizes: [6, 6, 6],
  },
  {
    zh: '菲',
    en: 'phenanthrene',
    peripheral: [1, 2, 3, 4, '4a', 5, 6, 7, 8, '8a', 9, '4b', 10, '10a'],
    aromatic: true,
    ringSizes: [6, 6, 6],
  },
  {
    zh: '并四苯',
    en: 'tetracene',
    peripheral: [1, 2, 3, 4, '4a', 5, 6, '6a', 7, 8, '8a', 9, 10, '10a', 11, 12, '12a', '5a'],
    aromatic: true,
    ringSizes: [6, 6, 6, 6],
    linear: true,
  },
  {
    zh: '并五苯',
    en: 'pentacene',
    peripheral: [1, 2, 3, 4, '4a', 5, 6, '6a', 7, 8, '8a', 9, 10, '10a', 11, 12, '12a', 13, 14, '14a', 15, 16, '16a', '5a'],
    aromatic: true,
    ringSizes: [6, 6, 6, 6, 6],
    linear: true,
  },
]

/** Peripheral cycle of a fused system: edges in exactly one ring, walked into a cycle. */
const peripheralCycle = (rings: Ring[]): AtomId[] | null => {
  const source: Array<[AtomId, AtomId]> = []
  for (const ring of rings) {
    const total = ring.atoms.length
    for (let i = 0; i < total; i += 1) source.push([ring.atoms[i], ring.atoms[(i + 1) % total]])
  }
  const edges: Array<[AtomId, AtomId]> = []
  for (const [a, b] of source) {
    let seen = 0
    for (const [c, d] of source) if ((a === c && b === d) || (a === d && b === c)) seen += 1
    if (seen === 1) edges.push([a, b])
  }
  if (edges.length === 0) return null
  const adj = new Map<AtomId, AtomId[]>()
  for (const [a, b] of edges) {
    const la = adj.get(a)
    if (la === undefined) adj.set(a, [b])
    else la.push(b)
    const lb = adj.get(b)
    if (lb === undefined) adj.set(b, [a])
    else lb.push(a)
  }
  const start = edges[0][0]
  const cycle: AtomId[] = [start]
  let prev: AtomId | null = null
  let current = start
  for (let step = 0; step <= edges.length; step += 1) {
    const nbrs = adj.get(current)
    if (nbrs === undefined) return null
    let next: AtomId | null = null
    for (const candidate of nbrs) {
      if (candidate === prev) continue
      if (candidate === current) continue
      if (next === null) next = candidate
    }
    if (next === null) return null
    if (next === start) break
    cycle.push(next)
    prev = current
    current = next
  }
  return cycle.length === edges.length ? cycle : null
}

/** Bridgehead atoms of a fused system (atoms in two or more rings). */
const bridgeheadsOf = (rings: Ring[]): Set<AtomId> => {
  const count = new Map<AtomId, number>()
  for (const ring of rings) {
    for (const a of ring.atoms) count.set(a, (count.get(a) ?? 0) + 1)
  }
  return new Set([...count.entries()].filter(([, c]) => c >= 2).map(([a]) => a))
}

/** All valid numberings of a fused system (label -> atom), scored by P-14.
 *  `suffixAtoms` are ring atoms bearing a principal-group suffix (e.g. -OH
 *  in 2-naphthol); their locants lead the comparison. */
const fusedNumberings = (
  rings: Ring[],
  template: FusedTemplate,
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
  suffixAtoms: Set<AtomId> = new Set(),
): Array<{ labels: Map<AtomId, string>; ordered: AtomId[]; suffixLocants: number[] }> => {
  const cycle = peripheralCycle(rings)
  if (!cycle || cycle.length !== template.peripheral.length) return []
  const bridgeheads = bridgeheadsOf(rings)
  const n = cycle.length
  const oneIndex = template.peripheral.indexOf(1)
  if (oneIndex < 0) return []

  const results: Array<{ labels: Map<AtomId, string>; ordered: AtomId[] }> = []
  // Position 1 is an alpha position (P-14.3): adjacent to a bridgehead. Linear
  // acenes number by rows, so every peripheral atom is one there (tetracene has
  // no 2-, 3-, 12- or 13-position).
  const alphaIndices = cycle
    .map((atom, i) => i)
    .filter((i) => template.linear === true || bridgeheads.has(cycle[(i - 1 + n) % n]) || bridgeheads.has(cycle[(i + 1) % n]))

  for (const start of alphaIndices) {
    for (const dir of [1, -1]) {
      const labels = new Map<AtomId, string>()
      let valid = true
      for (let k = 0; k < n; k += 1) {
        const atom = cycle[(start + dir * k + n * 2) % n]
        const label = template.peripheral[(oneIndex + k) % n]
        if (typeof label === 'string') {
          if (!bridgeheads.has(atom)) {
            valid = false
            break
          }
        } else if (bridgeheads.has(atom)) {
          valid = false
          break
        }
        labels.set(atom, String(label))
      }
      if (!valid) continue
      // Ordered atoms by numeric position (for stereo / parent atoms).
      const ordered = [...labels.entries()]
        .filter(([, label]) => /^\d+$/.test(label))
        .sort((a, b) => Number(a[1]) - Number(b[1]))
        .map(([atom]) => atom)
      results.push({ labels, ordered })
    }
  }

  // Score by P-14.2.2 criterion (a): the HRA locants, measured on the skeleton
  // that includes the suffix atoms (anthracene-9,10-dione is 9,10, not 1,4),
  // then by the full substituent locant set, then the alphabetical signature.
  // Maximum-double-bond (criterion (b)) never discriminates here: every
  // candidate numbering names the same set of conjugated rings.
  const scored = results
    .map((r) => {
      const locantOf = (atomId: AtomId): number => {
        const label = r.labels.get(atomId)
        return label && /^\d+$/.test(label) ? Number(label) : 999
      }
      const suffixLocants = [...suffixAtoms].map(locantOf).sort((a, b) => a - b)
      const tokens = collectRingSubstituents(
        r.ordered,
        perceived,
        classify,
        principalGroupAtoms,
        language,
      )
      if (!tokens) return null
      const formatted = formatSubstituents(tokens, language)
      const skeletonLocants = [...suffixLocants, ...formatted.locants].sort((a, b) => a - b)
      return {
        ...r,
        locants: skeletonLocants,
        signature: formatted.signature,
        locantOf,
        suffixLocants,
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  scored.sort((a, b) => {
    const byLocants = compareNumberArray(a.locants, b.locants)
    if (byLocants !== 0) return byLocants
    return a.signature.localeCompare(b.signature, 'en')
  })
  return scored.map(({ labels, ordered, suffixLocants }) => ({ labels, ordered, suffixLocants }))
}

/** Locant of an atom inside a fused system (best numbering), e.g. '1' or '2'. */
const fusedLocantOfAtom = (atomId: AtomId, perceived: PerceivedMolecule): string | null => {
  const system = perceived.ringSystems.find(
    (s) => s.kind === 'fused' && s.ringIndices.some((i) => perceived.rings[i].atoms.includes(atomId)),
  )
  if (!system) return null
  const rings = system.ringIndices.map((i) => perceived.rings[i])
  const aromatic = rings.every((r) => r.aromatic)
  const template = FUSED_TEMPLATES.find(
    (t) => t.aromatic === aromatic && t.ringSizes.length === rings.length && t.ringSizes.every((s, i) => s === rings[i].size),
  )
  if (!template) return null
  const cycle = peripheralCycle(rings)
  if (!cycle) return null
  const bridgeheads = bridgeheadsOf(rings)
  const n = cycle.length
  const oneIndex = template.peripheral.indexOf(1)
  // Prefer the numbering giving this atom the lowest locant.
  let best: string | null = null
  for (let start = 0; start < n; start += 1) {
    for (const dir of [1, -1]) {
      let valid = true
      const labels = new Map<AtomId, string>()
      for (let k = 0; k < n; k += 1) {
        const atom = cycle[(start + dir * k + n * 2) % n]
        const label = template.peripheral[(oneIndex + k) % n]
        if (typeof label === 'string') {
          if (!bridgeheads.has(atom)) {
            valid = false
            break
          }
        } else if (bridgeheads.has(atom)) {
          valid = false
          break
        }
        labels.set(atom, String(label))
      }
      if (!valid) continue
      const label = labels.get(atomId)
      if (label && /^\d+$/.test(label)) {
        if (!best || Number(label) < Number(best)) best = label
      }
    }
  }
  return best
}

/* ------------------------------------------------------------------ */
/* Spiro and bridged systems                                           */
/* ------------------------------------------------------------------ */

const nameSpiroParent = (
  rings: Ring[],
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
): RingNamingResult | null => {
  if (rings.length !== 2) return null
  const shared = rings[0].atoms.filter((a) => rings[1].atoms.includes(a))
  if (shared.length !== 1) return null
  const spiroAtom = shared[0]
  const sorted = [...rings].sort((a, b) => a.size - b.size)
  const [small, large] = sorted
  const x = small.size - 1
  const y = large.size - 1
  const total = x + y + 1

  // Numbering: small ring first, then the spiro atom, then the large ring.
  const orderRing = (ring: Ring, startAtom: AtomId, dir: 1 | -1): AtomId[] => {
    const n = ring.atoms.length
    const start = ring.atoms.indexOf(startAtom)
    return ring.atoms.map((_, i) => ring.atoms[(start + dir * i + n * 2) % n])
  }
  const smallStart = small.atoms.find((a) => {
    const idx = small.atoms.indexOf(a)
    const prev = small.atoms[(idx - 1 + small.size) % small.size]
    const next = small.atoms[(idx + 1) % small.size]
    return prev === spiroAtom || next === spiroAtom
  })
  const largeStart = large.atoms.find((a) => {
    const idx = large.atoms.indexOf(a)
    const prev = large.atoms[(idx - 1 + large.size) % large.size]
    const next = large.atoms[(idx + 1) % large.size]
    return prev === spiroAtom || next === spiroAtom
  })
  if (!smallStart || !largeStart) return null

  let best: AtomId[] | null = null
  let bestKey: { locants: number[]; signature: string } | null = null
  for (const d1 of [1, -1] as const) {
    for (const d2 of [1, -1] as const) {
      const smallOrdered = orderRing(small, smallStart, d1)
      const largeOrdered = orderRing(large, largeStart, d2)
      // Small ring: start atom is position 1; the spiro atom is last in the small ring.
      const ordered = [...smallOrdered.slice(0, -1), spiroAtom, ...largeOrdered.slice(0, -1)]
      void ordered
      // Rebuild properly: small ring atoms (excluding spiro) in order, then spiro, then large ring atoms (excluding spiro).
      const smallPart = smallOrdered.filter((a) => a !== spiroAtom)
      const largePart = largeOrdered.filter((a) => a !== spiroAtom)
      const full = [...smallPart, spiroAtom, ...largePart]
      const tokens = collectRingSubstituents(full, perceived, classify, principalGroupAtoms, language)
      if (!tokens) continue
      const formatted = formatSubstituents(tokens, language)
      const key = { locants: formatted.locants, signature: formatted.signature }
      if (
        !best ||
        compareNumberArray(key.locants, bestKey?.locants ?? []) < 0 ||
        (compareNumberArray(key.locants, bestKey?.locants ?? []) === 0 &&
          key.signature.localeCompare(bestKey?.signature ?? '', 'en') < 0)
      ) {
        best = full
        bestKey = key
      }
    }
  }
  if (!best) return null

  const tokens = collectRingSubstituents(best, perceived, classify, principalGroupAtoms, language) ?? []
  const formatted = formatSubstituents(tokens, language)
  const locantOf = (atomId: AtomId): number => best?.indexOf(atomId) as number + 1
  const stereo = analyzeStereo(best, locantOf, perceived)
  const root = getChainRoot(total, language)
  const base =
    language === 'en' ? `spiro[${x}.${y}]${root}ane` : `螺[${x}.${y}]${root}烷`
  const subText = formatted.text
  const name = `${stereo.prefix}${joinSubParent(subText, base)}`

  return {
    name,
    type: 'spiro',
    parentKind: 'spiro',
    ruleTrace: [language === 'en' ? `Spiro system spiro[${x}.${y}]` : `螺环体系 螺[${x}.${y}]`],
    analysis: [
      language === 'en' ? `Parent: spiro[${x}.${y}]${root}ane` : `母体：螺[${x}.${y}]${root}烷`,
    ],
    parentAtoms: best,
    stereochemistry: stereo.prefix,
    cisTransAlias: stereo.cisTransAlias,
    meso: stereo.meso,
  }
}

const nameBridgedParent = (
  rings: Ring[],
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
): RingNamingResult | null => {
  // Bridgeheads: the two atoms where the three bridges meet. They are the
  // atoms of degree >= 3 inside the ring system (the SSSR rings of
  // norbornane share three atoms — the two bridgeheads plus the one-atom
  // bridge — so "in all rings" gives three atoms, not two).
  const systemAtoms = new Set(rings.flatMap((r) => r.atoms))
  const bridgeheads: AtomId[] = []
  for (const a of systemAtoms) {
    const degree = (perceived.adjacency.get(a) ?? []).filter((n) => systemAtoms.has(n.atomId)).length
    if (degree >= 3) bridgeheads.push(a)
  }
  if (bridgeheads.length !== 2) return null
  const [b1, b2] = bridgeheads
  if (getBondBetween(perceived.adjacency, b1, b2)) return null // fused, not bridged

  // Bridges: paths between the bridgeheads avoiding the other bridgehead.
  const bridges: AtomId[][] = []
  const adjacency = perceived.adjacency
  const dfs = (current: AtomId, target: AtomId, visited: Set<AtomId>, path: AtomId[]): void => {
    if (current === target) {
      bridges.push([...path])
      return
    }
    for (const n of adjacency.get(current) ?? []) {
      if (visited.has(n.atomId)) continue
      if (n.atomId === b1 || n.atomId === b2) {
        if (n.atomId === target) {
          dfs(n.atomId, target, new Set([...visited, n.atomId]), [...path, n.atomId])
        }
        continue
      }
      visited.add(n.atomId)
      dfs(n.atomId, target, visited, [...path, n.atomId])
      visited.delete(n.atomId)
    }
  }
  dfs(b1, b2, new Set([b1]), [b1])
  if (bridges.length !== 3) return null
  const bridgeAtoms = bridges.map((b) => b.slice(1, -1))
  const lengths = bridgeAtoms.map((b) => b.length).sort((a, b) => b - a)
  const [x, y, z] = lengths
  const total = x + y + z + 2

  // Numbering: bridgehead 1, then longest bridge, then next, then shortest, then bridgehead 2.
  // Enumerate bridge orders (bridges of equal length may swap) and bridgehead choice.
  const orders = permute(bridgeAtoms)
  let best: AtomId[] | null = null
  let bestKey: { locants: number[]; signature: string } | null = null
  for (const order of orders) {
    const sorted = [...order].sort((a, b) => b.length - a.length)
    for (const first of [b1, b2]) {
      const second = first === b1 ? b2 : b1
      const full = [first, ...sorted[0], ...sorted[1], ...sorted[2], second]
      // The bridges may need reversing to connect properly; our bridge atom
      // lists run from b1 to b2, so reverse them when starting from b2.
      const oriented =
        first === b1
          ? full
          : [first, ...[...sorted[0]].reverse(), ...[...sorted[1]].reverse(), ...[...sorted[2]].reverse(), second]
      const tokens = collectRingSubstituents(oriented, perceived, classify, principalGroupAtoms, language)
      if (!tokens) continue
      const formatted = formatSubstituents(tokens, language)
      const key = { locants: formatted.locants, signature: formatted.signature }
      if (
        !best ||
        compareNumberArray(key.locants, bestKey?.locants ?? []) < 0 ||
        (compareNumberArray(key.locants, bestKey?.locants ?? []) === 0 &&
          key.signature.localeCompare(bestKey?.signature ?? '', 'en') < 0)
      ) {
        best = oriented
        bestKey = key
      }
    }
  }
  if (!best) return null

  const tokens = collectRingSubstituents(best, perceived, classify, principalGroupAtoms, language) ?? []
  const formatted = formatSubstituents(tokens, language)
  const locantOf = (atomId: AtomId): number => best?.indexOf(atomId) as number + 1
  const stereo = analyzeStereo(best, locantOf, perceived)
  const root = getChainRoot(total, language)
  const base = language === 'en' ? `bicyclo[${x}.${y}.${z}]${root}ane` : `双环[${x}.${y}.${z}]${root}烷`
  const subText = formatted.text
  const name = `${stereo.prefix}${joinSubParent(subText, base)}`

  return {
    name,
    type: 'bridged',
    parentKind: 'bridged',
    ruleTrace: [language === 'en' ? `Bridged system bicyclo[${x}.${y}.${z}]` : `桥环体系 双环[${x}.${y}.${z}]`],
    analysis: [language === 'en' ? `Parent: bicyclo[${x}.${y}.${z}]${root}ane` : `母体：双环[${x}.${y}.${z}]${root}烷`],
    parentAtoms: best,
    stereochemistry: stereo.prefix,
    cisTransAlias: stereo.cisTransAlias,
    meso: stereo.meso,
  }
}

const permute = <T,>(items: T[][]): T[][][] => {
  if (items.length <= 1) return [items]
  const result: T[][][] = []
  for (let i = 0; i < items.length; i += 1) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)]
    for (const p of permute(rest)) {
      result.push([items[i], ...p])
    }
  }
  return result
}

/* ------------------------------------------------------------------ */
/* Single ring parent                                                  */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Single ring parent                                                  */
/* ------------------------------------------------------------------ */

/** The ring atom that bears a group (the anchor itself, or the ring atom
 *  bonded to an out-of-ring anchor such as a carbonyl / nitrile carbon). */
const ringAttachmentAtom = (group: DetectedGroup, ring: Ring, perceived: PerceivedMolecule): AtomId | null => {
  if (!group.anchorC) return null
  if (ring.atoms.includes(group.anchorC)) return group.anchorC
  const neighbours = perceived.adjacency.get(group.anchorC) ?? []
  const hit = neighbours.find((n) => ring.atoms.includes(n.atomId))
  return hit?.atomId ?? null
}

/** Suffix groups on a ring: the principal kind + how many of them. */
interface RingSuffix {
  kind: GroupKind
  count: number
  /** Ring atoms bearing the suffix groups. */
  atoms: AtomId[]
  /** Ester: first carbon of the alkoxy chain. Acyl halide: the halogen element. */
  alkoxyC?: AtomId
  halogenElement?: Element
}

const ringSuffixGroups = (ring: Ring, perceived: PerceivedMolecule): RingSuffix | null => {
  const onRing: Array<{ group: DetectedGroup; atom: AtomId }> = []
  for (const g of perceived.groups) {
    if (!SUFFIX_CAPABLE_KINDS.has(g.kind)) continue
    const atom = ringAttachmentAtom(g, ring, perceived)
    if (atom) onRing.push({ group: g, atom })
  }
  if (onRing.length === 0) return null
  const sorted = [...onRing].sort((a, b) => b.group.priority - a.group.priority)
  const principal = sorted[0].group
  // An attached ketone (carbonyl C outside the ring) is a chain parent, not a ring parent.
  if (principal.kind === 'ketone' && principal.carbonylC && !ring.atoms.includes(principal.carbonylC)) return null
  const sameKind = onRing.filter(({ group }) => group.kind === principal.kind)
  const suffix: RingSuffix = {
    kind: principal.kind,
    count: sameKind.length,
    atoms: sameKind.map(({ atom }) => atom),
  }
  if (principal.kind === 'ester') suffix.alkoxyC = principal.alkoxyC
  if (principal.kind === 'acyl-halide' && principal.halogen) {
    suffix.halogenElement = perceived.atomById.get(principal.halogen)?.element
  }
  return suffix
}

/** Atoms claimed by the suffix groups (so they are not named as substituents). */
const suffixGroupAtoms = (suffix: RingSuffix | null, ring: Ring, perceived: PerceivedMolecule): Set<AtomId> => {
  const claimed = new Set<AtomId>()
  if (!suffix) return claimed
  for (const g of perceived.groups) {
    if (g.kind !== suffix.kind) continue
    const atom = ringAttachmentAtom(g, ring, perceived)
    if (!atom) continue
    if (g.carbonylC) claimed.add(g.carbonylC)
    if (g.hetero) claimed.add(g.hetero)
    if (g.alkoxyO) claimed.add(g.alkoxyO)
    if (g.n) claimed.add(g.n)
    if (g.sulfur) claimed.add(g.sulfur)
    if (g.halogen) claimed.add(g.halogen)
  }
  return claimed
}

interface RingNumberingChoice {
  ordered: AtomId[]
  suffixLocants: number[]
  doubleBondLocants: number[]
  tokens: SubstituentToken[]
}

/** Best numbering of a single ring by P-14 (suffix locants, then double-bond
 *  locants, then substituent locants, then alphabetical). */
const chooseRingNumbering = (
  ring: Ring,
  suffix: RingSuffix | null,
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
): RingNumberingChoice | null => {
  const n = ring.atoms.length
  const firstAtoms = suffix
    ? suffix.atoms.map((a) => ring.atoms.indexOf(a)).filter((i) => i >= 0)
    : ring.atoms.map((_, i) => i)
  let best: RingNumberingChoice | null = null
  let bestKey: number[] | null = null
  let bestSignature = ''
  for (const start of firstAtoms) {
    for (const dir of [1, -1]) {
      const ordered = ring.atoms.map((_, i) => ring.atoms[(start + dir * i + n * 2) % n])
      const locantOf = (atomId: AtomId): number => ordered.indexOf(atomId) + 1
      const suffixLocants = (suffix?.atoms.map(locantOf) ?? []).sort((a, b) => a - b)
      const doubleBondLocants = ringDoubleBondLocants(ordered, perceived)
      const tokens = collectRingSubstituents(ordered, perceived, classify, principalGroupAtoms, language)
      if (!tokens) continue
      const formatted = formatSubstituents(tokens, language)
      const key = [...suffixLocants, ...doubleBondLocants, ...formatted.locants]
      if (
        !best ||
        compareNumberArray(key, bestKey ?? []) < 0 ||
        (compareNumberArray(key, bestKey ?? []) === 0 && formatted.signature.localeCompare(bestSignature, 'en') < 0)
      ) {
        best = { ordered, suffixLocants, doubleBondLocants, tokens }
        bestKey = key
        bestSignature = formatted.signature
      }
    }
  }
  return best
}

/** Cycloalkane / cycloalkene base name without a suffix. */
const cycloBase = (size: number, doubleBondLocants: number[], language: Language): string => {
  const root = getChainRoot(size, language)
  if (doubleBondLocants.length === 0) {
    return language === 'en' ? `cyclo${root}ane` : `环${root}烷`
  }
  if (doubleBondLocants.length === 1) {
    // A cycloalkene is numbered from the double bond, so a single double
    // bond is always at C1 and its locant is omitted: cyclohexene, 环己烯.
    if (doubleBondLocants[0] === 1) {
      return language === 'en' ? `cyclo${root}ene` : `环${root}烯`
    }
    return language === 'en' ? `cyclo${root}-${doubleBondLocants[0]}-ene` : `环${root}-${doubleBondLocants[0]}-烯`
  }
  const mult = getMultiplier(doubleBondLocants.length, language)
  return language === 'en'
    ? `cyclo${root}a-${doubleBondLocants.join(',')}-${mult}ene`
    : `环${root}-${doubleBondLocants.join(',')}-${mult}烯`
}

/** Suffix word for an attached group (acid, aldehyde, nitrile, sulfonic,
 *  amide, acyl halide), with the multiplier for count > 1. */
const attachedSuffixWord = (kind: GroupKind, count: number, language: Language, halogenElement?: Element): string => {
  const multEn = count === 1 ? '' : getMultiplier(count, 'en')
  const multZh = count === 1 ? '' : getMultiplier(count, 'zh')
  switch (kind) {
    case 'carboxylic-acid':
      return language === 'en' ? `${multEn}carboxylic acid` : `${multZh}甲酸`
    case 'aldehyde':
      return language === 'en' ? `${multEn}carbaldehyde` : `${multZh}甲醛`
    case 'nitrile':
      return language === 'en' ? `${multEn}carbonitrile` : `${multZh}甲腈`
    case 'sulfonic-acid':
      return language === 'en' ? `${multEn}sulfonic acid` : `${multZh}磺酸`
    case 'amide':
      return language === 'en' ? `${multEn}carboxamide` : `${multZh}甲酰胺`
    case 'acyl-halide': {
      const halideEn: Record<string, string> = { Cl: 'chloride', Br: 'bromide', F: 'fluoride', I: 'iodide' }
      const halideZh: Record<string, string> = { Cl: '氯', Br: '溴', F: '氟', I: '碘' }
      const h = halogenElement ?? 'Cl'
      if (language === 'en') {
        return count === 1 ? `carbonyl ${halideEn[h] ?? 'chloride'}` : `${multEn}carbonyl di${halideEn[h] ?? 'chloride'}`
      }
      return count === 1 ? `甲酰${halideZh[h] ?? '氯'}` : `${multZh}甲酰二${halideZh[h] ?? '氯'}`
    }
    default:
      return ''
  }
}

/** On-ring suffix (-one, -ol, -amine, -thiol) name. */
const onRingSuffixName = (
  kind: GroupKind,
  locants: number[],
  size: number,
  doubleBondLocants: number[],
  language: Language,
): string => {
  const suffixEn: Record<string, string> = { ketone: 'one', alcohol: 'ol', amine: 'amine', thiol: 'thiol' }
  const suffixZh: Record<string, string> = { ketone: '酮', alcohol: '醇', amine: '胺', thiol: '硫醇' }
  const mult = locants.length
  if (language === 'en') {
    const root = getChainRoot(size, 'en')
    if (mult === 1 && locants[0] === 1 && doubleBondLocants.length === 0) {
      return `cyclo${root}an${suffixEn[kind] ?? ''}`
    }
    const base = cycloBase(size, doubleBondLocants, 'en')
    const suffix = mult === 1 ? suffixEn[kind] ?? '' : `${getMultiplier(mult, 'en')}${suffixEn[kind] ?? ''}`
    const trimmed = elideE(base, suffix)
    return `${trimmed}-${locants.join(',')}-${suffix}`
  }
  const root = getChainRoot(size, 'zh')
  if (mult === 1 && locants[0] === 1 && doubleBondLocants.length === 0) {
    return `环${root}${suffixZh[kind] ?? ''}`
  }
  const suffix = mult === 1 ? suffixZh[kind] ?? '' : `${getMultiplier(mult, 'zh')}${suffixZh[kind] ?? ''}`
  if (doubleBondLocants.length === 0) {
    // Saturated ring: the 烷 is dropped and the suffix locant leads for a
    // single group (2-环己酮); multiple groups follow the ring (环己-1,2-二醇).
    if (mult === 1) return `${locants[0]}-环${root}${suffix}`
    return `环${root}-${locants.join(',')}-${suffix}`
  }
  const base = cycloBase(size, doubleBondLocants, 'zh')
  return `${base}-${locants.join(',')}-${suffix}`
}

/** N-substituent prefix for an amine / amide suffix on a ring, e.g. 'N,N-dimethyl'.
 * No trailing hyphen: it joins directly to the parent name. */
const ringSuffixNPrefix = (
  suffix: RingSuffix | null,
  perceived: PerceivedMolecule,
  language: Language,
): string => {
  if (!suffix || (suffix.kind !== 'amine' && suffix.kind !== 'amide')) return ''
  const group = perceived.groups.find((g) => g.kind === suffix.kind && g.n && g.nRoots && g.nRoots.length > 0)
  if (!group || !group.n || !group.nRoots) return ''
  const namer = createRadicalNamer(perceived.adjacency, language)
  const names: string[] = []
  for (const root of group.nRoots) {
    const result = namer(root, group.n)
    if (!result.ok) return ''
    names.push(result.name)
  }
  names.sort((a, b) => a.localeCompare(b, 'en'))
  if (names.length === 1) return `N-${names[0]}`
  const mult = getMultiplier(names.length, language)
  const unique = [...new Set(names)]
  if (unique.length === 1) {
    const ns = Array(names.length).fill('N').join(',')
    return `${ns}-${mult}${names[0]}`
  }
  return names.map((n) => `N-${n}`).join('-')
}

/** Alkyl name of an ester alkoxy chain (e.g. methyl, ethyl). */
const alkoxyName = (suffix: RingSuffix, perceived: PerceivedMolecule, language: Language): string | null => {
  if (!suffix.alkoxyC) return null
  const alkoxyO = perceived.groups.find((g) => g.kind === 'ester' && g.alkoxyC === suffix.alkoxyC)?.alkoxyO
  if (!alkoxyO) return null
  const namer = createRadicalNamer(perceived.adjacency, language)
  const result = namer(suffix.alkoxyC, alkoxyO)
  return result.ok ? result.name : null
}

const nameSingleRingParent = (
  ring: Ring,
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
): RingNamingResult | null => {
  const { atomById } = perceived
  const elements = ring.atoms.map((id) => atomById.get(id)?.element ?? 'C')
  const allCarbon = elements.every((e) => e === 'C')

  // Heterocycle (retained / Hantzsch–Widman).
  if (!allCarbon) {
    const hetero = nameHeterocycle(ring, perceived, language, classify, new Set())
    if (hetero) {
      return {
        name: hetero.name,
        type: 'heterocycle',
        parentKind: 'heterocycle',
        principalGroup: perceived.groups
          .filter((g) => g.anchorC && ring.atoms.includes(g.anchorC))
          .sort((a, b) => b.priority - a.priority)[0]?.kind,
        ruleTrace: hetero.ruleTrace,
        analysis: hetero.analysis,
        parentAtoms: hetero.parentAtoms,
        stereochemistry: hetero.stereoPrefix,
        cisTransAlias: hetero.cisTransAlias,
        meso: hetero.meso,
      }
    }
    return null
  }

  const suffix = ringSuffixGroups(ring, perceived)
  const principalGroupAtoms = suffixGroupAtoms(suffix, ring, perceived)
  const choice = chooseRingNumbering(ring, suffix, perceived, language, classify, principalGroupAtoms)
  if (!choice) return null

  const formatted = formatSubstituents(choice.tokens, language)
  const subText = formatted.text
  const locantOf = (atomId: AtomId): number => choice.ordered.indexOf(atomId) + 1
  const stereo = analyzeStereo(choice.ordered, locantOf, perceived)

  if (ring.aromatic && ring.size === 6 && allCarbon) {
    return nameBenzeneParent(ring, suffix, choice, subText, stereo, perceived, language)
  }
  return nameCycloParent(ring, suffix, choice, subText, stereo, perceived, language)
}

/** Benzene retained names for a single suffix group. */
const BENZENE_RETAINED: Partial<Record<GroupKind, { en: string; zh: string }>> = {
  'carboxylic-acid': { en: 'benzoic acid', zh: '苯甲酸' },
  aldehyde: { en: 'benzaldehyde', zh: '苯甲醛' },
  nitrile: { en: 'benzonitrile', zh: '苯甲腈' },
  'sulfonic-acid': { en: 'benzenesulfonic acid', zh: '苯磺酸' },
  alcohol: { en: 'phenol', zh: '苯酚' },
  phenol: { en: 'phenol', zh: '苯酚' },
  amine: { en: 'aniline', zh: '苯胺' },
  thiol: { en: 'benzenethiol', zh: '苯硫酚' },
  amide: { en: 'benzamide', zh: '苯甲酰胺' },
}

const nameBenzeneParent = (
  ring: Ring,
  suffix: RingSuffix | null,
  choice: RingNumberingChoice,
  subText: string,
  stereo: ReturnType<typeof analyzeStereo>,
  perceived: PerceivedMolecule,
  language: Language,
): RingNamingResult | null => {
  void ring
  let base: string
  let retainedName: string | undefined
  let ruleTrace: string[] = []

  if (!suffix) {
    // Plain benzene: a single methyl is toluene, a single vinyl is styrene,
    // any other single substituent drops its "1-" locant (nitrobenzene).
    const base = language === 'en' ? 'benzene' : '苯'
    let name: string
    if (choice.tokens.length === 1 && choice.tokens[0].locant === 1) {
      const token = choice.tokens[0]
      // The token name is the bare substituent name (methyl / 甲基, ethenyl /
      // 乙烯基); the sortKey carries a "-d…-t…" suffix and cannot be compared.
      if (token.name === 'methyl' || token.name === '甲基') {
        name = language === 'en' ? 'toluene' : '甲苯'
        retainedName = name
        ruleTrace = [language === 'en' ? 'Retained name: toluene' : '保留名：甲苯']
      } else if (token.name === 'ethenyl' || token.name === 'vinyl' || token.name === '乙烯基') {
        name = language === 'en' ? 'styrene' : '苯乙烯'
        retainedName = name
        ruleTrace = [language === 'en' ? 'Retained name: styrene' : '保留名：苯乙烯']
      } else {
        name = `${stripLocant(subText)}${base}`
      }
    } else {
      name = joinSubParent(subText, base)
    }
    const fullName = stereo.prefix ? `${stereo.prefix}${name}` : name
    return {
      name: fullName,
      type: 'arene',
      parentKind: 'benzene',
      ruleTrace: ruleTrace.length > 0 ? ruleTrace : [language === 'en' ? 'Parent: benzene' : '母体：苯'],
      analysis: [language === 'en' ? 'Parent: benzene' : '母体：苯'],
      parentAtoms: choice.ordered,
      stereochemistry: stereo.prefix,
      retainedName,
      cisTransAlias: stereo.cisTransAlias,
      meso: stereo.meso,
    }
  }

  // Benzene with a suffix group.
  if (suffix.kind === 'ester') {
    const alkoxy = alkoxyName(suffix, perceived, language)
    if (!alkoxy) return null
    // Chinese ester: the alkoxy radical loses its 基 (甲基 -> 甲): 苯甲酸甲酯.
    const alkoxyZh = language === 'zh' && alkoxy.endsWith('基') ? alkoxy.slice(0, -1) : alkoxy
    if (suffix.count === 1) {
      base = language === 'en' ? `${alkoxy} benzoate` : `苯甲酸${alkoxyZh}酯`
    } else {
      const locants = choice.suffixLocants.join(',')
      base =
        language === 'en'
          ? `${getMultiplier(suffix.count, 'en')}${alkoxy} benzene-${locants}-dicarboxylate`
          : `苯-${locants}-二甲酸${getMultiplier(suffix.count, 'zh')}${alkoxyZh}酯`
    }
    ruleTrace = [language === 'en' ? 'Ester of benzoic acid' : '苯甲酸酯']
  } else if (suffix.kind === 'acyl-halide') {
    const halideEn: Record<string, string> = { Cl: 'chloride', Br: 'bromide', F: 'fluoride', I: 'iodide' }
    const halideZh: Record<string, string> = { Cl: '氯', Br: '溴', F: '氟', I: '碘' }
    const h = suffix.halogenElement ?? 'Cl'
    if (suffix.count === 1) {
      base = language === 'en' ? `benzoyl ${halideEn[h] ?? 'chloride'}` : `苯甲酰${halideZh[h] ?? '氯'}`
    } else {
      const locants = choice.suffixLocants.join(',')
      const word = attachedSuffixWord('acyl-halide', suffix.count, language, suffix.halogenElement)
      base = language === 'en' ? `benzene-${locants}-${word}` : `苯-${locants}-${word}`
    }
    ruleTrace = [language === 'en' ? 'Benzoyl halide' : '苯甲酰卤']
  } else if (suffix.count === 1 && BENZENE_RETAINED[suffix.kind]) {
    const retained = BENZENE_RETAINED[suffix.kind] as { en: string; zh: string }
    base = language === 'en' ? retained.en : retained.zh
    retainedName = base
    ruleTrace = [language === 'en' ? `Retained name: ${retained.en}` : `保留名：${retained.zh}`]
  } else {
    // Systematic: benzene-<locants>-<suffix word>.
    const locants = choice.suffixLocants.join(',')
    const word = attachedSuffixWord(suffix.kind, suffix.count, language, suffix.halogenElement)
    if (
      suffix.kind === 'ketone' ||
      suffix.kind === 'alcohol' ||
      suffix.kind === 'phenol' ||
      suffix.kind === 'amine' ||
      suffix.kind === 'thiol'
    ) {
      const suffixEn: Record<string, string> = { ketone: 'one', alcohol: 'ol', phenol: 'ol', amine: 'amine', thiol: 'thiol' }
      const suffixZh: Record<string, string> = { ketone: '酮', alcohol: '酚', phenol: '酚', amine: '胺', thiol: '硫酚' }
      const mult = suffix.count
      const s = language === 'en'
        ? mult === 1
          ? suffixEn[suffix.kind] ?? ''
          : `${getMultiplier(mult, 'en')}${suffixEn[suffix.kind] ?? ''}`
        : mult === 1
          ? suffixZh[suffix.kind] ?? ''
          : `${getMultiplier(mult, 'zh')}${suffixZh[suffix.kind] ?? ''}`
      base = language === 'en' ? `benzene-${locants}-${s}` : `苯-${locants}-${s}`
    } else {
      base = language === 'en' ? `benzene-${locants}-${word}` : `苯-${locants}-${word}`
    }
    ruleTrace = [language === 'en' ? `Benzene parent with ${suffix.kind} suffix` : `苯母体，${suffix.kind} 后缀`]
  }

  // N-substituents on an amine / amide suffix (N,N-dimethylaniline).
  const nPrefix = ringSuffixNPrefix(suffix, perceived, language)
  const name = `${stereo.prefix}${joinSubParent(subText, `${nPrefix}${base}`)}`
  return {
    name,
    type: 'arene',
    parentKind: 'benzene',
    principalGroup: suffix.kind,
    ruleTrace: ruleTrace.length > 0 ? ruleTrace : [language === 'en' ? 'Parent: benzene' : '母体：苯'],
    analysis: [language === 'en' ? `Parent: benzene (${suffix.kind})` : `母体：苯（${suffix.kind}）`],
    parentAtoms: choice.ordered,
    stereochemistry: stereo.prefix,
    retainedName,
    cisTransAlias: stereo.cisTransAlias,
    meso: stereo.meso,
  }
}

/** Drop the leading "1-" locant from a formatted substituent string. */
const stripLocant = (text: string): string => text.replace(/^1-/, '')

/** Join a substituent prefix to a parent name: no hyphen when the parent
 * starts with a letter (4-hydroxybenzaldehyde, 1,3-dimethylcyclohexane),
 * a hyphen when it starts with a locant (3-methyl-2-cyclohexen-1-ol). */
const joinSubParent = (subText: string, base: string): string => {
  if (subText.length === 0) return base
  return /^\d/.test(base) ? `${subText}-${base}` : `${subText}${base}`
}

const nameCycloParent = (
  ring: Ring,
  suffix: RingSuffix | null,
  choice: RingNumberingChoice,
  subText: string,
  stereo: ReturnType<typeof analyzeStereo>,
  perceived: PerceivedMolecule,
  language: Language,
): RingNamingResult | null => {
  const baseName = cycloBase(ring.size, choice.doubleBondLocants, language)
  let base: string
  let principalGroup: string | undefined

  if (!suffix) {
    base = baseName
  } else if (suffix.kind === 'ketone' || suffix.kind === 'alcohol' || suffix.kind === 'amine' || suffix.kind === 'thiol') {
    base = onRingSuffixName(suffix.kind, choice.suffixLocants, ring.size, choice.doubleBondLocants, language)
    principalGroup = suffix.kind
  } else if (suffix.kind === 'ester') {
    const alkoxy = alkoxyName(suffix, perceived, language)
    if (!alkoxy) return null
    if (suffix.count === 1) {
      base = language === 'en' ? `${alkoxy} ${baseName}carboxylate` : `${baseName}甲酸${alkoxy}酯`
    } else {
      const locants = choice.suffixLocants.join(',')
      base =
        language === 'en'
          ? `${getMultiplier(suffix.count, 'en')}${alkoxy} ${baseName}-${locants}-dicarboxylate`
          : `${baseName}-${locants}-二甲酸${getMultiplier(suffix.count, 'zh')}${alkoxy}酯`
    }
    principalGroup = suffix.kind
  } else {
    const word = attachedSuffixWord(suffix.kind, suffix.count, language, suffix.halogenElement)
    if (suffix.count === 1) {
      base = `${baseName}${word}`
    } else {
      const locants = choice.suffixLocants.join(',')
      base = `${baseName}-${locants}-${word}`
    }
    principalGroup = suffix.kind
  }

  const name = `${stereo.prefix}${joinSubParent(subText, base)}`
  return {
    name,
    type: ring.size === 6 && choice.doubleBondLocants.length > 0 ? 'cycloalkene' : 'cycloalkane',
    parentKind: 'ring',
    principalGroup,
    ruleTrace: [
      language === 'en'
        ? `Ring parent: ${baseName}${suffix ? ` (${suffix.kind})` : ''}`
        : `环母体：${baseName}${suffix ? `（${suffix.kind}）` : ''}`,
    ],
    analysis: [language === 'en' ? `Parent: ${baseName}` : `母体：${baseName}`],
    parentAtoms: choice.ordered,
    stereochemistry: stereo.prefix,
    cisTransAlias: stereo.cisTransAlias,
    meso: stereo.meso,
  }
}

/* ------------------------------------------------------------------ */
/* Top-level ring parent dispatch                                      */
/* ------------------------------------------------------------------ */

export const nameRingParent = (
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
): RingNamingResult | null => {
  if (perceived.ringSystems.length === 0) return null
  // Pick the senior ring system: heterocycle/aromatic first, then largest.
  const systems = [...perceived.ringSystems].sort((a, b) => {
    const score = (s: { ringIndices: number[] }): number => {
      const rings = s.ringIndices.map((i) => perceived.rings[i])
      let value = rings.reduce((sum, r) => sum + r.size, 0)
      if (rings.some((r) => r.aromatic)) value += 100
      if (rings.some((r) => r.atoms.some((a) => perceived.atomById.get(a)?.element !== 'C'))) value += 50
      return value
    }
    const seniority = score(b) - score(a)
    if (seniority !== 0) return seniority
    const benzene = (s: typeof a): Ring | undefined => {
      if (s.kind !== 'single') return undefined
      const ring = perceived.rings[s.ringIndices[0]]
      return ring.aromatic && ring.size === 6 && ring.atoms.every((id) => perceived.atomById.get(id)?.element === 'C')
        ? ring
        : undefined
    }
    const ringA = benzene(a)
    const ringB = benzene(b)
    // Prefer more directly attached substituents on otherwise equivalent
    // benzene parents (e.g. the middle ring of a terphenyl).
    const branchCount = (ring?: Ring): number => ring?.atoms.reduce((n, id) =>
      n + (perceived.adjacency.get(id) ?? []).filter(({ atomId, bond }) =>
        bond.order === 1 && !ring.atoms.includes(atomId),
      ).length, 0) ?? 0
    return branchCount(ringB) - branchCount(ringA)
  })
  const system = systems[0]
  const rings = system.ringIndices.map((i) => perceived.rings[i])
  const principalGroupAtoms = new Set<AtomId>()

  // The sub-namers return the raw cis/trans descriptor; expand it to the
  // full alias name here (cis-but-2-ene, 顺-2-丁烯).
  const finalize = (result: RingNamingResult | null): RingNamingResult | null => {
    if (!result) return null
    if (result.cisTransAlias === 'cis' || result.cisTransAlias === 'trans') {
      const full = buildCisTransAlias(result.name, result.stereochemistry ?? '', result.cisTransAlias, language)
      if (full) result.cisTransAlias = full
    }
    return result
  }

  if (system.kind === 'single') {
    return finalize(
      nameQuinoneParent(rings, perceived, language) ??
        nameSingleRingParent(rings[0], perceived, language, classify),
    )
  }
  if (system.kind === 'fused') {
    return finalize(
      nameQuinoneParent(rings, perceived, language) ??
        nameFusedParent(rings, perceived, language, classify, principalGroupAtoms),
    )
  }
  if (system.kind === 'spiro') {
    return finalize(nameSpiroParent(rings, perceived, language, classify, principalGroupAtoms))
  }
  if (system.kind === 'bridged') {
    return finalize(nameBridgedParent(rings, perceived, language, classify, principalGroupAtoms))
  }
  return null
}

/** Suffix groups on a fused system (same idea as ringSuffixGroups, but the
 *  anchor may sit on any ring of the system). */
const fusedSuffixGroups = (
  rings: Ring[],
  perceived: PerceivedMolecule,
): { kind: GroupKind; count: number; atoms: AtomId[] } | null => {
  const allAtoms = new Set(rings.flatMap((r) => r.atoms))
  const onSystem: Array<{ group: DetectedGroup; atom: AtomId }> = []
  for (const g of perceived.groups) {
    if (!g.anchorC) continue
    let atom: AtomId | null = null
    if (allAtoms.has(g.anchorC)) {
      atom = g.anchorC
    } else {
      const neighbours = perceived.adjacency.get(g.anchorC) ?? []
      atom = neighbours.find((n) => allAtoms.has(n.atomId))?.atomId ?? null
    }
    if (atom) onSystem.push({ group: g, atom })
  }
  if (onSystem.length === 0) return null
  const sorted = [...onSystem].sort((a, b) => b.group.priority - a.group.priority)
  const principal = sorted[0].group
  // An attached ketone is a chain parent, not a fused parent.
  if (principal.kind === 'ketone' && principal.carbonylC && !allAtoms.has(principal.carbonylC)) return null
  const sameKind = onSystem.filter(({ group }) => group.kind === principal.kind)
  return { kind: principal.kind, count: sameKind.length, atoms: sameKind.map(({ atom }) => atom) }
}

/** Fused base name with a principal-group suffix, e.g. naphthalen-2-ol. */
const fusedSuffixName = (
  template: FusedTemplate,
  kind: GroupKind,
  count: number,
  locants: number[],
  language: Language,
): string => {
  const baseEn = template.en
  const baseZh = template.zh
  const locantText = locants.join(',')
  if (language === 'en') {
    switch (kind) {
      case 'alcohol':
      case 'phenol':
        return count === 1 ? `${baseEn.slice(0, -1)}-${locantText}-ol` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}ol`
      case 'amine':
        return count === 1 ? `${baseEn.slice(0, -1)}-${locantText}-amine` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}amine`
      case 'thiol':
        return count === 1 ? `${baseEn}-${locantText}-thiol` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}thiol`
      case 'ketone':
        return count === 1 ? `${baseEn.slice(0, -1)}-${locantText}-one` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}one`
      case 'carboxylic-acid':
        return count === 1
          ? `${baseEn}-${locantText}-carboxylic acid`
          : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}carboxylic acid`
      case 'aldehyde':
        return count === 1 ? `${baseEn}-${locantText}-carbaldehyde` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}carbaldehyde`
      case 'nitrile':
        return count === 1 ? `${baseEn}-${locantText}-carbonitrile` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}carbonitrile`
      case 'sulfonic-acid':
        return count === 1 ? `${baseEn}-${locantText}-sulfonic acid` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}sulfonic acid`
      case 'amide':
        return count === 1 ? `${baseEn}-${locantText}-carboxamide` : `${baseEn}-${locantText}-${getMultiplier(count, 'en')}carboxamide`
      default:
        return baseEn
    }
  }
  const suffixZh: Record<string, string> = {
    alcohol: template.aromatic ? '酚' : '醇',
    phenol: '酚',
    amine: '胺',
    thiol: '硫酚',
    ketone: '酮',
    'carboxylic-acid': '甲酸',
    aldehyde: '甲醛',
    nitrile: '甲腈',
    'sulfonic-acid': '磺酸',
    amide: '甲酰胺',
  }
  const word = suffixZh[kind] ?? ''
  return count === 1 ? `${baseZh}-${locantText}-${word}` : `${baseZh}-${locantText}-${getMultiplier(count, 'zh')}${word}`
}

/* ------------------------------------------------------------------ */
/* Quinones                                                            */
/* ------------------------------------------------------------------ */

interface QuinoneRetained {
  retainedZh: string
  retainedEn: string
  stemEn: string
  stemZh: string
}

/** Retained quinone names keyed by the ring size of the aromatic ring that
 *  carries the two oxo groups (P-64.3.1). */
const quinoneRetained = (ringCount: number, ringSize: number): QuinoneRetained | null => {
  if (ringCount === 1 && ringSize === 6) {
    return { retainedZh: '苯醌', retainedEn: 'benzoquinone', stemEn: 'cyclohexa', stemZh: '环己' }
  }
  if (ringCount === 2) return { retainedZh: '萘醌', retainedEn: 'naphthoquinone', stemEn: 'naphthalene', stemZh: '萘' }
  if (ringCount === 3) return { retainedZh: '蒽醌', retainedEn: 'anthraquinone', stemEn: 'anthracene', stemZh: '蒽' }
  return null
}

/** Preferred locants of the two oxo groups in a retained quinone: 1,4 for a
 *  benzene ring, 1,4 for naphthalene, 9,10 for anthracene. */
const quinoneLocants = (ringCount: number, first: number, second: number): number[] => {
  if (ringCount === 1) {
    const low = first < second ? first : second
    const high = first < second ? second : first
    return [low, high]
  }
  if (ringCount === 2) return [1, 4]
  return [9, 10]
}

/** Locant of one particular atom in an aromatic ring, numbered from `startAtom`. */
const ringLocantFrom = (ring: Ring, startAtom: AtomId, atomId: AtomId): number | null => {
  const n = ring.atoms.length
  const start = ring.atoms.indexOf(startAtom)
  if (start < 0) return null
  for (const dir of [1, -1]) {
    for (let k = 0; k < n; k += 1) {
      if (ring.atoms[(start + dir * k + n * 2) % n] === atomId) return k + 1
    }
  }
  return null
}

/** Peripheral ordering of a fused quinone: position 1 goes to an alpha position
 *  of the oxo-bearing ring, then round the peripheral cycle (10 -> 10a -> 9 -> 9a
 *  for anthracene, 9 -> 10a -> 10 -> 9a for phenanthrene). */
const fusedQuinoneOrdering = (rings: Ring[], host: Ring, first: AtomId): AtomId[] | null => {
  const cycle = peripheralCycle(rings)
  if (cycle === null) return null
  const n = cycle.length
  // The first ring runs from the upper-right bridgehead to the lower-right one
  // (10a -> 9 -> 9a in anthraquinone); the rest of that nearest ring stays
  // behind so that the long middle ring falls on the "ahead" half. Heading
  // round the cycle, a start whose first half holds the host ring is an alpha
  // position of that ring (P-64.3.1 preferred numbering).
  const runsFrom = (index: number): number => {
    let ok = 0
    for (let k = 1; k < (n - 1) / 2; k += 1) {
      if (host.atoms.includes(cycle[(index + k) % n])) ok = 1
    }
    return ok * (host.atoms.includes(cycle[index]) ? 1 : 0)
  }
  let chosen = -1
  let chosenIndex = n
  for (let startIndex = 0; startIndex < n; startIndex += 1) {
    if (runsFrom(startIndex) < 1) continue
    const indexOfFirst = (cycle.indexOf(first, startIndex) - startIndex + n) % n + 1
    if (indexOfFirst < 1) continue
    if (chosen >= 0 && indexOfFirst >= chosenIndex) continue
    chosen = startIndex
    chosenIndex = indexOfFirst
  }
  if (chosen < 0) return null
  const ordered: AtomId[] = []
  for (let k = 0; k < n; k += 1) ordered.push(cycle[(chosen + k) % n])
  return ordered
}

/** Fused quinone parent: 蒽-9,10-二酮（蒽醌）/ anthracene-9,10-dione (anthraquinone). */
const nameQuinoneParent = (
  rings: Ring[],
  perceived: PerceivedMolecule,
  language: Language,
): RingNamingResult | null => {
  const allAtoms = new Set<AtomId>()
  for (const ring of rings) for (const atomId of ring.atoms) allAtoms.add(atomId)
  const oxo: AtomId[] = []
  for (const group of perceived.groups) {
    if (group.kind !== 'ketone') continue
    if (group.carbonylC === undefined) continue
    if (!allAtoms.has(group.carbonylC)) continue
    oxo.push(group.carbonylC)
  }
  if (oxo.length !== 2) return null
  const first = oxo[0]
  const second = oxo[1]
  if (first === second) return null
  const hosts: Ring[] = []
  for (const ring of rings) {
    if (!ring.aromatic) continue
    const hasFirst = ring.atoms.includes(first) ? 1 : 0
    const hasSecond = ring.atoms.includes(second) ? 1 : 0
    if (hasFirst + hasSecond === 2) hosts.push(ring)
  }
  if (hosts.length !== 1) return null
  const host = hosts[0]
  const retained = quinoneRetained(rings.length, host.atoms.length)
  if (retained === null) return null
  let ordered: AtomId[] | null = null
  if (rings.length === 1) ordered = host.atoms.slice()
  else ordered = fusedQuinoneOrdering(rings, host, first)
  if (ordered === null) return null
  const orderedList: AtomId[] = ordered
  let firstLocant = 0
  for (let index = 0; index < orderedList.length; index += 1) {
    if (orderedList[index] === first) firstLocant = index + 1
  }
  let secondLocant = 0
  for (let index = 0; index < orderedList.length; index += 1) {
    if (orderedList[index] === second) secondLocant = index + 1
  }
  if (firstLocant < 1) return null
  if (secondLocant < 1) return null
  const locants = quinoneLocants(rings.length, firstLocant, secondLocant)
  const locantText = locants.join(',')
  const baseEn = retained.stemEn + '-' + locantText + '-dione'
  const baseZh = retained.stemZh + '-' + locantText + '-二酮'
  const name = language === 'en'
    ? baseEn + ' (' + retained.retainedEn + ')'
    : baseZh + '（' + retained.retainedZh + '）'
  return {
    name,
    type: 'quinone',
    parentKind: 'fused',
    principalGroup: 'ketone',
    ruleTrace: [language === 'en' ? 'Retained quinone parent' : '醌类保留名母体'],
    analysis: [language === 'en' ? 'Parent: ' + retained.retainedEn : '母体：' + retained.retainedZh],
    parentAtoms: ordered,
  }
}

const nameFusedParent = (
  rings: Ring[],
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
): RingNamingResult | null => {
  const aromatic = rings.every((r) => r.aromatic)
  const template = FUSED_TEMPLATES.find(
    (t) => t.aromatic === aromatic && t.ringSizes.length === rings.length && t.ringSizes.every((s, i) => s === rings[i].size),
  )
  // No fused template covers this ring shape (e.g. rings joined at two
  // non-adjacent faces): leave the system to the other namers instead of
  // indexing the templates.
  if (!template) return null
  const suffix = fusedSuffixGroups(rings, perceived)
  const suffixAtoms = new Set(suffix?.atoms ?? [])
  const ringGroups = new Set<string>(suffix ? [suffix.kind] : [])
  // An -OH on an aromatic fused ring is a phenol suffix (the detector reports
  // the aromatic alcohol as 'phenol'), so the same groups are not repeated as
  // a "hydroxy" substituent.
  if (suffix?.kind === 'phenol') ringGroups.add('alcohol')
  if (suffix?.kind === 'phenol') ringGroups.add('phenol')
  // Claim the suffix group's atoms so they are not named as substituents.
  const claimed = new Set(suffixAtoms)
  if (suffix) {
    for (const g of perceived.groups) {
      if (!ringGroups.has(g.kind)) continue
      if (g.carbonylC === undefined || !suffixAtoms.has(g.carbonylC)) continue
      if (g.carbonylC) principalGroupAtoms.add(g.carbonylC)
      if (g.hetero) principalGroupAtoms.add(g.hetero)
      if (g.alkoxyO) principalGroupAtoms.add(g.alkoxyO)
      if (g.n) principalGroupAtoms.add(g.n)
      if (g.sulfur) principalGroupAtoms.add(g.sulfur)
      if (g.halogen) principalGroupAtoms.add(g.halogen)
    }
  }
  const numberings = fusedNumberings(rings, template, perceived, language, classify, principalGroupAtoms, suffixAtoms)
  if (numberings.length === 0) return null
  const best = numberings[0]
  const substituentAtoms = new Set(principalGroupAtoms)
  for (const atomId of claimed) substituentAtoms.add(atomId)
  // The suffix's own heteroatom (the O of -OH) also hangs off the ring.
  for (const g of perceived.groups) {
    if (!ringGroups.has(g.kind)) continue
    if (g.hetero) substituentAtoms.add(g.hetero)
    if (g.n) substituentAtoms.add(g.n)
    if (g.sulfur) substituentAtoms.add(g.sulfur)
  }
  const tokens = collectRingSubstituents(best.ordered, perceived, classify, substituentAtoms, language) ?? []
  const formatted = formatSubstituents(tokens, language)
  const locantOf = (atomId: AtomId): number => {
    const label = best.labels.get(atomId)
    return label && /^\d+$/.test(label) ? Number(label) : 999
  }
  const stereo = analyzeStereo(best.ordered, locantOf, perceived)
  const base = suffix
    ? fusedSuffixName(template, suffix.kind, suffix.count, best.suffixLocants, language)
    : language === 'en'
      ? template.en
      : template.zh
  const name = `${stereo.prefix}${joinSubParent(formatted.text, base)}`
  return {
    name,
    type: 'fused',
    parentKind: 'fused',
    principalGroup: suffix?.kind,
    ruleTrace: [
      language === 'en'
        ? `Fused parent: ${template.en}${suffix ? ` (${suffix.kind})` : ''}`
        : `稠环母体：${template.zh}${suffix ? `（${suffix.kind}）` : ''}`,
    ],
    analysis: [language === 'en' ? `Parent: ${template.en}` : `母体：${template.zh}`],
    parentAtoms: best.ordered,
    stereochemistry: stereo.prefix,
    cisTransAlias: stereo.cisTransAlias,
    meso: stereo.meso,
  }
}

export type { Element }
