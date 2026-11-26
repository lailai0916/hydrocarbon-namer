/**
 * Functional-group registry (data-driven, §2 of the plan).
 *
 * Each entry carries: seniority (bigger = higher priority as the principal
 * group, CCS 2017 order), the suffix used when the group is the principal
 * group, and the prefix used when it is demoted to a substituent.
 * New groups can be registered here without touching the main pipeline.
 */

export type GroupKind =
  | 'carboxylic-acid'
  | 'sulfonic-acid'
  | 'anhydride'
  | 'ester'
  | 'acyl-halide'
  | 'amide'
  | 'nitrile'
  | 'aldehyde'
  | 'ketone'
  | 'phenol'
  | 'alcohol'
  | 'amine'
  | 'ether'
  | 'thiol'
  | 'thioether'
  | 'nitro'
  | 'nitroso'
  | 'halo'
  | 'alkene'
  | 'alkyne'

export interface GroupInfo {
  kind: GroupKind
  /** Seniority: bigger wins as the principal group. */
  priority: number
  /** Suffix when principal, e.g. acid -> { zh: '酸', en: 'oic acid' }. */
  suffixZh: string
  suffixEn: string
  /** Prefix when demoted to a substituent. */
  prefixZh: string
  prefixEn: string
  /** English sort key for alphabetical ordering of substituents. */
  sortKey: string
}

export const FUNCTIONAL_GROUPS: Record<GroupKind, GroupInfo> = {
  'carboxylic-acid': {
    kind: 'carboxylic-acid',
    priority: 100,
    suffixZh: '酸',
    suffixEn: 'oic acid',
    prefixZh: '羧基',
    prefixEn: 'carboxy',
    sortKey: 'carboxy',
  },
  'sulfonic-acid': {
    kind: 'sulfonic-acid',
    priority: 90,
    suffixZh: '磺酸',
    suffixEn: 'sulfonic acid',
    prefixZh: '磺基',
    prefixEn: 'sulfo',
    sortKey: 'sulfo',
  },
  anhydride: {
    kind: 'anhydride',
    priority: 85,
    suffixZh: '酸酐',
    suffixEn: 'anhydride',
    prefixZh: '',
    prefixEn: '',
    sortKey: '',
  },
  ester: {
    kind: 'ester',
    priority: 80,
    suffixZh: '酯',
    suffixEn: 'oate',
    prefixZh: '烷氧羰基',
    prefixEn: 'alkoxycarbonyl',
    sortKey: 'alkoxycarbonyl',
  },
  'acyl-halide': {
    kind: 'acyl-halide',
    priority: 75,
    suffixZh: '酰卤',
    suffixEn: 'oyl halide',
    prefixZh: '卤代羰基',
    prefixEn: 'halocarbonyl',
    sortKey: 'halocarbonyl',
  },
  amide: {
    kind: 'amide',
    priority: 70,
    suffixZh: '酰胺',
    suffixEn: 'amide',
    prefixZh: '氨基甲酰基',
    prefixEn: 'carbamoyl',
    sortKey: 'carbamoyl',
  },
  nitrile: {
    kind: 'nitrile',
    priority: 65,
    suffixZh: '腈',
    suffixEn: 'nitrile',
    prefixZh: '氰基',
    prefixEn: 'cyano',
    sortKey: 'cyano',
  },
  aldehyde: {
    kind: 'aldehyde',
    priority: 60,
    suffixZh: '醛',
    suffixEn: 'al',
    prefixZh: '甲酰基',
    prefixEn: 'formyl',
    sortKey: 'formyl',
  },
  ketone: {
    kind: 'ketone',
    priority: 55,
    suffixZh: '酮',
    suffixEn: 'one',
    prefixZh: '氧代',
    prefixEn: 'oxo',
    sortKey: 'oxo',
  },
  phenol: {
    kind: 'phenol',
    priority: 50,
    suffixZh: '酚',
    suffixEn: 'ol',
    prefixZh: '羟基',
    prefixEn: 'hydroxy',
    sortKey: 'hydroxy',
  },
  alcohol: {
    kind: 'alcohol',
    priority: 48,
    suffixZh: '醇',
    suffixEn: 'ol',
    prefixZh: '羟基',
    prefixEn: 'hydroxy',
    sortKey: 'hydroxy',
  },
  amine: {
    kind: 'amine',
    priority: 40,
    suffixZh: '胺',
    suffixEn: 'amine',
    prefixZh: '氨基',
    prefixEn: 'amino',
    sortKey: 'amino',
  },
  ether: {
    kind: 'ether',
    priority: 30,
    suffixZh: '',
    suffixEn: '',
    prefixZh: '烷氧基',
    prefixEn: 'alkoxy',
    sortKey: 'alkoxy',
  },
  thiol: {
    kind: 'thiol',
    priority: 35,
    suffixZh: '硫醇',
    suffixEn: 'thiol',
    prefixZh: '巯基',
    prefixEn: 'sulfanyl',
    sortKey: 'sulfanyl',
  },
  thioether: {
    kind: 'thioether',
    priority: 28,
    suffixZh: '',
    suffixEn: '',
    prefixZh: '烷硫基',
    prefixEn: 'alkylsulfanyl',
    sortKey: 'alkylsulfanyl',
  },
  nitro: {
    kind: 'nitro',
    priority: 10,
    suffixZh: '',
    suffixEn: '',
    prefixZh: '硝基',
    prefixEn: 'nitro',
    sortKey: 'nitro',
  },
  nitroso: {
    kind: 'nitroso',
    priority: 9,
    suffixZh: '',
    suffixEn: '',
    prefixZh: '亚硝基',
    prefixEn: 'nitroso',
    sortKey: 'nitroso',
  },
  halo: {
    kind: 'halo',
    priority: 10,
    suffixZh: '',
    suffixEn: '',
    prefixZh: '卤代',
    prefixEn: 'halo',
    sortKey: 'halo',
  },
  alkene: {
    kind: 'alkene',
    priority: 20,
    suffixZh: '烯',
    suffixEn: 'ene',
    prefixZh: '烯基',
    prefixEn: 'alkenyl',
    sortKey: 'alkenyl',
  },
  alkyne: {
    kind: 'alkyne',
    priority: 20,
    suffixZh: '炔',
    suffixEn: 'yne',
    prefixZh: '炔基',
    prefixEn: 'alkynyl',
    sortKey: 'alkynyl',
  },
}

/** Halogen prefix names. */
export const HALOGEN_PREFIX: Record<string, { zh: string; en: string; sortKey: string }> = {
  F: { zh: '氟', en: 'fluoro', sortKey: 'fluoro' },
  Cl: { zh: '氯', en: 'chloro', sortKey: 'chloro' },
  Br: { zh: '溴', en: 'bromo', sortKey: 'bromo' },
  I: { zh: '碘', en: 'iodo', sortKey: 'iodo' },
}

/** Alkoxy prefix names, keyed by the alkyl root length (1 = methoxy, ...). */
export const alkoxyPrefix = (carbonCount: number, language: 'zh' | 'en'): string => {
  const zhRoots: Record<number, string> = {
    1: '甲氧基',
    2: '乙氧基',
    3: '丙氧基',
    4: '丁氧基',
    5: '戊氧基',
    6: '己氧基',
  }
  const enRoots: Record<number, string> = {
    1: 'methoxy',
    2: 'ethoxy',
    3: 'propoxy',
    4: 'butoxy',
    5: 'pentoxy',
    6: 'hexoxy',
  }
  if (language === 'zh') return zhRoots[carbonCount] ?? `${carbonCount}碳烷氧基`
  return enRoots[carbonCount] ?? `c${carbonCount}-alkoxy`
}
