import type { AtomId, MoleculeType } from '../types/molecule'
import type { Language } from '../i18n'
import { getBondBetween } from '../utils/graphUtils'
import {
  buildParentName,
  compareNumberArray,
  elideE,
  formatSubstituents,
  getChainRoot,
  getMultiplier,
  type SubstituentToken,
} from './namingUtils'
import type { PerceivedMolecule, DetectedGroup } from './perception'
import { SUFFIX_CAPABLE_KINDS } from './perception'
import type { GroupKind } from '../model/functionalGroups'
import type { SubstituentClassifier } from './substituents'
import { analyzeStereo, buildCisTransAlias } from './stereo'
import { createRadicalNamer } from './namingUtils'

/**
 * Generalised chain parent namer (IUPAC 2013, P-44).
 *
 * Chain comparison order: principal-group count > chain length >
 * multiple-bond count > double-bond count > substituent count >
 * lowest locant set (P-14). Terminal groups (-COOH, -CHO, -CN, -COOR,
 * -CONH2, -COX) must be path endpoints; ketone / alcohol / amine /
 * sulfonic anchor carbons must lie on the path. Attached -COOH / -CN
 * groups count as suffixes only when the chain has no in-chain
 * principal carbon (citric acid -> propane-1,2,3-tricarboxylic acid).
 */

export interface ChainNamingResult {
  name: string
  type: MoleculeType
  parentKind: 'chain'
  principalGroup?: string
  stereochemistry?: string
  ruleTrace: string[]
  analysis: string[]
  parentAtoms: AtomId[]
  highSchoolVariant?: string
  cisTransAlias?: string
  meso?: boolean
  chain: AtomId[]
}

/** Terminal principal groups: the anchor carbon has a single carbon neighbour. */
const TERMINAL_KINDS: GroupKind[] = [
  'carboxylic-acid',
  'aldehyde',
  'nitrile',
  'ester',
  'amide',
  'acyl-halide',
]

/** Principal group of the molecule (highest priority). */
export const principalGroupOf = (perceived: PerceivedMolecule): DetectedGroup | null => {
  const capable = perceived.groups.filter((g) => SUFFIX_CAPABLE_KINDS.has(g.kind))
  if (capable.length === 0) return null
  return [...capable].sort((a, b) => b.priority - a.priority)[0]
}

/** All simple paths in the carbon skeleton (ring atoms excluded). */
const enumerateCarbonPaths = (perceived: PerceivedMolecule): AtomId[][] => {
  const { adjacency, atomById, ringAtomSet } = perceived
  const carbons = [...atomById.values()]
    .filter((a) => a.element === 'C' && !ringAtomSet.has(a.id))
    .map((a) => a.id)
  const carbonSet = new Set(carbons)
  const paths: AtomId[][] = []

  // Connected components of the carbon skeleton (a forest).
  const components: AtomId[][] = []
  const seen = new Set<AtomId>()
  for (const start of carbons) {
    if (seen.has(start)) continue
    const component: AtomId[] = []
    const stack = [start]
    seen.add(start)
    while (stack.length > 0) {
      const current = stack.pop() as AtomId
      component.push(current)
      for (const n of adjacency.get(current) ?? []) {
        if (carbonSet.has(n.atomId) && !seen.has(n.atomId)) {
          seen.add(n.atomId)
          stack.push(n.atomId)
        }
      }
    }
    components.push(component)
  }

  // For each component, every pair of atoms defines a unique path.
  for (const component of components) {
    for (let i = 0; i < component.length; i += 1) {
      for (let j = i; j < component.length; j += 1) {
        const from = component[i]
        const to = component[j]
        // BFS from `from` to `to`.
        const parent = new Map<AtomId, AtomId | null>()
        const queue = [from]
        parent.set(from, null)
        while (queue.length > 0) {
          const current = queue.shift() as AtomId
          if (current === to) break
          for (const n of adjacency.get(current) ?? []) {
            if (!carbonSet.has(n.atomId) || parent.has(n.atomId)) continue
            parent.set(n.atomId, current)
            queue.push(n.atomId)
          }
        }
        if (!parent.has(to)) continue
        const path: AtomId[] = []
        let cursor: AtomId | null = to
        while (cursor !== null) {
          path.push(cursor)
          cursor = parent.get(cursor) ?? null
        }
        paths.push(path.reverse())
      }
    }
  }
  return paths
}

interface ChainOrientation {
  path: AtomId[]
  doubleLocants: number[]
  tripleLocants: number[]
  mergedLocants: number[]
  suffixLocants: number[]
  suffixInChain: boolean
  substituents: SubstituentToken[]
  substituentLocants: number[]
  substituentSignature: string
  substituentText: string
  /** Branch carbon count per substituent (for the high-school tie-break). */
  branchSizes: number[]
  simplicitySignature: string
}

interface ChainEvaluation {
  path: AtomId[]
  length: number
  suffixCount: number
  suffixInChain: boolean
  doubleCount: number
  tripleCount: number
  multiCount: number
  substituentCount: number
  orientation: ChainOrientation
  reverseOrientation: ChainOrientation | null
}

/** Number of carbon atoms in the branch rooted at `root` (excluding `parent`). */
const branchCarbonCount = (
  perceived: PerceivedMolecule,
  root: AtomId,
  parent: AtomId,
): number => {
  const { adjacency, atomById } = perceived
  let count = 0
  const stack = [root]
  const visited = new Set<AtomId>([parent])
  while (stack.length > 0) {
    const current = stack.pop() as AtomId
    if (visited.has(current)) continue
    visited.add(current)
    if (atomById.get(current)?.element === 'C') count += 1
    for (const n of adjacency.get(current) ?? []) {
      if (!visited.has(n.atomId)) stack.push(n.atomId)
    }
  }
  return count
}

const evaluateChainOrientation = (
  perceived: PerceivedMolecule,
  orientedPath: AtomId[],
  principal: DetectedGroup | null,
  classify: SubstituentClassifier,
  language: Language,
): { ok: true; evaluation: ChainOrientation } | { ok: false; reason: string } => {
  const { adjacency, atomById } = perceived
  const pathSet = new Set(orientedPath)
  const doubleLocants: number[] = []
  const tripleLocants: number[] = []
  const substituents: SubstituentToken[] = []
  const branchSizes: number[] = []

  for (let i = 0; i < orientedPath.length - 1; i += 1) {
    const bond = getBondBetween(adjacency, orientedPath[i], orientedPath[i + 1])
    if (!bond) return { ok: false, reason: 'A bond in the parent chain could not be matched.' }
    if (bond.order === 2) doubleLocants.push(i + 1)
    if (bond.order === 3) tripleLocants.push(i + 1)
  }

  // Suffix locants: positions of the principal-group anchor carbons on the chain.
  const suffixLocants: number[] = []
  let suffixInChain = false
  if (principal) {
    const anchor = principal.anchorC
    if (anchor) {
      const idx = orientedPath.indexOf(anchor)
      if (idx >= 0) {
        suffixLocants.push(idx + 1)
        suffixInChain = true
      }
    }
    // Other groups of the same kind on the chain.
    for (const g of perceived.groups) {
      if (g.kind !== principal.kind || g === principal) continue
      if (!g.anchorC) continue
      const idx = orientedPath.indexOf(g.anchorC)
      if (idx >= 0 && !suffixLocants.includes(idx + 1)) {
        suffixLocants.push(idx + 1)
        suffixInChain = true
      }
    }
    // Attached terminal groups (only when no in-chain principal carbon).
    if (!suffixInChain && TERMINAL_KINDS.includes(principal.kind)) {
      for (const g of perceived.groups) {
        if (g.kind !== principal.kind) continue
        if (!g.anchorC) continue
        const neighbours = adjacency.get(g.anchorC) ?? []
        const hit = neighbours.find((n) => pathSet.has(n.atomId) && atomById.get(n.atomId)?.element === 'C')
        if (hit) {
          const idx = orientedPath.indexOf(hit.atomId)
          if (idx >= 0 && !suffixLocants.includes(idx + 1)) suffixLocants.push(idx + 1)
        }
      }
    }
  }
  suffixLocants.sort((a, b) => a - b)

  // Atoms belonging to any group of the principal kind (the suffix groups):
  // the carbonyl / nitrile carbon, its double-bonded O, the single-bonded
  // heteroatom (acid -OH, ester -OR, amide N), the sulfonic S, the halogen.
  // These are suffixes, not substituents, so neighbours in this set are
  // skipped when collecting branches off the chain.
  const principalAtoms = new Set<AtomId>()
  if (principal) {
    for (const g of perceived.groups) {
      if (g.kind !== principal.kind) continue
      if (g.carbonylC) {
        principalAtoms.add(g.carbonylC)
        // The double-bonded O on the carbonyl carbon (not stored as a field).
        for (const n of adjacency.get(g.carbonylC) ?? []) {
          if (n.bond.order === 2 && atomById.get(n.atomId)?.element === 'O') {
            principalAtoms.add(n.atomId)
          }
        }
      }
      if (g.hetero) principalAtoms.add(g.hetero)
      if (g.alkoxyO) principalAtoms.add(g.alkoxyO)
      if (g.n) principalAtoms.add(g.n)
      if (g.sulfur) principalAtoms.add(g.sulfur)
      if (g.halogen) principalAtoms.add(g.halogen)
      if (g.carbonylC1) principalAtoms.add(g.carbonylC1)
      if (g.carbonylC2) principalAtoms.add(g.carbonylC2)
      if (g.bridgeO) principalAtoms.add(g.bridgeO)
    }
    // On-chain ketone / alcohol / amine / thiol: the =O / -OH / -NH2 / -SH
    // heteroatom attached to a chain atom is part of the suffix group.
    for (const g of perceived.groups) {
      if (g.kind !== principal.kind || !g.anchorC) continue
      if (g.hetero && orientedPath.includes(g.anchorC)) principalAtoms.add(g.hetero)
    }
  }

  for (let i = 0; i < orientedPath.length; i += 1) {
    const atomId = orientedPath[i]
    const previous = i === 0 ? null : orientedPath[i - 1]
    const next = i === orientedPath.length - 1 ? null : orientedPath[i + 1]
    for (const neighbor of adjacency.get(atomId) ?? []) {
      if (pathSet.has(neighbor.atomId)) {
        if (neighbor.atomId !== previous && neighbor.atomId !== next) {
          return { ok: false, reason: 'A ring or cross-connection was detected.' }
        }
        continue
      }
      // Skip atoms claimed by a principal group on this chain (the -COOH /
      // -CHO / -CN carbon itself, its oxygens, the ester -OR, the amide N…).
      if (principalAtoms.has(neighbor.atomId)) continue
      const classified = classify(neighbor.atomId, atomId)
      if (!classified.ok) return { ok: false, reason: classified.reason ?? 'A branch could not be identified.' }
      const branchSize = branchCarbonCount(perceived, neighbor.atomId, atomId)
      substituents.push({ locant: i + 1, name: classified.name, sortKey: classified.sortKey, size: branchSize })
      branchSizes.push(branchSize)
    }
  }

  // Locants are only omitted on a bare chain (no principal group): a
  // substituent on a suffixed parent keeps its locant (2-苯基乙酸, not 苯基乙酸).
  const formatted = formatSubstituents(substituents, language, 'alphabetical', principal ? undefined : orientedPath.length)
  const mergedLocants = [...doubleLocants, ...tripleLocants].sort((a, b) => a - b)
  const simplicitySignature = simplicitySignatureOf(substituents, branchSizes)

  return {
    ok: true,
    evaluation: {
      path: orientedPath,
      doubleLocants,
      tripleLocants,
      mergedLocants,
      suffixLocants,
      suffixInChain,
      substituents,
      substituentLocants: formatted.locants,
      substituentSignature: formatted.signature,
      substituentText: formatted.text,
      branchSizes,
      simplicitySignature,
    },
  }
}

/** Simplicity signature: substituents ordered by (branch carbon count, name). */
const simplicitySignatureOf = (tokens: SubstituentToken[], branchSizes: number[]): string => {
  const entries = tokens.map((t, i) => ({ locant: t.locant, size: branchSizes[i] ?? 0, sortKey: t.sortKey }))
  entries.sort((a, b) => a.locant - b.locant)
  return entries.map((e) => `${e.size}:${e.sortKey}:${e.locant}`).join('|')
}

/** P-14 orientation comparison (IUPAC: alphabetical tie-break). */
const compareOrientation = (a: ChainOrientation, b: ChainOrientation): number => {
  const bySuffix = compareNumberArray(a.suffixLocants, b.suffixLocants)
  if (bySuffix !== 0) return bySuffix
  const byUnsaturation = compareNumberArray(a.mergedLocants, b.mergedLocants)
  if (byUnsaturation !== 0) return byUnsaturation
  const byDouble = compareNumberArray(a.doubleLocants, b.doubleLocants)
  if (byDouble !== 0) return byDouble
  const bySubstituentLocants = compareNumberArray(a.substituentLocants, b.substituentLocants)
  if (bySubstituentLocants !== 0) return bySubstituentLocants
  return a.substituentSignature.localeCompare(b.substituentSignature, 'en')
}

/** Break constitutional ties only: lower locant for Z before E / R before S.
 * Do not order an unspecified configuration, or unlike descriptor classes. */
const compareStereoOrientation = (
  a: ChainOrientation, b: ChainOrientation, perceived: PerceivedMolecule,
): number => {
  const ranks = (orientation: ChainOrientation) => {
    const { path } = orientation
    const stereo = analyzeStereo(path, (id) => path.indexOf(id) + 1, perceived)
    return [
      ...stereo.doubleBonds.map((d) => ({ locant: d.locant, kind: 'alkene', value: d.descriptor === 'Z' ? 0 : 1 })),
      ...stereo.centers.filter((c) => c.specified).map((c) => ({
        locant: c.locant, kind: 'centre', value: c.descriptor === 'R' ? 0 : 1,
      })),
    ].sort((x, y) => x.locant - y.locant)
  }
  const x = ranks(a)
  const y = ranks(b)
  if (x.length !== y.length || x.some((token, i) => token.locant !== y[i].locant || token.kind !== y[i].kind)) {
    return 0
  }
  for (let i = 0; i < x.length; i += 1) {
    if (x[i].value !== y[i].value) return x[i].value - y[i].value
  }
  return 0
}

/** High-school orientation comparison (simple-first tie-break). */
const compareOrientationHighSchool = (a: ChainOrientation, b: ChainOrientation): number => {
  const bySuffix = compareNumberArray(a.suffixLocants, b.suffixLocants)
  if (bySuffix !== 0) return bySuffix
  const byUnsaturation = compareNumberArray(a.mergedLocants, b.mergedLocants)
  if (byUnsaturation !== 0) return byUnsaturation
  const byDouble = compareNumberArray(a.doubleLocants, b.doubleLocants)
  if (byDouble !== 0) return byDouble
  const bySubstituentLocants = compareNumberArray(a.substituentLocants, b.substituentLocants)
  if (bySubstituentLocants !== 0) return bySubstituentLocants
  return a.simplicitySignature.localeCompare(b.simplicitySignature, 'en')
}

const compareChain = (a: ChainEvaluation, b: ChainEvaluation): number => {
  // IUPAC 2013 (P-44): principal count > length > multiCount > doubleCount >
  // substituent count > P-14 orientation.
  if (a.suffixCount !== b.suffixCount) return a.suffixCount > b.suffixCount ? -1 : 1
  if (a.length !== b.length) return a.length > b.length ? -1 : 1
  if (a.multiCount !== b.multiCount) return a.multiCount > b.multiCount ? -1 : 1
  if (a.doubleCount !== b.doubleCount) return a.doubleCount > b.doubleCount ? -1 : 1
  if (a.substituentCount !== b.substituentCount) return a.substituentCount > b.substituentCount ? -1 : 1
  const byUnsaturationLocants = compareNumberArray(a.orientation.mergedLocants, b.orientation.mergedLocants)
  if (byUnsaturationLocants !== 0) return byUnsaturationLocants
  const byDoubleLocants = compareNumberArray(a.orientation.doubleLocants, b.orientation.doubleLocants)
  if (byDoubleLocants !== 0) return byDoubleLocants
  const bySubstituentLocants = compareNumberArray(a.orientation.substituentLocants, b.orientation.substituentLocants)
  if (bySubstituentLocants !== 0) return bySubstituentLocants
  return a.orientation.substituentSignature.localeCompare(b.orientation.substituentSignature, 'en')
}

/** Unsaturation infix, e.g. '-2-en', '-1-en-4-yn', '' (English). */
const unsaturationInfixEn = (doubleLocants: number[], tripleLocants: number[]): string => {
  // The infix keeps its trailing "e" (the full hydride name, e.g. prop-2-ene);
  // each suffix case applies elideE to drop it before a vowel-starting suffix
  // (prop-2-enoic acid) and keep it before a consonant (prop-2-enenitrile).
  if (doubleLocants.length === 0 && tripleLocants.length === 0) return ''
  if (doubleLocants.length > 0 && tripleLocants.length === 0) {
    return doubleLocants.length === 1 ? `-${doubleLocants[0]}-ene` : `-${doubleLocants.join(',')}-${getMultiplier(doubleLocants.length, 'en')}ene`
  }
  if (doubleLocants.length === 0) {
    return tripleLocants.length === 1 ? `-${tripleLocants[0]}-yne` : `-${tripleLocants.join(',')}-${getMultiplier(tripleLocants.length, 'en')}yne`
  }
  const enPart = doubleLocants.length === 1 ? 'ene' : `${getMultiplier(doubleLocants.length, 'en')}ene`
  const ynPart = tripleLocants.length === 1 ? 'yne' : `${getMultiplier(tripleLocants.length, 'en')}yne`
  return `-${doubleLocants.join(',')}-${enPart}-${tripleLocants.join(',')}-${ynPart}`
}

/** Unsaturation infix, e.g. '-2-烯', '-1-烯-4-炔', '' (Chinese). */
const unsaturationInfixZh = (doubleLocants: number[], tripleLocants: number[]): string => {
  if (doubleLocants.length === 0 && tripleLocants.length === 0) return ''
  if (doubleLocants.length > 0 && tripleLocants.length === 0) {
    return `-${doubleLocants.join(',')}-${getMultiplier(doubleLocants.length, 'zh')}烯`
  }
  if (doubleLocants.length === 0) {
    return `-${tripleLocants.join(',')}-${getMultiplier(tripleLocants.length, 'zh')}炔`
  }
  return `-${doubleLocants.join(',')}-${getMultiplier(doubleLocants.length, 'zh')}烯-${tripleLocants.join(',')}-${getMultiplier(tripleLocants.length, 'zh')}炔`
}

/** Ester parts: the alkoxy part (with multiplier) and the acid part. */
const esterParts = (
  evaluation: ChainEvaluation,
  principal: DetectedGroup,
  perceived: PerceivedMolecule,
  language: Language,
): { alkoxyPart: string; acidPart: string } | null => {
  const alkoxy = esterAlkoxyName(principal, perceived, language)
  if (!alkoxy) return null
  const { orientation } = evaluation
  const length = evaluation.length
  const root = getChainRoot(length, language)
  const suffixLocants = orientation.suffixLocants
  const count = suffixLocants.length
  const inChain = orientation.suffixInChain
  const mult = getMultiplier(count, language)
  const ends = count === 2 && suffixLocants[0] === 1 && suffixLocants[1] === length
  const alkoxyPart = count === 1 ? alkoxy : `${mult}${alkoxy}`
  if (language === 'en') {
    const unsat = unsaturationInfixEn(orientation.doubleLocants, orientation.tripleLocants)
    const hasUnsat = orientation.doubleLocants.length + orientation.tripleLocants.length > 0
    const base = hasUnsat ? `${root}${unsat}` : `${root}ane`
    let acidPart: string
    if (inChain) {
      if (count === 1) acidPart = `${elideE(base, 'oate')}oate`
      else if (ends) acidPart = `${base}dioate`
      else acidPart = `${base}-${suffixLocants.join(',')}-${mult}oate`
    } else {
      if (count === 1) acidPart = `${base}carboxylate`
      else if (ends) acidPart = `${base}dicarboxylate`
      else acidPart = `${base}-${suffixLocants.join(',')}-${mult}carboxylate`
    }
    return { alkoxyPart, acidPart }
  }
  const unsat = unsaturationInfixZh(orientation.doubleLocants, orientation.tripleLocants)
  const base = `${root}${unsat}`
  // Chinese ester: the alkoxy radical loses its 基 (乙基 -> 乙): 乙酸乙酯.
  const alkoxyZh = alkoxyPart.endsWith('基') ? alkoxyPart.slice(0, -1) : alkoxyPart
  let acidPart: string
  if (inChain) {
    if (count === 1) acidPart = `${base}酸`
    else if (ends) acidPart = `${base}二酸`
    else acidPart = `${base}-${suffixLocants.join(',')}-${mult}酸`
  } else {
    if (count === 1) acidPart = `${base}甲酸`
    else if (ends) acidPart = `${base}二甲酸`
    else acidPart = `${base}-${suffixLocants.join(',')}-${mult}甲酸`
  }
  return { alkoxyPart: alkoxyZh, acidPart }
}

/** Parent name (without substituents / stereo) for a chain with a suffix. */
const buildSuffixParentName = (
  evaluation: ChainEvaluation,
  principal: DetectedGroup,
  perceived: PerceivedMolecule,
  language: Language,
): string | null => {
  const { orientation } = evaluation
  const length = evaluation.length
  const root = getChainRoot(length, language)
  const suffixLocants = orientation.suffixLocants
  const count = suffixLocants.length
  const inChain = orientation.suffixInChain

  if (language === 'en') {
    const unsat = unsaturationInfixEn(orientation.doubleLocants, orientation.tripleLocants)
    const hasUnsat = orientation.doubleLocants.length + orientation.tripleLocants.length > 0
    const base = hasUnsat ? `${root}${unsat}` : `${root}ane`
    switch (principal.kind) {
      case 'carboxylic-acid': {
        if (inChain) {
          if (count === 1) {
            // Phenylacetic acid is the retained parent name: a phenyl on the
            // 2-carbon acid is named 2-phenylacetic acid, not
            // 2-phenylethanoic acid (the plain acid stays ethanoic acid, with
            // 'acetic acid' as its retained name).
            if (length === 2 && orientation.substituents.some((t) => t.sortKey === 'phenyl')) {
              return 'acetic acid'
            }
            return `${elideE(base, 'oic')}oic acid`
          }
          if (count === 2 && suffixLocants[0] === 1 && suffixLocants[1] === length) return `${base}dioic acid`
          return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}oic acid`
        }
        if (count === 1) return `${base}carboxylic acid`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}carboxylic acid`
      }
      case 'aldehyde': {
        if (inChain) {
          if (count === 1) return `${elideE(base, 'al')}al`
          return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}al`
        }
        if (count === 1) return `${base}carbaldehyde`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}carbaldehyde`
      }
      case 'nitrile': {
        if (inChain) {
          if (count === 1) return `${base}nitrile`
          return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}nitrile`
        }
        if (count === 1) return `${base}carbonitrile`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}carbonitrile`
      }
      case 'amide': {
        if (inChain) {
          if (count === 1) return `${elideE(base, 'amide')}amide`
          return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}amide`
        }
        if (count === 1) return `${base}carboxamide`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}carboxamide`
      }
      case 'acyl-halide': {
        const halideEn: Record<string, string> = { Cl: 'chloride', Br: 'bromide', F: 'fluoride', I: 'iodide' }
        const h = principal.halogen ? perceived.atomById.get(principal.halogen)?.element ?? 'Cl' : 'Cl'
        const halide = halideEn[h] ?? 'chloride'
        if (inChain) {
          if (count === 1) return `${elideE(base, 'oyl')}oyl ${halide}`
          if (count === 2 && suffixLocants[0] === 1 && suffixLocants[1] === length) return `${base}dioyl di${halide}`
          return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}oyl di${halide}`
        }
        if (count === 1) return `${base}carbonyl ${halide}`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'en')}carbonyl di${halide}`
      }
      case 'ester': {
        const parts = esterParts(evaluation, principal, perceived, language)
        if (!parts) return null
        return language === 'en' ? `${parts.alkoxyPart} ${parts.acidPart}` : `${parts.acidPart}${parts.alkoxyPart}酯`
      }
      case 'ketone': {
        const word = count === 1 ? 'one' : `${getMultiplier(count, 'en')}one`
        const trimmed = elideE(base, word)
        return `${trimmed}-${suffixLocants.join(',')}-${word}`
      }
      case 'alcohol': {
        const word = count === 1 ? 'ol' : `${getMultiplier(count, 'en')}ol`
        const trimmed = elideE(base, word)
        return `${trimmed}-${suffixLocants.join(',')}-${word}`
      }
      case 'amine': {
        const word = count === 1 ? 'amine' : `${getMultiplier(count, 'en')}amine`
        const trimmed = elideE(base, word)
        return `${trimmed}-${suffixLocants.join(',')}-${word}`
      }
      case 'thiol': {
        const word = count === 1 ? 'thiol' : `${getMultiplier(count, 'en')}thiol`
        const trimmed = elideE(base, word)
        return `${trimmed}-${suffixLocants.join(',')}-${word}`
      }
      case 'sulfonic-acid': {
        const word = count === 1 ? 'sulfonic acid' : `${getMultiplier(count, 'en')}sulfonic acid`
        const trimmed = elideE(base, word)
        return `${trimmed}-${suffixLocants.join(',')}-${word}`
      }
      default:
        return buildParentName(length, orientation.doubleLocants, orientation.tripleLocants, 'en')
    }
  }

  // Chinese.
  const unsat = unsaturationInfixZh(orientation.doubleLocants, orientation.tripleLocants)
  const base = `${root}${unsat}`
  switch (principal.kind) {
    case 'carboxylic-acid': {
      if (inChain) {
        if (count === 1) return `${base}酸`
        if (count === 2 && suffixLocants[0] === 1 && suffixLocants[1] === length) return `${base}二酸`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}酸`
      }
      if (count === 1) return `${base}甲酸`
      return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}甲酸`
    }
    case 'aldehyde': {
      if (inChain) {
        if (count === 1) return `${base}醛`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}醛`
      }
      if (count === 1) return `${base}甲醛`
      return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}甲醛`
    }
    case 'nitrile': {
      if (inChain) {
        if (count === 1) return `${base}腈`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}腈`
      }
      if (count === 1) return `${base}甲腈`
      return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}甲腈`
    }
    case 'amide': {
      if (inChain) {
        if (count === 1) return `${base}酰胺`
        return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}酰胺`
      }
      if (count === 1) return `${base}甲酰胺`
      return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}甲酰胺`
    }
    case 'acyl-halide': {
      const halideZh: Record<string, string> = { Cl: '氯', Br: '溴', F: '氟', I: '碘' }
      const h = principal.halogen ? perceived.atomById.get(principal.halogen)?.element ?? 'Cl' : 'Cl'
      if (inChain) {
        if (count === 1) return `${base}酰${halideZh[h] ?? '氯'}`
        return `${base}-${suffixLocants.join(',')}-二酰二${halideZh[h] ?? '氯'}`
      }
      if (count === 1) return `${base}甲酰${halideZh[h] ?? '氯'}`
      return `${base}-${suffixLocants.join(',')}-${getMultiplier(count, 'zh')}甲酰二${halideZh[h] ?? '氯'}`
    }
    case 'ester': {
      const parts = esterParts(evaluation, principal, perceived, language)
      if (!parts) return null
      return `${parts.acidPart}${parts.alkoxyPart}酯`
    }
    case 'ketone': {
      const word = count === 1 ? '酮' : `${getMultiplier(count, 'zh')}酮`
      // Saturated mono-ketone with no substituents: locant first (2-丁酮).
      // With substituents the parent is root-first so the prefix can lead
      // (2-乙烯基己-1-醇); with unsaturation the locant follows the root.
      if (
        count === 1 &&
        orientation.doubleLocants.length === 0 &&
        orientation.tripleLocants.length === 0 &&
        orientation.substituents.length === 0
      ) {
        return `${suffixLocants[0]}-${base}${word}`
      }
      return `${base}-${suffixLocants.join(',')}-${word}`
    }
    case 'alcohol': {
      const word = count === 1 ? '醇' : `${getMultiplier(count, 'zh')}醇`
      if (
        count === 1 &&
        orientation.doubleLocants.length === 0 &&
        orientation.tripleLocants.length === 0 &&
        orientation.substituents.length === 0
      ) {
        return `${suffixLocants[0]}-${base}${word}`
      }
      return `${base}-${suffixLocants.join(',')}-${word}`
    }
    case 'amine': {
      const word = count === 1 ? '胺' : `${getMultiplier(count, 'zh')}胺`
      if (
        count === 1 &&
        orientation.doubleLocants.length === 0 &&
        orientation.tripleLocants.length === 0 &&
        orientation.substituents.length === 0
      ) {
        return `${suffixLocants[0]}-${base}${word}`
      }
      return `${base}-${suffixLocants.join(',')}-${word}`
    }
    case 'thiol': {
      const word = count === 1 ? '硫醇' : `${getMultiplier(count, 'zh')}硫醇`
      if (
        count === 1 &&
        orientation.doubleLocants.length === 0 &&
        orientation.tripleLocants.length === 0 &&
        orientation.substituents.length === 0
      ) {
        return `${suffixLocants[0]}-${base}${word}`
      }
      return `${base}-${suffixLocants.join(',')}-${word}`
    }
    case 'sulfonic-acid': {
      const word = count === 1 ? '磺酸' : `${getMultiplier(count, 'zh')}磺酸`
      return `${base}-${suffixLocants.join(',')}-${word}`
    }
    default:
      return buildParentName(length, orientation.doubleLocants, orientation.tripleLocants, 'zh')
  }
}

/** Alkyl name of an ester's alkoxy chain (e.g. methyl, ethyl). */
const esterAlkoxyName = (principal: DetectedGroup, perceived: PerceivedMolecule, language: Language): string | null => {
  if (!principal.alkoxyC || !principal.alkoxyO) return null
  const namer = createRadicalNamer(perceived.adjacency, language)
  const result = namer(principal.alkoxyC, principal.alkoxyO)
  return result.ok ? result.name : null
}

/** N-substituent prefix for an amide / amine principal group, e.g. 'N-methyl-'. */
const nSubstituentPrefix = (
  principal: DetectedGroup,
  perceived: PerceivedMolecule,
  language: Language,
): string => {
  if (!principal.n || !principal.nRoots || principal.nRoots.length === 0) return ''
  const namer = createRadicalNamer(perceived.adjacency, language)
  const names: string[] = []
  for (const root of principal.nRoots) {
    const result = namer(root, principal.n)
    if (!result.ok) return ''
    names.push(result.name)
  }
  names.sort((a, b) => a.localeCompare(b, 'en'))
  // No trailing hyphen: the prefix joins directly to the parent name
  // (N-methylethanamide, N-甲基乙酰胺; N,N-dimethylaniline, N,N-二甲基苯胺).
  if (names.length === 1) return `N-${names[0]}`
  const mult = getMultiplier(names.length, language)
  // Same name repeated: N,N-dimethyl ; different names: N-ethyl-N-methyl.
  const unique = [...new Set(names)]
  if (unique.length === 1) {
    const ns = Array(names.length).fill('N').join(',')
    return `${ns}-${mult}${names[0]}`
  }
  return names.map((n) => `N-${n}`).join('-')
}

export const nameChainParent = (
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
): ChainNamingResult | null => {
  const principal = principalGroupOf(perceived)
  const paths = enumerateCarbonPaths(perceived)
  if (paths.length === 0) return null

  let best: ChainEvaluation | null = null
  let failureReason = ''

  for (const path of paths) {
    const forward = evaluateChainOrientation(perceived, path, principal, classify, language)
    if (!forward.ok) {
      failureReason = forward.reason
      continue
    }
    let reverse: ChainOrientation | null = null
    if (path.length > 1) {
      const backward = evaluateChainOrientation(perceived, [...path].reverse(), principal, classify, language)
      if (backward.ok) reverse = backward.evaluation
    }
    const constitutionalOrder = reverse ? compareOrientation(reverse, forward.evaluation) : 0
    const orientation = reverse &&
      (constitutionalOrder || compareStereoOrientation(reverse, forward.evaluation, perceived)) < 0
      ? reverse
      : forward.evaluation
    const evaluation: ChainEvaluation = {
      path: orientation.path,
      length: orientation.path.length,
      suffixCount: orientation.suffixLocants.length,
      suffixInChain: orientation.suffixInChain,
      doubleCount: orientation.doubleLocants.length,
      tripleCount: orientation.tripleLocants.length,
      multiCount: orientation.doubleLocants.length + orientation.tripleLocants.length,
      substituentCount: orientation.substituents.length,
      orientation,
      reverseOrientation: reverse ? (reverse === orientation ? forward.evaluation : reverse) : null,
    }
    if (!best || compareChain(evaluation, best) < 0) best = evaluation
  }

  if (!best) {
    void failureReason
    return null
  }

  const { orientation } = best
  const locantOf = (atomId: AtomId): number => orientation.path.indexOf(atomId) + 1
  const stereo = analyzeStereo(orientation.path, locantOf, perceived)

  let parentName: string | null
  let principalGroup: string | undefined
  if (principal) {
    parentName = buildSuffixParentName(best, principal, perceived, language)
    principalGroup = principal.kind
    if (!parentName) return null
  } else {
    parentName = buildParentName(best.length, orientation.doubleLocants, orientation.tripleLocants, language)
  }

  const nPrefix = principal ? nSubstituentPrefix(principal, perceived, language) : ''
  const subText = orientation.substituentText

  // Ester (English): the alkoxy part leads, then substituents, then the acid part.
  // Ester (Chinese): substituents, then the acid part, then the alkoxy part + 酯.
  let name: string
  if (principal?.kind === 'ester') {
    const parts = esterParts(best, principal, perceived, language)
    if (!parts) return null
    if (language === 'en') {
      const parentStartsWithLocant = /^\d/.test(parts.acidPart)
      name = `${stereo.prefix}${nPrefix}${parts.alkoxyPart} ${subText.length > 0 ? `${subText}${parentStartsWithLocant ? '-' : ''}` : ''}${parts.acidPart}`
    } else {
      const parentStartsWithLocant = /^\d/.test(parts.acidPart)
      name = `${stereo.prefix}${nPrefix}${subText.length > 0 ? `${subText}${parentStartsWithLocant ? '-' : ''}` : ''}${parts.acidPart}${parts.alkoxyPart}酯`
    }
  } else {
    const parentStartsWithLocant = /^\d/.test(parentName)
    name = `${stereo.prefix}${nPrefix}${subText.length > 0 ? `${subText}${parentStartsWithLocant ? '-' : ''}` : ''}${parentName}`
  }

  // High-school variant (simple-first numbering): only when the reverse
  // orientation wins under the simplicity tie-break.
  let highSchoolVariant: string | undefined
  if (best.reverseOrientation) {
    const reverse = best.reverseOrientation
    if (compareOrientationHighSchool(reverse, orientation) < 0 && compareOrientation(reverse, orientation) !== 0) {
      const reverseEvaluation: ChainEvaluation = { ...best, orientation: reverse, path: reverse.path }
      let reverseParent: string | null
      if (principal) {
        reverseParent = buildSuffixParentName(reverseEvaluation, principal, perceived, language)
        if (!reverseParent) reverseParent = parentName
      } else {
        reverseParent = buildParentName(best.length, reverse.doubleLocants, reverse.tripleLocants, language)
      }
      const reverseStereo = analyzeStereo(reverse.path, (atomId: AtomId) => reverse.path.indexOf(atomId) + 1, perceived)
      // High-school order: smallest substituent first (甲乙丙丁), not alphabetical.
      // (Same locant-omission rule as above: only on a bare chain.)
      const reverseSubText = formatSubstituents(reverse.substituents, language, 'size', principal ? undefined : reverse.path.length).text
      if (principal?.kind === 'ester') {
        const parts = esterParts(reverseEvaluation, principal, perceived, language)
        if (parts) {
          if (language === 'en') {
            const startsWithLocant = /^\d/.test(parts.acidPart)
            highSchoolVariant = `${reverseStereo.prefix}${nPrefix}${parts.alkoxyPart} ${reverseSubText.length > 0 ? `${reverseSubText}${startsWithLocant ? '-' : ''}` : ''}${parts.acidPart}`
          } else {
            const startsWithLocant = /^\d/.test(parts.acidPart)
            highSchoolVariant = `${reverseStereo.prefix}${nPrefix}${reverseSubText.length > 0 ? `${reverseSubText}${startsWithLocant ? '-' : ''}` : ''}${parts.acidPart}${parts.alkoxyPart}酯`
          }
        }
      } else {
        const startsWithLocant = /^\d/.test(reverseParent)
        highSchoolVariant = `${reverseStereo.prefix}${nPrefix}${reverseSubText.length > 0 ? `${reverseSubText}${startsWithLocant ? '-' : ''}` : ''}${reverseParent}`
      }
      if (highSchoolVariant === name) highSchoolVariant = undefined
    }
  }

  const moleculeType: MoleculeType =
    orientation.doubleLocants.length > 0 && orientation.tripleLocants.length > 0
      ? 'enyne'
      : orientation.doubleLocants.length > 0
        ? 'alkene'
        : orientation.tripleLocants.length > 0
          ? 'alkyne'
          : principal?.kind === 'carboxylic-acid'
            ? 'carboxylic-acid'
            : principal?.kind === 'alcohol'
              ? 'alcohol'
              : principal?.kind === 'aldehyde'
                ? 'aldehyde'
                : principal?.kind === 'ketone'
                  ? 'ketone'
                  : principal?.kind === 'ester'
                    ? 'ester'
                    : principal?.kind === 'amide'
                      ? 'amide'
                      : principal?.kind === 'nitrile'
                        ? 'nitrile'
                        : principal?.kind === 'amine'
                          ? 'amine'
                          : 'alkane'

  const ruleTrace: string[] = [
    language === 'en'
      ? `Chain parent: ${best.length} carbons${principal ? `, principal group ${principal.kind}` : ''}`
      : `链母体：${best.length} 个碳${principal ? `，主官能团 ${principal.kind}` : ''}`,
    language === 'en'
      ? `P-44: principal count ${best.suffixCount} > length ${best.length} > multiple bonds ${best.multiCount}`
      : `P-44：主官能团个数 ${best.suffixCount} > 链长 ${best.length} > 多重键数 ${best.multiCount}`,
  ]

  return {
    name,
    type: moleculeType,
    parentKind: 'chain',
    principalGroup,
    stereochemistry: stereo.prefix,
    ruleTrace,
    analysis: [
      language === 'en' ? `Parent chain: ${best.length} carbons` : `主链：${best.length} 个碳`,
      language === 'en'
        ? `Double bonds: ${orientation.doubleLocants.length}; triple bonds: ${orientation.tripleLocants.length}`
        : `双键：${orientation.doubleLocants.length}；三键：${orientation.tripleLocants.length}`,
      language === 'en' ? `Substituents: ${orientation.substituents.length}` : `取代基：${orientation.substituents.length} 个`,
    ],
    parentAtoms: orientation.path,
    highSchoolVariant,
    cisTransAlias: buildCisTransAlias(name, stereo.prefix, stereo.cisTransAlias, language),
    meso: stereo.meso,
    chain: orientation.path,
  }
}
