import type { AtomId, Molecule } from '../types/molecule'
import type { Language } from '../i18n'
import { buildAdjacency, getBondBetween } from '../utils/graphUtils'

/**
 * Shared naming helpers: chain roots, multipliers, substituent formatting,
 * and the recursive radical (branch) namer. Extracted from the original
 * hydrocarbon engine so the general pipeline can reuse them.
 *
 * Fixes vs. the original engine:
 * - IUPAC 2013 parent order (P-44): chain length BEFORE multiple-bond
 *   count, in `compareRadicalEvaluation`.
 * - Complex substituents repeated use bis/tris (双/三), not di/tri (二/三).
 * - Chinese enyne format is root-first: 戊-1-烯-4-炔 (not 1-戊烯-4-炔).
 * - Chinese complex substituents are wrapped in full-width （）.
 */

export interface SubstituentToken {
  locant: number
  name: string
  sortKey: string
  /** Carbon count of the substituent branch (for the high-school "small first" order). */
  size?: number
}

export interface FormattedSubstituent {
  text: string
  locants: number[]
  sortKey: string
  size?: number
}

export interface RadicalResult {
  ok: boolean
  name: string
  sortKey: string
  reason?: string
}

export interface RadicalEvaluation {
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

const CHAIN_ROOT: Record<number, string> = {
  1: '甲',
  2: '乙',
  3: '丙',
  4: '丁',
  5: '戊',
  6: '己',
  7: '庚',
  8: '辛',
  9: '壬',
  10: '癸',
}

const ENGLISH_CHAIN_ROOT: Record<number, string> = {
  1: 'meth',
  2: 'eth',
  3: 'prop',
  4: 'but',
  5: 'pent',
  6: 'hex',
  7: 'hept',
  8: 'oct',
  9: 'non',
  10: 'dec',
  11: 'undec',
  12: 'dodec',
  13: 'tridec',
  14: 'tetradec',
  15: 'pentadec',
  16: 'hexadec',
  17: 'heptadec',
  18: 'octadec',
  19: 'nonadec',
  20: 'eicos',
}

const CHINESE_DIGITS: Record<number, string> = {
  0: '零',
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '七',
  8: '八',
  9: '九',
}

const MULTIPLIER: Record<number, string> = {
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '七',
  8: '八',
  9: '九',
  10: '十',
}

const ENGLISH_MULTIPLIER: Record<number, string> = {
  2: 'di',
  3: 'tri',
  4: 'tetra',
  5: 'penta',
  6: 'hexa',
  7: 'hepta',
  8: 'octa',
  9: 'nona',
  10: 'deca',
}

/** Multipliers for complex (parenthesised) substituents: bis/tris, 双/三. */
const COMPLEX_MULTIPLIER: Record<number, string> = {
  2: '双',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
}

const ENGLISH_COMPLEX_MULTIPLIER: Record<number, string> = {
  2: 'bis',
  3: 'tris',
  4: 'tetrakis',
  5: 'pentakis',
  6: 'hexakis',
}

const ALKYL_SORT_ROOT: Record<number, string> = {
  1: 'methyl',
  2: 'ethyl',
  3: 'propyl',
  4: 'butyl',
  5: 'pentyl',
  6: 'hexyl',
  7: 'heptyl',
  8: 'octyl',
  9: 'nonyl',
  10: 'decyl',
}

export const toChineseNumber = (n: number): string => {
  if (n <= 10) {
    return CHINESE_DIGITS[n]
  }
  if (n < 20) {
    const ones = n % 10
    return `十${ones === 0 ? '' : CHINESE_DIGITS[ones]}`
  }
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const ones = n % 10
    return `${CHINESE_DIGITS[tens]}十${ones === 0 ? '' : CHINESE_DIGITS[ones]}`
  }
  return String(n)
}

export const getChainRoot = (carbonCount: number, language: Language): string => {
  if (language === 'en') {
    return ENGLISH_CHAIN_ROOT[carbonCount] ?? `carbon-${carbonCount}`
  }
  if (carbonCount in CHAIN_ROOT) {
    return CHAIN_ROOT[carbonCount]
  }
  return toChineseNumber(carbonCount)
}

export const getMultiplier = (count: number, language: Language): string => {
  if (count <= 1) {
    return ''
  }
  return language === 'en'
    ? (ENGLISH_MULTIPLIER[count] ?? `${count}-`)
    : (MULTIPLIER[count] ?? `${toChineseNumber(count)}`)
}

export const getComplexMultiplier = (count: number, language: Language): string => {
  if (count <= 1) {
    return ''
  }
  return language === 'en'
    ? (ENGLISH_COMPLEX_MULTIPLIER[count] ?? `${count}-`)
    : (COMPLEX_MULTIPLIER[count] ?? `${toChineseNumber(count)}`)
}

export const getAlkylSortRoot = (carbonCount: number): string => {
  return ALKYL_SORT_ROOT[carbonCount] ?? `c${carbonCount}`
}

/** Drop the terminal "e" of a parent-hydride name before a suffix starting with a vowel.
 * IUPAC elision: ethane + oic acid -> ethanoic acid; butane + one -> butan-2-one.
 * A consonant-starting suffix keeps the "e": ethane + nitrile -> ethanenitrile;
 * propane + sulfonic acid -> propane-1-sulfonic acid; ethane + diol -> ethane-1,2-diol. */
export const elideE = (base: string, suffixWord: string): string => {
  if (/^[aeiou]/i.test(suffixWord) && base.endsWith('e')) return base.slice(0, -1)
  return base
}

export const compareNumberArray = (a: number[], b: number[]): number => {
  const maxLength = Math.max(a.length, b.length)
  for (let i = 0; i < maxLength; i += 1) {
    const av = a[i] ?? Number.POSITIVE_INFINITY
    const bv = b[i] ?? Number.POSITIVE_INFINITY
    if (av !== bv) {
      return av < bv ? -1 : 1
    }
  }
  return 0
}

export const isComplexSubstituentName = (name: string): boolean => {
  return /[-,()（）]/.test(name)
}

const wrapComplexName = (name: string, language: Language): string => {
  if (!isComplexSubstituentName(name)) return name
  return language === 'zh' ? `（${name}）` : `(${name})`
}

export const formatSubstituents = (
  items: SubstituentToken[],
  language: Language,
  sortBy: 'alphabetical' | 'size' = 'alphabetical',
  chainLength?: number,
): {
  text: string
  locants: number[]
  signature: string
} => {
  if (items.length === 0) {
    return {
      text: '',
      locants: [],
      signature: '',
    }
  }

  const grouped = new Map<string, { sortKey: string; name: string; tokens: SubstituentToken[]; size?: number }>()

  for (const item of items) {
    const key = `${item.sortKey}\u0001${item.name}`
    const existing = grouped.get(key)
    if (existing) {
      existing.tokens.push(item)
      continue
    }
    grouped.set(key, {
      sortKey: item.sortKey,
      name: item.name,
      tokens: [item],
      size: item.size,
    })
  }

  // Locant omission (chain parents only, when chainLength is given):
  // - a 1-carbon chain has no locant to show (every locant is 1):
  //   1,1,1-三氯甲烷 -> 三氯甲烷, trichloromethane;
  // - a 2-carbon chain with a single substituent token also drops the 1:
  //   1-乙氧基乙烷 -> 乙氧基乙烷. But 1,1-二氯乙烷 keeps its locants
  //   (the dichloro group has two locants, which distinguish it from 1,2-).
  const omitAll = chainLength === 1
  const singleGroup = grouped.size === 1 ? [...grouped.values()][0] : undefined
  const omitSingle = chainLength === 2 && singleGroup !== undefined && singleGroup.tokens.length === 1

  const parts: FormattedSubstituent[] = []

  for (const group of grouped.values()) {
    const locants = group.tokens.map((token) => token.locant).sort((left, right) => left - right)
    const count = group.tokens.length
    const complex = isComplexSubstituentName(group.name)
    const multiplier = complex ? getComplexMultiplier(count, language) : getMultiplier(count, language)
    const wrappedName = wrapComplexName(group.name, language)
    const omitLocant = omitAll || (omitSingle && group === singleGroup)
    const text = omitLocant
      ? count > 1
        ? `${multiplier}${wrappedName}`
        : `${wrappedName}`
      : count > 1
        ? `${locants.join(',')}-${multiplier}${wrappedName}`
        : `${locants[0]}-${wrappedName}`

    parts.push({
      text,
      locants,
      sortKey: group.sortKey,
      size: group.size,
    })
  }

  parts.sort((left, right) => {
    if (sortBy === 'size') {
      // High-school order: smallest substituent first (甲乙丙丁), then alphabetical.
      const sizeLeft = left.size ?? Number.POSITIVE_INFINITY
      const sizeRight = right.size ?? Number.POSITIVE_INFINITY
      if (sizeLeft !== sizeRight) return sizeLeft - sizeRight
    }
    const byName = left.sortKey.localeCompare(right.sortKey, 'en')
    if (byName !== 0) {
      return byName
    }
    return compareNumberArray(left.locants, right.locants)
  })

  const allLocants = items.map((item) => item.locant).sort((left, right) => left - right)

  return {
    text: parts.map((part) => part.text).join('-'),
    locants: allLocants,
    signature: parts.map((part) => `${part.sortKey}:${part.locants.join(',')}`).join('|'),
  }
}

export const buildParentName = (
  length: number,
  doubleLocants: number[],
  tripleLocants: number[],
  language: Language,
): string => {
  const root = getChainRoot(length, language)
  const doubleMultiplier = getMultiplier(doubleLocants.length, language)
  const tripleMultiplier = getMultiplier(tripleLocants.length, language)

  if (language === 'en') {
    if (doubleLocants.length === 0 && tripleLocants.length === 0) return `${root}ane`
    if (doubleLocants.length > 0 && tripleLocants.length === 0) {
      if (length <= 3 && doubleLocants.length === 1) return `${root}ene`
      return doubleLocants.length === 1
        ? `${root}-${doubleLocants[0]}-ene`
        : `${root}a-${doubleLocants.join(',')}-${doubleMultiplier}ene`
    }
    if (doubleLocants.length === 0) {
      if (length <= 3 && tripleLocants.length === 1) return `${root}yne`
      return tripleLocants.length === 1
        ? `${root}-${tripleLocants[0]}-yne`
        : `${root}a-${tripleLocants.join(',')}-${tripleMultiplier}yne`
    }
    const linkingVowel = doubleLocants.length > 1 || tripleLocants.length > 1 ? 'a' : ''
    const enSuffix = doubleLocants.length === 1 ? 'en' : `${doubleMultiplier}en`
    const yneSuffix = tripleLocants.length === 1 ? 'yne' : `${tripleMultiplier}yne`
    return `${root}${linkingVowel}-${doubleLocants.join(',')}-${enSuffix}-${tripleLocants.join(',')}-${yneSuffix}`
  }

  if (doubleLocants.length === 0 && tripleLocants.length === 0) {
    return `${root}烷`
  }
  if (doubleLocants.length > 0 && tripleLocants.length === 0) {
    return `${doubleLocants.join(',')}-${root}${doubleMultiplier}烯`
  }
  if (doubleLocants.length === 0 && tripleLocants.length > 0) {
    return `${tripleLocants.join(',')}-${root}${tripleMultiplier}炔`
  }
  // Enyne in Chinese is root-first: 戊-1-烯-4-炔.
  return `${root}-${doubleLocants.join(',')}-${doubleMultiplier}烯-${tripleLocants.join(',')}-${tripleMultiplier}炔`
}

export const buildRadicalBaseName = (
  length: number,
  doubleLocants: number[],
  tripleLocants: number[],
  language: Language,
): string => {
  const root = getChainRoot(length, language)
  const doubleMultiplier = getMultiplier(doubleLocants.length, language)
  const tripleMultiplier = getMultiplier(tripleLocants.length, language)

  if (language === 'en') {
    // Vinyl / ethynyl: the standard names carry no locants (the double /
    // triple bond can only be at C1 in a two-carbon radical).
    if (length === 2 && doubleLocants.length === 1 && doubleLocants[0] === 1 && tripleLocants.length === 0) {
      return 'ethenyl'
    }
    if (length === 2 && tripleLocants.length === 1 && tripleLocants[0] === 1 && doubleLocants.length === 0) {
      return 'ethynyl'
    }
    if (doubleLocants.length === 0 && tripleLocants.length === 0) {
      return getAlkylSortRoot(length)
    }
    if (doubleLocants.length > 0 && tripleLocants.length === 0) {
      const suffix = doubleLocants.length === 1 ? 'en' : `${doubleMultiplier}en`
      return `${root}-${doubleLocants.join(',')}-${suffix}-1-yl`
    }
    if (doubleLocants.length === 0) {
      const suffix = tripleLocants.length === 1 ? 'yn' : `${tripleMultiplier}yn`
      return `${root}-${tripleLocants.join(',')}-${suffix}-1-yl`
    }
    const enSuffix = doubleLocants.length === 1 ? 'en' : `${doubleMultiplier}en`
    const ynSuffix = tripleLocants.length === 1 ? 'yn' : `${tripleMultiplier}yn`
    return `${root}-${doubleLocants.join(',')}-${enSuffix}-${tripleLocants.join(',')}-${ynSuffix}-1-yl`
  }

  // Vinyl / ethynyl (Chinese).
  if (length === 2 && doubleLocants.length === 1 && doubleLocants[0] === 1 && tripleLocants.length === 0) {
    return '乙烯基'
  }
  if (length === 2 && tripleLocants.length === 1 && tripleLocants[0] === 1 && doubleLocants.length === 0) {
    return '乙炔基'
  }
  if (doubleLocants.length === 0 && tripleLocants.length === 0) {
    return `${root}基`
  }
  if (doubleLocants.length > 0 && tripleLocants.length === 0) {
    return `${doubleLocants.join(',')}-${root}${doubleMultiplier}烯-1-基`
  }
  if (doubleLocants.length === 0 && tripleLocants.length > 0) {
    return `${tripleLocants.join(',')}-${root}${tripleMultiplier}炔-1-基`
  }
  return `${root}-${doubleLocants.join(',')}-${doubleMultiplier}烯-${tripleLocants.join(',')}-${tripleMultiplier}炔-1-基`
}

/**
 * Recursive branch (radical) namer for carbon branches.
 *
 * `classifyNonCarbon` is an optional hook: when a branch atom has a
 * non-carbon neighbour (heteroatom or functional carbon), the hook names
 * that substituent; without it, such branches fail (as in the original
 * engine). The hook is injected by the general pipeline to avoid a
 * circular module dependency.
 */
export const createRadicalNamer = (
  adjacency: ReturnType<typeof buildAdjacency>,
  language: Language,
  classifyNonCarbon?: (
    root: AtomId,
    parent: AtomId,
  ) => { ok: true; name: string; sortKey: string } | { ok: false; reason?: string },
): ((root: AtomId, parent: AtomId) => RadicalResult) => {
  const text =
    language === 'en'
      ? {
          unmatchedBranchBond: 'A bond in a branch path could not be matched.',
          nestedBranch: 'A nested branch could not be identified.',
          branch: 'The branch structure could not be identified.',
        }
      : {
          unmatchedBranchBond: '支链路径中存在无法匹配的化学键。',
          nestedBranch: '无法识别更深层支链。',
          branch: '无法识别支链结构。',
        }
  const memo = new Map<string, RadicalResult>()

  const collectSubtreeNodes = (root: AtomId, parent: AtomId): Set<AtomId> => {
    const nodes = new Set<AtomId>()
    const stack: Array<{ node: AtomId; from: AtomId }> = [{ node: root, from: parent }]
    while (stack.length > 0) {
      const current = stack.pop()
      if (!current) continue
      if (nodes.has(current.node)) continue
      nodes.add(current.node)
      for (const neighbor of adjacency.get(current.node) ?? []) {
        if (neighbor.atomId === current.from) continue
        stack.push({ node: neighbor.atomId, from: current.node })
      }
    }
    return nodes
  }

  const enumeratePathsFromRoot = (root: AtomId, parent: AtomId, nodeSet: Set<AtomId>): AtomId[][] => {
    const paths: AtomId[][] = []
    // Simple paths only: never revisit a node already on the current path.
    // (Without this, a ring in the subtree cycles forever.)
    const dfs = (current: AtomId, from: AtomId, prefix: AtomId[]): void => {
      const path = [...prefix, current]
      const onPath = new Set(path)
      const nexts = (adjacency.get(current) ?? [])
        .map((neighbor) => neighbor.atomId)
        .filter((neighborId) => neighborId !== from && nodeSet.has(neighborId) && !onPath.has(neighborId))
      if (nexts.length === 0) {
        paths.push(path)
        return
      }
      for (const next of nexts) {
        dfs(next, current, path)
      }
    }
    dfs(root, parent, [])
    return paths
  }

  const evaluateRadicalPath = (
    path: AtomId[],
    parent: AtomId,
    nodeSet: Set<AtomId>,
  ): { ok: true; evaluation: RadicalEvaluation } | { ok: false; reason: string } => {
    const doubleLocants: number[] = []
    const tripleLocants: number[] = []
    const substituents: SubstituentToken[] = []

    for (let i = 0; i < path.length - 1; i += 1) {
      const bond = getBondBetween(adjacency, path[i], path[i + 1])
      if (!bond) {
        return { ok: false, reason: text.unmatchedBranchBond }
      }
      if (bond.order === 2) doubleLocants.push(i + 1)
      if (bond.order === 3) tripleLocants.push(i + 1)
    }

    for (let i = 0; i < path.length; i += 1) {
      const current = path[i]
      const previous = i === 0 ? parent : path[i - 1]
      const next = i === path.length - 1 ? null : path[i + 1]

      for (const neighbor of adjacency.get(current) ?? []) {
        if (!nodeSet.has(neighbor.atomId)) continue
        if (neighbor.atomId === previous || neighbor.atomId === next) continue

        if (classifyNonCarbon) {
          const classified = classifyNonCarbon(neighbor.atomId, current)
          if (classified.ok) {
            substituents.push({ locant: i + 1, name: classified.name, sortKey: classified.sortKey })
            continue
          }
          if (classified.reason) {
            return { ok: false, reason: classified.reason }
          }
        }

        const child = nameRadical(neighbor.atomId, current)
        if (!child.ok) {
          return { ok: false, reason: child.reason ?? text.nestedBranch }
        }
        substituents.push({ locant: i + 1, name: child.name, sortKey: child.sortKey })
      }
    }

    const formatted = formatSubstituents(substituents, language)
    const mergedLocants = [...doubleLocants, ...tripleLocants].sort((left, right) => left - right)
    const baseName = buildRadicalBaseName(path.length, doubleLocants, tripleLocants, language)
    const name = formatted.text.length > 0 ? `${formatted.text}${baseName}` : baseName
    const baseSortKey = `${getAlkylSortRoot(path.length)}-d${doubleLocants.join('.')}-t${tripleLocants.join('.')}`

    return {
      ok: true,
      evaluation: {
        name,
        sortKey: formatted.signature.length > 0 ? `${baseSortKey}[${formatted.signature}]` : baseSortKey,
        length: path.length,
        multiCount: mergedLocants.length,
        doubleCount: doubleLocants.length,
        doubleLocants,
        mergedLocants,
        substituentCount: substituents.length,
        substituentLocants: formatted.locants,
        substituentSignature: formatted.signature,
      },
    }
  }

  const compareRadicalEvaluation = (a: RadicalEvaluation, b: RadicalEvaluation): number => {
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
    const byUnsaturation = compareNumberArray(a.mergedLocants, b.mergedLocants)
    if (byUnsaturation !== 0) return byUnsaturation
    const byDouble = compareNumberArray(a.doubleLocants, b.doubleLocants)
    if (byDouble !== 0) return byDouble
    if (a.substituentCount !== b.substituentCount) {
      return a.substituentCount > b.substituentCount ? -1 : 1
    }
    const bySubstituentLocants = compareNumberArray(a.substituentLocants, b.substituentLocants)
    if (bySubstituentLocants !== 0) return bySubstituentLocants
    return a.substituentSignature.localeCompare(b.substituentSignature, 'en')
  }

  const nameRadical = (root: AtomId, parent: AtomId): RadicalResult => {
    const memoKey = `${root}|${parent}`
    const cached = memo.get(memoKey)
    if (cached) return cached

    const subtreeNodes = collectSubtreeNodes(root, parent)
    const paths = enumeratePathsFromRoot(root, parent, subtreeNodes)

    let bestEvaluation: RadicalEvaluation | null = null
    for (const path of paths) {
      const result = evaluateRadicalPath(path, parent, subtreeNodes)
      if (!result.ok) continue
      if (!bestEvaluation || compareRadicalEvaluation(result.evaluation, bestEvaluation) < 0) {
        bestEvaluation = result.evaluation
      }
    }

    if (!bestEvaluation) {
      const failedResult: RadicalResult = { ok: false, name: '', sortKey: '', reason: text.branch }
      memo.set(memoKey, failedResult)
      return failedResult
    }

    const finalResult: RadicalResult = { ok: true, name: bestEvaluation.name, sortKey: bestEvaluation.sortKey }
    memo.set(memoKey, finalResult)
    return finalResult
  }

  return nameRadical
}

export type { Molecule }
