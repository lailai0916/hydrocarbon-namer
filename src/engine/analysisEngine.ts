import type { Molecule } from '../types/molecule'
import type { Language } from '../i18n'
import { computeFormula } from './formulaEngine'
import { nameMolecule } from './namingEngine'
import { validateMolecule } from './validationEngine'

export type AnalysisStatus = 'empty' | 'illegal' | 'unsupported' | 'ok'

export interface MoleculeAnalysis {
  status: AnalysisStatus
  statusText: string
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
      quinone: 'Quinone',
      cycloalkane: 'Cycloalkane',
      cycloalkene: 'Cycloalkene',
      arene: 'Arene',
      heterocycle: 'Heterocycle',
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
      quinone: '醌',
      cycloalkane: '环烷烃',
      cycloalkene: '环烯烃',
      arene: '芳烃',
      heterocycle: '杂环',
      fused: '稠环',
      spiro: '螺环',
      bridged: '桥环',
      multifunctional: '多官能团化合物',
    } as Record<string, string>,
  },
} as const

export const analyzeMolecule = (molecule: Molecule, language: Language = 'en'): MoleculeAnalysis => {
  const validation = validateMolecule(molecule, language)
  const text = copy[language]

  if (validation.isEmpty) {
    return {
      status: 'empty',
      statusText: validation.statusText,
      formula: '-',
      name: '-',
      type: '-',
      details: validation.details,
      namingAnalysis: [],
      ruleTrace: [],
    }
  }

  if (!validation.isLegal) {
    const formula = computeFormula(molecule)

    return {
      status: 'illegal',
      statusText: validation.statusText,
      formula: formula.formula,
      name: '-',
      type: '-',
      details: validation.details,
      namingAnalysis: [],
      ruleTrace: [],
    }
  }

  if (!validation.isSupported) {
    const formula = computeFormula(molecule)

    return {
      status: 'unsupported',
      statusText: validation.statusText,
      formula: formula.formula,
      name: '-',
      type: '-',
      details: validation.details,
      namingAnalysis: [],
      ruleTrace: [],
    }
  }

  const formula = computeFormula(molecule)
  const naming = nameMolecule(molecule, language)

  if (!naming.supported) {
    return {
      status: 'unsupported',
      statusText: text.unsupported,
      formula: formula.formula,
      name: '-',
      type: '-',
      details: naming.reason ? [naming.reason] : [text.engineFailure],
      namingAnalysis: [],
      ruleTrace: [],
    }
  }

  return {
    status: 'ok',
    statusText: validation.statusText,
    formula: formula.formula,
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
}
