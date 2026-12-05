import type { AtomId, Element } from '../types/molecule'
import type { Language } from '../i18n'
import { getBondBetween } from '../utils/graphUtils'
import { FUNCTIONAL_GROUPS, HALOGEN_PREFIX } from '../model/functionalGroups'
import type { DetectedGroup, PerceivedMolecule, Ring } from './perception'
import {
  buildRadicalBaseName,
  compareNumberArray,
  createRadicalNamer,
  formatSubstituents,
  getAlkylSortRoot,
  getChainRoot,
  getMultiplier,
  type RadicalResult,
  type SubstituentToken,
} from './namingUtils'
import { nameRingSubstituent } from './ringNamer'

/**
 * Generalised substituent classifier: names any branch rooted at `root`
 * attached to `parent` — heteroatom prefixes (hydroxy, amino, nitro,
 * halo, alkoxy…), functional-carbon prefixes (carboxy, formyl, cyano,
 * acyl…), aryl/cycloalkyl groups (phenyl, naphthyl…), and plain carbon
 * branches (via the recursive radical namer, with this classifier injected
 * as the hook for heteroatom neighbours inside branches).
 *
 * The classifier is created once per molecule by `createSubstituentNamer`
 * and passed into the chain/ring namers, which keeps the module graph
 * acyclic (ringNamer only imports this type, not the runtime).
 */

export type SubstituentClassifier = (
  root: AtomId,
  parent: AtomId,
) => { ok: true; name: string; sortKey: string } | { ok: false; reason?: string }

type Classified = { ok: true; name: string; sortKey: string } | { ok: false; reason?: string }

interface RingBranch {
  rings: Set<Ring>
  depth: number
}

type NamedRingBranch = RingBranch & { named: Extract<Classified, { ok: true }> }

// Each ring adds several frames (classifier, numbering, and collection).
const MAX_RING_SUBSTITUENT_DEPTH = 64
const MAX_RING_SUBSTITUENT_EXPANSIONS = 1024

const isHalogen = (element: Element): boolean =>
  element === 'F' || element === 'Cl' || element === 'Br' || element === 'I'

/** Carbonyl / nitrile carbons that act as functional groups, not plain alkyl carbons. */
const FUNCTIONAL_CARBON_KINDS = new Set([
  'carboxylic-acid',
  'ester',
  'amide',
  'acyl-halide',
  'aldehyde',
  'ketone',
  'nitrile',
  'anhydride',
])

export const createSubstituentNamer = (perceived: PerceivedMolecule, language: Language): SubstituentClassifier => {
  const { adjacency, atomById, molecule } = perceived
  const activeRings = new Set<Ring>()
  let ringExpansions = 0
  let currentBranch: RingBranch | undefined
  // Different candidate numberings of the parent usually ask for the same
  // directed branch. Reuse successes instead of expanding a ring tree again.
  const ringNames = new Map<AtomId, Map<AtomId, NamedRingBranch>>()
  const recordChildBranch = (child: RingBranch): void => {
    if (!currentBranch) return
    for (const childRing of child.rings) currentBranch.rings.add(childRing)
    currentBranch.depth = Math.max(currentBranch.depth, child.depth + 1)
  }
  const radicalNamer = createRadicalNamer(adjacency, language, (root, parent) => classify(root, parent))

  const elementOf = (id: AtomId): Element | undefined => atomById.get(id)?.element

  const groupWithAnchor = (anchorC: AtomId): DetectedGroup | undefined => {
    return perceived.groups.find(
      (g) => g.anchorC === anchorC || g.carbonylC === anchorC || g.carbonylC1 === anchorC || g.carbonylC2 === anchorC,
    )
  }

  const groupWithHetero = (hetero: AtomId): DetectedGroup | undefined => {
    return perceived.groups.find((g) => g.hetero === hetero || g.n === hetero || g.sulfur === hetero)
  }

  /** Convert an alkyl radical name into the corresponding alkoxy name. */
  const toAlkoxy = (radicalName: string): string => {
    if (language === 'en') {
      if (radicalName.endsWith('yl')) return `${radicalName.slice(0, -2)}oxy`
      return `${radicalName}oxy`
    }
    if (radicalName.endsWith('基')) return `${radicalName.slice(0, -1)}氧基`
    return `${radicalName}氧基`
  }

  /** Convert an alkyl radical name into the corresponding alkylsulfanyl name. */
  const toAlkylsulfanyl = (radicalName: string): string => {
    if (language === 'en') {
      return `${radicalName}sulfanyl`
    }
    if (radicalName.endsWith('基')) return `${radicalName.slice(0, -1)}硫基`
    return `${radicalName}硫基`
  }

  /**
   * Name an acyl group R-C(=O)- attached to `parent` via the carbonyl C.
   * Enumerates carbon-only paths from the carbonyl carbon (the =O is not a
   * chain atom) and picks the best by the radical ordering.
   */
  const nameAcyl = (carbonylC: AtomId, parent: AtomId): RadicalResult => {
    const carbonNeighbors = (adjacency.get(carbonylC) ?? [])
      .filter((n) => n.atomId !== parent && elementOf(n.atomId) === 'C')
      .map((n) => n.atomId)
    if (carbonylC === parent) {
      return { ok: false, name: '', sortKey: '' }
    }
    // No carbon neighbour: formyl.
    if (carbonNeighbors.length === 0) {
      return {
        ok: true,
        name: language === 'en' ? 'formyl' : '甲酰基',
        sortKey: 'formyl',
      }
    }
    // Phenyl ring attached: benzoyl.
    const ringNeighbour = carbonNeighbors.find((n) => perceived.ringAtomSet.has(n))
    if (ringNeighbour) {
      const ring = perceived.rings.find((r) => r.atoms.includes(ringNeighbour))
      if (ring && ring.aromatic && ring.size === 6) {
        return {
          ok: true,
          name: language === 'en' ? 'benzoyl' : '苯甲酰基',
          sortKey: 'benzoyl',
        }
      }
    }

    // Enumerate carbon-only paths starting at the carbonyl carbon.
    const paths: AtomId[][] = []
    const dfs = (current: AtomId, from: AtomId, prefix: AtomId[]): void => {
      const nexts = (adjacency.get(current) ?? [])
        .filter((n) => n.atomId !== from && elementOf(n.atomId) === 'C' && !perceived.ringAtomSet.has(n.atomId))
        .map((n) => n.atomId)
      const path = [...prefix, current]
      if (nexts.length === 0) {
        paths.push(path)
        return
      }
      for (const next of nexts) dfs(next, current, path)
    }
    dfs(carbonylC, parent, [])

    interface AcylEvaluation {
      name: string
      sortKey: string
      length: number
      multiCount: number
      doubleCount: number
      doubleLocants: number[]
      mergedLocants: number[]
      substituentCount: number
      substituentLocants: number[]
      substituentSignature: string
    }

    const evaluatePath = (path: AtomId[]): AcylEvaluation | null => {
      const doubleLocants: number[] = []
      const tripleLocants: number[] = []
      const substituents: SubstituentToken[] = []
      for (let i = 0; i < path.length - 1; i += 1) {
        const bond = getBondBetween(adjacency, path[i], path[i + 1])
        if (!bond) return null
        if (bond.order === 2) doubleLocants.push(i + 1)
        if (bond.order === 3) tripleLocants.push(i + 1)
      }
      for (let i = 0; i < path.length; i += 1) {
        const current = path[i]
        const previous = i === 0 ? parent : path[i - 1]
        const next = i === path.length - 1 ? null : path[i + 1]
        for (const neighbor of adjacency.get(current) ?? []) {
          if (neighbor.atomId === previous || neighbor.atomId === next) continue
          if (i === 0 && elementOf(neighbor.atomId) === 'O' && neighbor.bond.order === 2) continue // =O
          const classified = classify(neighbor.atomId, current)
          if (!classified.ok) return null
          substituents.push({ locant: i + 1, name: classified.name, sortKey: classified.sortKey })
        }
      }
      const formatted = formatSubstituents(substituents, language)
      const mergedLocants = [...doubleLocants, ...tripleLocants].sort((a, b) => a - b)
      const base = buildAcylBaseName(path.length, doubleLocants, tripleLocants)
      const name = formatted.text.length > 0 ? `${formatted.text}${base}` : base
      return {
        name,
        sortKey: `${getAlkylSortRoot(path.length)}-oyl[${formatted.signature}]`,
        length: path.length,
        multiCount: mergedLocants.length,
        doubleCount: doubleLocants.length,
        doubleLocants,
        mergedLocants,
        substituentCount: substituents.length,
        substituentLocants: formatted.locants,
        substituentSignature: formatted.signature,
      }
    }

    let best: AcylEvaluation | null = null
    for (const path of paths) {
      const ev = evaluatePath(path)
      if (!ev) continue
      if (!best || compareAcyl(ev, best) < 0) best = ev
    }
    if (!best) return { ok: false, name: '', sortKey: '', reason: 'acyl' }
    return { ok: true, name: best.name, sortKey: best.sortKey }
  }

  const compareAcyl = (
    a: { length: number; multiCount: number; doubleCount: number; mergedLocants: number[]; doubleLocants: number[]; substituentCount: number; substituentLocants: number[]; substituentSignature: string },
    b: { length: number; multiCount: number; doubleCount: number; mergedLocants: number[]; doubleLocants: number[]; substituentCount: number; substituentLocants: number[]; substituentSignature: string },
  ): number => {
    if (a.length !== b.length) return a.length > b.length ? -1 : 1
    if (a.multiCount !== b.multiCount) return a.multiCount > b.multiCount ? -1 : 1
    if (a.doubleCount !== b.doubleCount) return a.doubleCount > b.doubleCount ? -1 : 1
    const byMerged = compareNumberArray(a.mergedLocants, b.mergedLocants)
    if (byMerged !== 0) return byMerged
    const byDouble = compareNumberArray(a.doubleLocants, b.doubleLocants)
    if (byDouble !== 0) return byDouble
    if (a.substituentCount !== b.substituentCount) return a.substituentCount > b.substituentCount ? -1 : 1
    const byLocants = compareNumberArray(a.substituentLocants, b.substituentLocants)
    if (byLocants !== 0) return byLocants
    return a.substituentSignature.localeCompare(b.substituentSignature, 'en')
  }

  const buildAcylBaseName = (length: number, doubleLocants: number[], tripleLocants: number[]): string => {
    // Acetyl (2 C) and formyl (1 C) are retained prefixes.
    if (language === 'en') {
      if (length === 1 && doubleLocants.length === 0 && tripleLocants.length === 0) return 'formyl'
      if (length === 2 && doubleLocants.length === 0 && tripleLocants.length === 0) return 'acetyl'
      const root = getChainRoot(length, 'en')
      if (doubleLocants.length === 0 && tripleLocants.length === 0) return `${root}anoyl`
      const doubleMultiplier = getMultiplier(doubleLocants.length, 'en')
      const tripleMultiplier = getMultiplier(tripleLocants.length, 'en')
      if (doubleLocants.length > 0 && tripleLocants.length === 0) {
        const suffix = doubleLocants.length === 1 ? 'enoyl' : `${doubleMultiplier}enoyl`
        return `${root}-${doubleLocants.join(',')}-${suffix}`
      }
      if (doubleLocants.length === 0) {
        const suffix = tripleLocants.length === 1 ? 'ynoyl' : `${tripleMultiplier}ynoyl`
        return `${root}-${tripleLocants.join(',')}-${suffix}`
      }
      return `${root}-${doubleLocants.join(',')}-en-${tripleLocants.join(',')}-ynoyl`
    }
    if (length === 1 && doubleLocants.length === 0 && tripleLocants.length === 0) return '甲酰基'
    if (length === 2 && doubleLocants.length === 0 && tripleLocants.length === 0) return '乙酰基'
    const root = getChainRoot(length, 'zh')
    if (doubleLocants.length === 0 && tripleLocants.length === 0) return `${root}酰基`
    const doubleMultiplier = getMultiplier(doubleLocants.length, 'zh')
    const tripleMultiplier = getMultiplier(tripleLocants.length, 'zh')
    if (doubleLocants.length > 0 && tripleLocants.length === 0) {
      return `${root}-${doubleLocants.join(',')}-${doubleMultiplier}烯酰基`
    }
    if (doubleLocants.length === 0) {
      return `${root}-${tripleLocants.join(',')}-${tripleMultiplier}炔酰基`
    }
    return `${root}-${doubleLocants.join(',')}-${doubleMultiplier}烯-${tripleLocants.join(',')}-${tripleMultiplier}炔酰基`
  }

  const oxygenSubstituent = (root: AtomId, parent: AtomId): Classified => {
    // Oxo: the oxygen is double-bonded to the parent atom (a ketone =O on a
    // non-principal chain atom, or an aldehyde =O treated as a prefix).
    const bondToParent = getBondBetween(adjacency, root, parent)
    if (bondToParent?.order === 2) {
      return { ok: true, name: language === 'en' ? 'oxo' : '氧代', sortKey: 'oxo' }
    }
    const nbrs = (adjacency.get(root) ?? []).filter((n) => n.atomId !== parent)
    // Acyloxy: O attached to a carbonyl carbon.
    const carbonyl = nbrs.find((n) => {
      if (elementOf(n.atomId) !== 'C') return false
      return (adjacency.get(n.atomId) ?? []).some((m) => elementOf(m.atomId) === 'O' && m.bond.order === 2)
    })
    if (carbonyl) {
      const acyl = nameAcyl(carbonyl.atomId, root)
      if (!acyl.ok) return { ok: false, reason: 'acyloxy' }
      const info = FUNCTIONAL_GROUPS['carboxylic-acid']
      void info
      if (language === 'en') {
        const name = acyl.name.endsWith('yl') ? `${acyl.name.slice(0, -2)}oxy` : `${acyl.name}oxy`
        return { ok: true, name, sortKey: name }
      }
      const name = acyl.name.endsWith('基') ? `${acyl.name.slice(0, -1)}氧基` : `${acyl.name}氧基`
      return { ok: true, name, sortKey: name }
    }
    // Alkoxy: O attached to an alkyl carbon.
    const alkyl = nbrs.find((n) => elementOf(n.atomId) === 'C')
    if (alkyl) {
      const radical = radicalNamer(alkyl.atomId, root)
      if (!radical.ok) return { ok: false, reason: radical.reason ?? 'alkoxy' }
      const name = toAlkoxy(radical.name)
      return { ok: true, name, sortKey: name }
    }
    // Hydroxy.
    return {
      ok: true,
      name: language === 'en' ? 'hydroxy' : '羟基',
      sortKey: 'hydroxy',
    }
  }

  const nitrogenSubstituent = (root: AtomId, parent: AtomId): Classified => {
    const nbrs = (adjacency.get(root) ?? []).filter((n) => n.atomId !== parent)
    const oDouble = nbrs.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 2)
    const oSingle = nbrs.find((n) => elementOf(n.atomId) === 'O' && n.bond.order === 1)
    if (oDouble && oSingle) {
      return { ok: true, name: language === 'en' ? 'nitro' : '硝基', sortKey: 'nitro' }
    }
    if (oDouble && nbrs.length === 1) {
      return { ok: true, name: language === 'en' ? 'nitroso' : '亚硝基', sortKey: 'nitroso' }
    }
    // Amide nitrogen: attached to a carbonyl carbon.
    const carbonyl = nbrs.find((n) => {
      if (elementOf(n.atomId) !== 'C') return false
      return (adjacency.get(n.atomId) ?? []).some((m) => elementOf(m.atomId) === 'O' && m.bond.order === 2)
    })
    if (carbonyl) {
      const acyl = nameAcyl(carbonyl.atomId, root)
      if (!acyl.ok) return { ok: false, reason: 'amido' }
      // N-substituents on the amide nitrogen.
      const nAlkyls = nbrs
        .filter((n) => elementOf(n.atomId) === 'C' && n.atomId !== carbonyl.atomId)
        .map((n) => radicalNamer(n.atomId, root))
      if (nAlkyls.some((r) => !r.ok)) return { ok: false, reason: 'amido' }
      const base = language === 'en' ? `${acyl.name}amido` : `${acyl.name}氨基`
      if (nAlkyls.length === 0) {
        return { ok: true, name: base, sortKey: base }
      }
      const prefix =
        language === 'en'
          ? `N-${nAlkyls.map((r) => r.name).join('-N-')}-`
          : `N-${nAlkyls.map((r) => r.name).join('-N-')}-`
      return { ok: true, name: `${prefix}${base}`, sortKey: base }
    }
    // Amine nitrogen: alkyl substituents on N.
    const alkyls = nbrs
      .filter((n) => elementOf(n.atomId) === 'C')
      .map((n) => radicalNamer(n.atomId, root))
    if (alkyls.some((r) => !r.ok)) return { ok: false, reason: 'amino' }
    if (alkyls.length === 0) {
      return { ok: true, name: language === 'en' ? 'amino' : '氨基', sortKey: 'amino' }
    }
    const names = alkyls.map((r) => r.name)
    const unique = [...new Set(names)]
    if (unique.length === 1 && alkyls.length > 1) {
      const mult = getMultiplier(alkyls.length, language)
      const name = language === 'en' ? `${mult}${names[0]}amino` : `${mult}${names[0]}氨基`
      return { ok: true, name, sortKey: name }
    }
    const sorted = [...names].sort((a, b) => a.localeCompare(b, 'en'))
    const name = language === 'en' ? `${sorted.join('')}amino` : `${sorted.join('')}氨基`
    return { ok: true, name, sortKey: name }
  }

  const sulfurSubstituent = (root: AtomId, parent: AtomId): Classified => {
    const nbrs = (adjacency.get(root) ?? []).filter((n) => n.atomId !== parent)
    const oDoubles = nbrs.filter((n) => elementOf(n.atomId) === 'O' && n.bond.order === 2)
    if (oDoubles.length === 2) {
      return { ok: true, name: language === 'en' ? 'sulfo' : '磺基', sortKey: 'sulfo' }
    }
    const alkyl = nbrs.find((n) => elementOf(n.atomId) === 'C')
    if (alkyl) {
      const radical = radicalNamer(alkyl.atomId, root)
      if (!radical.ok) return { ok: false, reason: radical.reason ?? 'sulfanyl' }
      const name = toAlkylsulfanyl(radical.name)
      return { ok: true, name, sortKey: name }
    }
    return { ok: true, name: language === 'en' ? 'sulfanyl' : '巯基', sortKey: 'sulfanyl' }
  }

  const carbonSubstituent = (root: AtomId, parent: AtomId): Classified => {
    // Ring atom: aryl / cycloalkyl.
    if (perceived.ringAtomSet.has(root)) {
      const ring = perceived.rings.find((r) => r.atoms.includes(root))
      if (ring) {
        if (activeRings.has(ring) || activeRings.size >= MAX_RING_SUBSTITUENT_DEPTH) {
          return { ok: false, reason: 'cyclic or too deeply nested ring substituent' }
        }
        const cached = ringNames.get(root)?.get(parent)
        if (cached) {
          // A result cached in another parent context may itself visit one
          // of our ancestors. Apply the same limits before shortcutting.
          if (
            activeRings.size + cached.depth > MAX_RING_SUBSTITUENT_DEPTH ||
            [...activeRings].some((ancestor) => cached.rings.has(ancestor))
          ) {
            return { ok: false, reason: 'cyclic or too deeply nested ring substituent' }
          }
          recordChildBranch(cached)
          return cached.named
        }
        // Failed branches may be retried under multiple numberings. Bound
        // that work too, not just the number of recursive stack frames.
        if (ringExpansions >= MAX_RING_SUBSTITUENT_EXPANSIONS) {
          return { ok: false, reason: 'too many ring substituent branches' }
        }
        ringExpansions += 1
        activeRings.add(ring)
        const previousBranch = currentBranch
        const branch: RingBranch = { rings: new Set([ring]), depth: 1 }
        currentBranch = branch
        try {
          const result = nameRingSubstituent(ring, { atom: root, parent }, perceived, language, classify)
          if (!result) return { ok: false, reason: 'unsupported ring substituent' }
          const named = { ok: true as const, ...result }
          const byParent = ringNames.get(root) ?? new Map<AtomId, NamedRingBranch>()
          byParent.set(parent, { ...branch, named })
          ringNames.set(root, byParent)
          currentBranch = previousBranch
          recordChildBranch(branch)
          return named
        } finally {
          currentBranch = previousBranch
          activeRings.delete(ring)
        }
      }
    }
    // Functional carbon: carboxy / formyl / cyano / alkoxycarbonyl / carbamoyl / acyl.
    const group = groupWithAnchor(root)
    if (group && FUNCTIONAL_CARBON_KINDS.has(group.kind)) {
      switch (group.kind) {
        case 'carboxylic-acid':
          return { ok: true, name: language === 'en' ? 'carboxy' : '羧基', sortKey: 'carboxy' }
        case 'aldehyde':
          return { ok: true, name: language === 'en' ? 'formyl' : '甲酰基', sortKey: 'formyl' }
        case 'nitrile':
          return { ok: true, name: language === 'en' ? 'cyano' : '氰基', sortKey: 'cyano' }
        case 'ester': {
          if (!group.alkoxyC || !group.alkoxyO) return { ok: false, reason: 'ester' }
          const radical = radicalNamer(group.alkoxyC, group.alkoxyO)
          if (!radical.ok) return { ok: false, reason: radical.reason ?? 'ester' }
          const alkoxy = toAlkoxy(radical.name)
          const name = language === 'en' ? `${alkoxy}carbonyl` : `${alkoxy}羰基`
          return { ok: true, name, sortKey: name }
        }
        case 'amide': {
          const base = language === 'en' ? 'carbamoyl' : '氨基甲酰基'
          const nRoots = group.nRoots ?? []
          if (nRoots.length === 0) return { ok: true, name: base, sortKey: base }
          const names = nRoots.map((r) => radicalNamer(r, group.n as AtomId))
          if (names.some((r) => !r.ok)) return { ok: false, reason: 'carbamoyl' }
          const prefix = `N-${names.map((r) => r.name).join('-N-')}-`
          return { ok: true, name: `${prefix}${base}`, sortKey: base }
        }
        case 'acyl-halide': {
          const halogen = group.halogen ? HALOGEN_PREFIX[atomById.get(group.halogen)?.element ?? ''] : undefined
          const name = halogen
            ? language === 'en'
              ? `${halogen.en}carbonyl`
              : `${halogen.zh}甲酰基`
            : language === 'en'
              ? 'halocarbonyl'
              : '卤代羰基'
          return { ok: true, name, sortKey: name }
        }
        case 'ketone': {
          const acyl = nameAcyl(root, parent)
          if (!acyl.ok) return { ok: false, reason: acyl.reason ?? 'acyl' }
          return { ok: true, name: acyl.name, sortKey: acyl.sortKey }
        }
        case 'anhydride': {
          // An anhydride carbonyl C as a substituent is an acyl group
          // (acetyl, benzoyl, ...); used by nameAnhydride.
          const acyl = nameAcyl(root, parent)
          if (!acyl.ok) return { ok: false, reason: acyl.reason ?? 'acyl' }
          return { ok: true, name: acyl.name, sortKey: acyl.sortKey }
        }
        default:
          break
      }
    }
    // Plain carbon branch.
    const radical = radicalNamer(root, parent)
    if (!radical.ok) return { ok: false, reason: radical.reason }
    return { ok: true, name: radical.name, sortKey: radical.sortKey }
  }

  const classify = (root: AtomId, parent: AtomId): Classified => {
    const element = elementOf(root)
    if (!element) return { ok: false, reason: 'unknown atom' }
    if (element === 'O') return oxygenSubstituent(root, parent)
    if (element === 'N') return nitrogenSubstituent(root, parent)
    if (element === 'S') return sulfurSubstituent(root, parent)
    if (isHalogen(element)) {
      const info = HALOGEN_PREFIX[element]
      return { ok: true, name: language === 'en' ? info.en : info.zh, sortKey: info.sortKey }
    }
    if (element === 'C') return carbonSubstituent(root, parent)
    return { ok: false, reason: 'unsupported element' }
  }

  void molecule
  void groupWithHetero
  void buildRadicalBaseName
  return classify
}
