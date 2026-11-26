import type { Molecule } from '../types/molecule'
import type { Language } from '../i18n'
import { findConnectedComponents, getBondKey } from '../utils/graphUtils'
import { perceive } from './perception'
import type { Element } from '../types/molecule'

export interface ValidationResult {
  isEmpty: boolean
  isLegal: boolean
  isSupported: boolean
  statusText: string
  details: string[]
}

const makeResult = (partial: Omit<ValidationResult, 'isEmpty'> & { isEmpty?: boolean }): ValidationResult => {
  return {
    isEmpty: partial.isEmpty ?? false,
    isLegal: partial.isLegal,
    isSupported: partial.isSupported,
    statusText: partial.statusText,
    details: partial.details,
  }
}

/** Elements the general namer supports. */
export const SUPPORTED_ELEMENTS: Element[] = ['C', 'O', 'N', 'S', 'F', 'Cl', 'Br', 'I']

/** Maximum ring count (SSSR) before the structure is out of scope. */
export const MAX_RINGS = 12

const copy = {
  en: {
    empty: 'Add atoms and bonds to the canvas.',
    unsupported: 'This structure is outside the supported scope and cannot currently be named.',
    illegal: 'The structure is invalid and cannot be named.',
    unknownAtom: 'A bond is connected to an unknown atom.',
    selfBond: 'An atom cannot be bonded to itself.',
    duplicateBond: 'Only one bond may exist between the same pair of atoms.',
    valence: (id: string) => `Atom ${id} has a total valence greater than its standard value.`,
    disconnected: 'The structure contains multiple disconnected fragments.',
    unknownElement: (element: string) => `Element ${element} is not supported yet (P, Se, Si, B and metals are out of scope).`,
    tooManyRings: (count: number) => `Too many rings (${count}); at most ${MAX_RINGS} are supported.`,
    valid: 'The structure is valid and can be named.',
  },
  zh: {
    empty: '请在画板中添加原子并连键',
    unsupported: '当前结构不属于支持范围，暂不支持命名。',
    illegal: '结构非法，无法命名',
    unknownAtom: '存在连接到未知原子的化学键。',
    selfBond: '同一原子不能与自身成键。',
    duplicateBond: '同一对原子之间只能存在一条键。',
    valence: (id: string) => `原子 ${id} 的总价超过标准价。`,
    disconnected: '当前图包含多个不连通片段。',
    unknownElement: (element: string) => `暂不支持 ${element} 元素（P、Se、Si、B 及金属元素不在支持范围内）。`,
    tooManyRings: (count: number) => `环数过多（${count} 个），最多支持 ${MAX_RINGS} 个环。`,
    valid: '结构合法，可命名',
  },
} as const

export const validateMolecule = (molecule: Molecule, language: Language = 'en'): ValidationResult => {
  const text = copy[language]
  if (molecule.atoms.length === 0) {
    return makeResult({
      isEmpty: true,
      isLegal: true,
      isSupported: true,
      statusText: text.empty,
      details: [],
    })
  }

  const atomIdSet = new Set(molecule.atoms.map((atom) => atom.id))
  const bondPairSet = new Set<string>()

  for (const bond of molecule.bonds) {
    if (!atomIdSet.has(bond.a) || !atomIdSet.has(bond.b)) {
      return makeResult({
        isLegal: false,
        isSupported: false,
        statusText: text.illegal,
        details: [text.unknownAtom],
      })
    }

    if (bond.a === bond.b) {
      return makeResult({
        isLegal: false,
        isSupported: false,
        statusText: text.illegal,
        details: [text.selfBond],
      })
    }

    const key = getBondKey(bond.a, bond.b)
    if (bondPairSet.has(key)) {
      return makeResult({
        isLegal: false,
        isSupported: false,
        statusText: text.illegal,
        details: [text.duplicateBond],
      })
    }

    bondPairSet.add(key)
  }

  // Unknown elements (P / Se / Si / B / metals) are legal but unsupported.
  const supported = new Set<string>(SUPPORTED_ELEMENTS)
  for (const atom of molecule.atoms) {
    if (!supported.has(atom.element)) {
      return makeResult({
        isLegal: true,
        isSupported: false,
        statusText: text.unsupported,
        details: [text.unknownElement(atom.element)],
      })
    }
  }

  const components = findConnectedComponents(molecule)
  if (components.length > 1) {
    return makeResult({
      isLegal: false,
      isSupported: false,
      statusText: text.illegal,
      details: [text.disconnected],
    })
  }

  // Valence (nitro N and sulfonic S(VI) are special-cased in perception).
  const perceived = perceive(molecule)
  if (perceived.valenceOverflow.length > 0) {
    return makeResult({
      isLegal: false,
      isSupported: false,
      statusText: text.illegal,
      details: perceived.valenceOverflow.map((id) => text.valence(id.slice(0, 6))),
    })
  }

  // Ring count limit (rings themselves are supported now).
  if (perceived.rings.length > MAX_RINGS) {
    return makeResult({
      isLegal: true,
      isSupported: false,
      statusText: text.unsupported,
      details: [text.tooManyRings(perceived.rings.length)],
    })
  }

  return makeResult({
    isLegal: true,
    isSupported: true,
    statusText: text.valid,
    details: [],
  })
}
