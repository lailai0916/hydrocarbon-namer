import type { AtomId, Molecule, MoleculeType } from '../types/molecule'
import type { Language } from '../i18n'
import { buildAdjacency, enumerateAllSimplePathsInTree, getBondBetween } from '../utils/graphUtils'
import {
  buildParentName,
  compareNumberArray,
  createRadicalNamer,
  formatSubstituents,
  type RadicalResult,
  type SubstituentToken,
} from './namingUtils'
import { perceive, type PerceivedMolecule } from './perception'
import { namePhane } from './phaneNamer'
import { createSubstituentNamer } from './substituents'
import { nameChainParent, principalGroupOf } from './chainNamer'
import { nameRingParent } from './ringNamer'
import { lookupRetainedName, isUrea } from './retainedNames'

/**
 * Naming engine.
 *
 * `nameHydrocarbon` is the original chain-hydrocarbon namer, kept as a
 * compatibility path: pure acyclic hydrocarbons still go through it, and
 * the regression golden tests lock its outputs. Its chain comparison now
 * follows IUPAC 2013 (P-44): chain length BEFORE multiple-bond count.
 *
 * `nameMolecule` (general pipeline) lives at the bottom of this file and
 * handles functional groups, rings, heterocycles and stereochemistry.
 */

export interface NamingResult {
  supported: boolean
  name: string
  type: MoleculeType | '-'
  analysis: string[]
  reason?: string
  /** Principal functional group, e.g. 'carboxylic-acid'. */
  principalGroup?: string
  /** Parent kind: 'chain' | 'ring' | 'benzene' | 'fused' | 'spiro' | 'bridged' | 'heterocycle' | 'retained'. */
  parentKind?: string
  /** Stereo prefix + descriptors, e.g. '(2R,3S)-'. */
  stereochemistry?: string
  /** Retained/common name, when the structure matches the retained table. */
  retainedName?: string
  /** Rule trace (decision trace): which rules decided the name. */
  ruleTrace?: string[]
  /** The high-school-rule (CCS 1980) name, when it differs from the current-rule name. */
  highSchoolVariant?: string
  /** cis/trans alias for display, e.g. '顺-2-丁烯'. */
  cisTransAlias?: string
  meso?: boolean
}

interface OrientationEvaluation {
  path: AtomId[]
  doubleLocants: number[]
  tripleLocants: number[]
  mergedLocants: number[]
  substituents: SubstituentToken[]
  substituentLocants: number[]
  substituentSignature: string
  substituentText: string
}

interface ChainEvaluation {
  path: AtomId[]
  length: number
  doubleCount: number
  tripleCount: number
  multiCount: number
  substituentCount: number
  orientation: OrientationEvaluation
}

const getMoleculeType = (doubleCount: number, tripleCount: number): MoleculeType => {
  if (doubleCount > 0 && tripleCount > 0) {
    return 'enyne'
  }
  if (doubleCount > 0) {
    return 'alkene'
  }
  if (tripleCount > 0) {
    return 'alkyne'
  }
  return 'alkane'
}

const evaluateOrientation = (
  adjacency: ReturnType<typeof buildAdjacency>,
  orientedPath: AtomId[],
  nameRadical: (root: AtomId, parent: AtomId) => RadicalResult,
  language: Language,
): { ok: true; evaluation: OrientationEvaluation } | { ok: false; reason: string } => {
  const text =
    language === 'en'
      ? {
          unmatchedMainBond: 'A bond in the parent chain could not be matched.',
          branch: 'The branch structure could not be identified.',
          cyclic: 'A ring or cross-connection was detected; only acyclic hydrocarbons are currently supported.',
        }
      : {
          unmatchedMainBond: '结构中存在无法匹配的主链键。',
          branch: '无法识别支链结构。',
          cyclic: '检测到环或交叉连接，当前版本仅支持链状烃。',
        }
  const pathSet = new Set(orientedPath)
  const doubleLocants: number[] = []
  const tripleLocants: number[] = []
  const substituents: SubstituentToken[] = []

  for (let i = 0; i < orientedPath.length - 1; i += 1) {
    const bond = getBondBetween(adjacency, orientedPath[i], orientedPath[i + 1])
    if (!bond) {
      return { ok: false, reason: text.unmatchedMainBond }
    }
    if (bond.order === 2) doubleLocants.push(i + 1)
    if (bond.order === 3) tripleLocants.push(i + 1)
  }

  for (let i = 0; i < orientedPath.length; i += 1) {
    const atomId = orientedPath[i]
    const previous = i === 0 ? null : orientedPath[i - 1]
    const next = i === orientedPath.length - 1 ? null : orientedPath[i + 1]

    for (const neighbor of adjacency.get(atomId) ?? []) {
      if (!pathSet.has(neighbor.atomId)) {
        const radical = nameRadical(neighbor.atomId, atomId)
        if (!radical.ok) {
          return { ok: false, reason: radical.reason ?? text.branch }
        }
        substituents.push({ locant: i + 1, name: radical.name, sortKey: radical.sortKey })
        continue
      }
      if (neighbor.atomId !== previous && neighbor.atomId !== next) {
        return { ok: false, reason: text.cyclic }
      }
    }
  }

  const formattedSubstituent = formatSubstituents(substituents, language)
  const mergedLocants = [...doubleLocants, ...tripleLocants].sort((left, right) => left - right)

  return {
    ok: true,
    evaluation: {
      path: orientedPath,
      doubleLocants,
      tripleLocants,
      mergedLocants,
      substituents,
      substituentLocants: formattedSubstituent.locants,
      substituentSignature: formattedSubstituent.signature,
      substituentText: formattedSubstituent.text,
    },
  }
}

const compareOrientation = (a: OrientationEvaluation, b: OrientationEvaluation): number => {
  const byUnsaturation = compareNumberArray(a.mergedLocants, b.mergedLocants)
  if (byUnsaturation !== 0) return byUnsaturation
  const byDouble = compareNumberArray(a.doubleLocants, b.doubleLocants)
  if (byDouble !== 0) return byDouble
  const bySubstituentLocants = compareNumberArray(a.substituentLocants, b.substituentLocants)
  if (bySubstituentLocants !== 0) return bySubstituentLocants
  return a.substituentSignature.localeCompare(b.substituentSignature, 'en')
}

const compareChain = (a: ChainEvaluation, b: ChainEvaluation): number => {
  // IUPAC 2013 (P-44): chain length BEFORE multiple-bond count.
  if (a.length !== b.length) {
    return a.length > b.length ? -1 : 1
  }
  if (a.multiCount !== b.multiCount) {
    return a.multiCount > b.multiCount ? -1 : 1
  }
  if (a.doubleCount !== b.doubleCount) {
    return a.doubleCount > b.doubleCount ? -1 : 1
  }
  const byUnsaturationLocants = compareNumberArray(a.orientation.mergedLocants, b.orientation.mergedLocants)
  if (byUnsaturationLocants !== 0) return byUnsaturationLocants
  const byDoubleLocants = compareNumberArray(a.orientation.doubleLocants, b.orientation.doubleLocants)
  if (byDoubleLocants !== 0) return byDoubleLocants
  if (a.substituentCount !== b.substituentCount) {
    return a.substituentCount > b.substituentCount ? -1 : 1
  }
  const bySubstituentLocants = compareNumberArray(a.orientation.substituentLocants, b.orientation.substituentLocants)
  if (bySubstituentLocants !== 0) return bySubstituentLocants
  return a.orientation.substituentSignature.localeCompare(b.orientation.substituentSignature, 'en')
}

const pickBestOrientation = (
  adjacency: ReturnType<typeof buildAdjacency>,
  path: AtomId[],
  nameRadical: (root: AtomId, parent: AtomId) => RadicalResult,
  language: Language,
): { ok: true; evaluation: OrientationEvaluation } | { ok: false; reason: string } => {
  const forward = evaluateOrientation(adjacency, path, nameRadical, language)
  const reversedPath = [...path].reverse()
  if (path.length === 1) {
    return forward
  }
  const backward = evaluateOrientation(adjacency, reversedPath, nameRadical, language)
  if (forward.ok && backward.ok) {
    return compareOrientation(forward.evaluation, backward.evaluation) <= 0 ? forward : backward
  }
  if (forward.ok) return forward
  if (backward.ok) return backward
  return { ok: false, reason: forward.reason }
}

export const nameHydrocarbon = (molecule: Molecule, language: Language = 'en'): NamingResult => {
  const text =
    language === 'en'
      ? {
          drawFirst: 'Draw a structure first.',
          noParent: 'The parent chain could not be determined.',
          chainLength: (count: number) => `Parent-chain length: ${count} carbon ${count === 1 ? 'atom' : 'atoms'}`,
          bonds: (doubleCount: number, tripleCount: number) =>
            `Double bonds: ${doubleCount}; triple bonds: ${tripleCount}`,
          locants: (value: string) => `Multiple-bond locants: ${value}`,
          branches: (count: number) => `Substituents: ${count}`,
          none: 'none',
        }
      : {
          drawFirst: '请先绘制结构。',
          noParent: '无法确定主链。',
          chainLength: (count: number) => `主链长度：${count} 个碳`,
          bonds: (doubleCount: number, tripleCount: number) => `双键数量：${doubleCount}，三键数量：${tripleCount}`,
          locants: (value: string) => `重键定位：${value}`,
          branches: (count: number) => `支链数量：${count}`,
          none: '无',
        }
  if (molecule.atoms.length === 0) {
    return { supported: false, name: '-', type: '-', analysis: [], reason: text.drawFirst }
  }

  const adjacency = buildAdjacency(molecule)
  const paths = enumerateAllSimplePathsInTree(molecule)
  const nameRadical = createRadicalNamer(adjacency, language)

  let bestChain: ChainEvaluation | null = null
  let failureReason = text.noParent

  for (const path of paths) {
    const orientation = pickBestOrientation(adjacency, path, nameRadical, language)
    if (!orientation.ok) {
      failureReason = orientation.reason
      continue
    }
    const chainEvaluation: ChainEvaluation = {
      path: orientation.evaluation.path,
      length: orientation.evaluation.path.length,
      doubleCount: orientation.evaluation.doubleLocants.length,
      tripleCount: orientation.evaluation.tripleLocants.length,
      multiCount: orientation.evaluation.doubleLocants.length + orientation.evaluation.tripleLocants.length,
      substituentCount: orientation.evaluation.substituents.length,
      orientation: orientation.evaluation,
    }
    if (!bestChain || compareChain(chainEvaluation, bestChain) < 0) {
      bestChain = chainEvaluation
    }
  }

  if (!bestChain) {
    return { supported: false, name: '-', type: '-', analysis: [], reason: failureReason }
  }

  const parentName = buildParentName(
    bestChain.length,
    bestChain.orientation.doubleLocants,
    bestChain.orientation.tripleLocants,
    language,
  )
  const parentStartsWithLocant = /^\d/.test(parentName)
  const fullName =
    bestChain.orientation.substituentText.length > 0
      ? `${bestChain.orientation.substituentText}${parentStartsWithLocant ? '-' : ''}${parentName}`
      : parentName
  const moleculeType = getMoleculeType(bestChain.doubleCount, bestChain.tripleCount)
  const analysis: string[] = [
    text.chainLength(bestChain.length),
    text.bonds(bestChain.doubleCount, bestChain.tripleCount),
    text.locants(
      bestChain.orientation.mergedLocants.length > 0 ? bestChain.orientation.mergedLocants.join(',') : text.none,
    ),
    text.branches(bestChain.substituentCount),
  ]

  return { supported: true, name: fullName, type: moleculeType, analysis }
}

/* ------------------------------------------------------------------ */
/* General pipeline: nameMolecule                                      */
/* ------------------------------------------------------------------ */

/** Is the principal group on (or attached to) a ring atom? */
const principalGroupOnRing = (perceived: ReturnType<typeof perceive>): boolean => {
  const principal = principalGroupOf(perceived)
  if (!principal?.anchorC) return false
  if (perceived.ringAtomSet.has(principal.anchorC)) return true
  const neighbours = perceived.adjacency.get(principal.anchorC) ?? []
  return neighbours.some((n) => perceived.ringAtomSet.has(n.atomId))
}

/** Convert an acyl name to the corresponding acid name (acetic anhydride). */
const acylToAcidName = (acylName: string, language: Language): string | null => {
  if (language === 'en') {
    if (acylName === 'acetyl') return 'acetic'
    if (acylName === 'formyl') return 'formic'
    if (acylName === 'benzoyl') return 'benzoic'
    if (acylName.endsWith('oyl')) return `${acylName.slice(0, -3)}oic`
    return null
  }
  if (acylName.endsWith('酰基')) return `${acylName.slice(0, -2)}酸`
  return null
}

/** Anhydride naming: symmetric '{acid} anhydride', asymmetric '{acidA} {acidB} anhydride'. */
const nameAnhydride = (
  perceived: ReturnType<typeof perceive>,
  classify: ReturnType<typeof createSubstituentNamer>,
  language: Language,
): NamingResult | null => {
  const principal = principalGroupOf(perceived)
  if (!principal || principal.kind !== 'anhydride') return null
  const { carbonylC1, carbonylC2, bridgeO } = principal
  if (!carbonylC1 || !carbonylC2 || !bridgeO) return null
  const acylNames: string[] = []
  for (const carbonylC of [carbonylC1, carbonylC2]) {
    const classified = classify(carbonylC, bridgeO)
    if (!classified.ok) return null
    const acidName = acylToAcidName(classified.name, language)
    if (!acidName) return null
    acylNames.push(acidName)
  }
  const symmetric = acylNames[0] === acylNames[1]
  const name =
    language === 'en'
      ? symmetric
        ? `${acylNames[0]} anhydride`
        : `${acylNames[0]} ${acylNames[1]} anhydride`
      : symmetric
        ? `${acylNames[0]}酐`
        : `${acylNames[0]}${acylNames[1]}酐`
  return {
    supported: true,
    name,
    type: 'anhydride',
    analysis: [language === 'en' ? 'Parent: acid anhydride' : '母体：酸酐'],
    principalGroup: 'anhydride',
    parentKind: 'chain',
    ruleTrace: [language === 'en' ? 'Acid anhydride' : '酸酐'],
  }
}

/**
 * General naming pipeline: perceive -> retained lookup -> urea / anhydride
 * special cases -> ring-vs-chain parent selection -> numbering -> assembly.
 * Pure acyclic hydrocarbons delegate to `nameHydrocarbon` (compatibility path).
 */
export const nameMolecule = (molecule: Molecule, language: Language = 'en', precomputed?: PerceivedMolecule): NamingResult => {
  const text =
    language === 'en'
      ? {
          drawFirst: 'Draw a structure first.',
          noParent: 'The parent structure could not be determined.',
        }
      : {
          drawFirst: '请先绘制结构。',
          noParent: '无法确定母体结构。',
        }
  if (molecule.atoms.length === 0) {
    return { supported: false, name: '-', type: '-', analysis: [], reason: text.drawFirst }
  }

  const phane = namePhane(molecule)
  if (phane) {
    const note = phane.preferred
      ? (language === 'zh' ? '环蕃母体与连接位次（IUPAC P-26、P-52）' : 'Phane parent and attachment locants (IUPAC P-26, P-52)')
      : (language === 'zh' ? '按连接位次构造的描述性环蕃名；非优选 IUPAC 名。' : 'Descriptive phane name based on attachment locants; not a preferred IUPAC name.')
    return {
      supported: true, name: phane.name, type: 'phane', parentKind: 'phane', retainedName: phane.commonName,
      analysis: [note], ruleTrace: [note],
    }
  }

  const perceived = precomputed ?? perceive(molecule)
  const classify = createSubstituentNamer(perceived, language)
  const retained = lookupRetainedName(perceived)
  const principal = principalGroupOf(perceived)
  const hasRings = perceived.ringSystems.length > 0

  // Urea special case: carbonyl C with two nitrogens and no carbon.
  if (isUrea(perceived)) {
    return {
      supported: true,
      name: language === 'en' ? 'carbonic diamide' : '碳酰二胺',
      type: 'amide',
      analysis: [language === 'en' ? 'Parent: urea (carbonic diamide)' : '母体：尿素（碳酰二胺）'],
      retainedName: language === 'en' ? 'urea' : '尿素',
      parentKind: 'retained',
      ruleTrace: [language === 'en' ? 'Retained name: urea' : '保留名：尿素'],
    }
  }

  // Anhydride special case.
  if (principal?.kind === 'anhydride') {
    const anhydride = nameAnhydride(perceived, classify, language)
    if (anhydride) {
      if (retained) anhydride.retainedName = language === 'en' ? retained.en : retained.zh
      return anhydride
    }
  }

  let result: NamingResult | null = null

  // Ring parent: the principal group is on a ring, or there is no principal
  // group and the molecule has a ring system.
  if (hasRings && (principalGroupOnRing(perceived) || !principal)) {
    const ringResult = nameRingParent(perceived, language, classify)
    if (ringResult) {
      result = {
        supported: true,
        name: ringResult.name,
        type: ringResult.type,
        analysis: ringResult.analysis,
        principalGroup: ringResult.principalGroup,
        parentKind: ringResult.parentKind,
        stereochemistry: ringResult.stereochemistry,
        retainedName: ringResult.retainedName,
        ruleTrace: ringResult.ruleTrace,
        cisTransAlias: ringResult.cisTransAlias,
        meso: ringResult.meso,
      }
    }
  }

  if (!result) {
    // Pure acyclic hydrocarbon: the new chain namer (IUPAC 2013 parent order
    // + stereo prefixes). The old `nameHydrocarbon` stays as the golden-test
    // entry point and as a fallback.
    if (!principal && !hasRings) {
      const chainResult = nameChainParent(perceived, language, classify)
      if (chainResult) {
        result = {
          supported: true,
          name: chainResult.name,
          type: chainResult.type,
          analysis: chainResult.analysis,
          principalGroup: chainResult.principalGroup,
          parentKind: chainResult.parentKind,
          stereochemistry: chainResult.stereochemistry,
          ruleTrace: chainResult.ruleTrace,
          highSchoolVariant: chainResult.highSchoolVariant,
          cisTransAlias: chainResult.cisTransAlias,
          meso: chainResult.meso,
        }
      } else {
        return nameHydrocarbon(molecule, language)
      }
    } else {
      const chainResult = nameChainParent(perceived, language, classify)
      if (chainResult) {
        result = {
          supported: true,
          name: chainResult.name,
          type: chainResult.type,
          analysis: chainResult.analysis,
          principalGroup: chainResult.principalGroup,
          parentKind: chainResult.parentKind,
          stereochemistry: chainResult.stereochemistry,
          ruleTrace: chainResult.ruleTrace,
          highSchoolVariant: chainResult.highSchoolVariant,
          cisTransAlias: chainResult.cisTransAlias,
          meso: chainResult.meso,
        }
      }
    }
  }

  if (!result) {
    return { supported: false, name: '-', type: '-', analysis: [], reason: text.noParent }
  }

  // Retained name (separate field; the main name stays systematic).
  // Stereo-sensitive entries (crotonic acid) are only kept when the
  // computed systematic name matches the expected one.
  // The whole-molecule retained name (aspirin) overrides a parent retained
  // name (benzoic acid) set by the ring namer.
  if (retained) {
    const expected = language === 'en' ? retained.systematicEn : retained.systematicZh
    if (!expected || result.name === expected) {
      result.retainedName = language === 'en' ? retained.en : retained.zh
    }
  }

  return result
}
