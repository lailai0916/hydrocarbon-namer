import type { Molecule } from '../types/molecule'
import type { Language } from '../i18n'
import { computeFormula } from './formulaEngine'
import { nameMolecule } from './namingEngine'
import { validateMolecule } from './validationEngine'
import { inspectGraph } from './basicGraph'
import { perceive } from './perception'

export type AnalysisStatus = 'empty' | 'illegal' | 'unsupported' | 'ok'

export interface MoleculeAnalysis {
  status: AnalysisStatus
  statusText: string
  atomCount: number
  bondCount: number
  ringCount: number
  aromaticRings?: string[][]
  formula: string
  name: string
  type: string
  details: string[]
  namingAnalysis: string[]
  /** Principal functional group kind, e.g. 'carboxylic-acid'. */
  principalGroup?: string
  /** Parent kind: 'chain' | 'ring' | 'benzene' | 'fused' | 'spiro' | 'bridged' | 'heterocycle' | 'retained'. */
  parentKind?: string
  /** Stereo prefix, e.g. '(2R,3S)-'. */
  stereochemistry?: string
  /** Retained / common name, when the structure matches the retained table. */
  retainedName?: string
  /** Rule trace (naming basis). */
  ruleTrace: string[]
  /** High-school-rule name, when it differs from the current-rule name. */
  highSchoolVariant?: string
  /** cis/trans alias for display. */
  cisTransAlias?: string
  meso?: boolean
}

const copy = {
  en: {
    unsupported: 'This structure is outside the supported scope and cannot currently be named.',
    engineFailure: 'The naming engine could not process this structure.',
    types: {
      alkane: 'Alkane',
      alkene: 'Alkene',
      alkyne: 'Alkyne',
      enyne: 'Enyne',
      alcohol: 'Alcohol',
      phenol: 'Phenol',
      ether: 'Ether',
      thiol: 'Thiol',
      aldehyde: 'Aldehyde',
      ketone: 'Ketone',
      'carboxylic-acid': 'Carboxylic acid',
      ester: 'Ester',
      'acyl-halide': 'Acyl halide',
      amide: 'Amide',
      anhydride: 'Anhydride',
      nitrile: 'Nitrile',
      amine: 'Amine',
      haloalkane: 'Haloalkane',
      nitro: 'Nitro compound',
      'sulfonic-acid': 'Sulfonic acid',
      cycloalkane: 'Cycloalkane',
      cycloalkene: 'Cycloalkene',
      arene: 'Arene',
      heterocycle: 'Heterocycle',
      phane: 'Cyclophane',
      fused: 'Fused ring system',
      spiro: 'Spiro compound',
      bridged: 'Bridged compound',
      multifunctional: 'Multifunctional compound',
    } as Record<string, string>,
  },
  zh: {
    unsupported: '当前结构不属于支持范围，暂不支持命名。',
    engineFailure: '命名引擎无法处理当前结构。',
    types: {
      alkane: '烷烃',
      alkene: '烯烃',
      alkyne: '炔烃',
      enyne: '烯炔烃',
      alcohol: '醇',
      phenol: '酚',
      ether: '醚',
      thiol: '硫醇',
      aldehyde: '醛',
      ketone: '酮',
      'carboxylic-acid': '羧酸',
      ester: '酯',
      'acyl-halide': '酰卤',
      amide: '酰胺',
      anhydride: '酸酐',
      nitrile: '腈',
      amine: '胺',
      haloalkane: '卤代烃',
      nitro: '硝基化合物',
      'sulfonic-acid': '磺酸',
      cycloalkane: '环烷烃',
      cycloalkene: '环烯烃',
      arene: '芳烃',
      heterocycle: '杂环',
      phane: '环蕃',
      fused: '稠环',
      spiro: '螺环',
      bridged: '桥环',
      multifunctional: '多官能团化合物',
    } as Record<string, string>,
  },
} as const

export const analyzeBasics = (molecule: Molecule, language: Language = 'en'): MoleculeAnalysis => {
  const graph = inspectGraph(molecule)
  const validation = validateMolecule(molecule, language, graph)
  return {
    status: validation.isEmpty ? 'empty' : !validation.isLegal ? 'illegal' : !validation.isSupported ? 'unsupported' : 'ok',
    statusText: validation.statusText,
    atomCount: molecule.atoms.length,
    bondCount: molecule.bonds.length,
    ringCount: graph.ringCount,
    formula: computeFormula(molecule, graph).formula,
    name: '-',
    type: '-',
    details: validation.details,
    namingAnalysis: [],
    ruleTrace: [],
  }
}

export function namingUnavailable(basics: MoleculeAnalysis, language: Language, reason?: string): MoleculeAnalysis {
  if (basics.status !== 'ok') return basics
  return {
    ...basics,
    status: 'unsupported',
    statusText: copy[language].unsupported,
    details: [reason ?? copy[language].engineFailure],
  }
}

/** Only the expensive naming stage has a work budget. The UI sends basics first. */
export const analyzeMolecule = (molecule: Molecule, language: Language = 'en', basics = analyzeBasics(molecule, language)): MoleculeAnalysis => {
  if (basics.status !== 'ok') return basics
  if (basics.atomCount > 220 || basics.bondCount > 280) {
    return namingUnavailable(basics, language, language === 'zh'
      ? '结构超出当前命名计算范围；基础分析仍可用。'
      : 'This structure exceeds the naming work budget. Basic analysis is still available.')
  }

  const text = copy[language]
  try {
    const perceived = perceive(molecule)
    const decoration = { ...basics, aromaticRings: perceived.rings.filter((r) => r.aromatic).map((r) => r.atoms) }
    const naming = nameMolecule(molecule, language, perceived)
    if (!naming.supported) return namingUnavailable(decoration, language, naming.reason)
    return {
      ...decoration,
      name: naming.name,
      type: naming.type === '-' ? '-' : (text.types[naming.type] ?? naming.type),
      details: [],
      namingAnalysis: naming.analysis,
      principalGroup: naming.principalGroup,
      parentKind: naming.parentKind,
      stereochemistry: naming.stereochemistry,
      retainedName: naming.retainedName,
      ruleTrace: naming.ruleTrace ?? [],
      highSchoolVariant: naming.highSchoolVariant,
      cisTransAlias: naming.cisTransAlias,
      meso: naming.meso,
    }
  } catch {
    return namingUnavailable(basics, language)
  }
}
