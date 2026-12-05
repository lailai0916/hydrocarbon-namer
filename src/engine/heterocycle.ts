import type { AtomId, Element } from '../types/molecule'
import { getBondBetween } from '../utils/graphUtils'
import type { PerceivedMolecule, Ring } from './perception'
import type { SubstituentClassifier } from './substituents'
import { compareNumberArray, formatSubstituents, type SubstituentToken } from './namingUtils'
import { analyzeStereo } from './stereo'
import type { Language } from '../i18n'

/**
 * Heterocycle naming: retained-name templates first (furan, thiophene,
 * pyrrole, pyridine, pyrimidine, imidazole, thiazole, pyran, piperidine,
 * morpholine), Hantzsch–Widman as a fallback for single-heteroatom
 * 3–6 membered rings not in the retained list.
 */

export interface HeterocycleTemplate {
  zh: string
  en: string
  /** Element sequence in numbering order (position 1 first). */
  atoms: Element[]
  /** Bond orders around the ring, in the same order (bond i connects atoms[i] to atoms[(i+1)%n]). */
  bonds: number[]
  aromatic: boolean
}

export const HETEROCYCLE_TEMPLATES: HeterocycleTemplate[] = [
  { zh: '呋喃', en: 'furan', atoms: ['O', 'C', 'C', 'C', 'C'], bonds: [2, 1, 2, 1, 1], aromatic: true },
  { zh: '噻吩', en: 'thiophene', atoms: ['S', 'C', 'C', 'C', 'C'], bonds: [2, 1, 2, 1, 1], aromatic: true },
  { zh: '吡咯', en: 'pyrrole', atoms: ['N', 'C', 'C', 'C', 'C'], bonds: [1, 2, 1, 2, 1], aromatic: true },
  { zh: '吡啶', en: 'pyridine', atoms: ['N', 'C', 'C', 'C', 'C', 'C'], bonds: [2, 1, 2, 1, 2, 1], aromatic: true },
  { zh: '嘧啶', en: 'pyrimidine', atoms: ['N', 'C', 'N', 'C', 'C', 'C'], bonds: [1, 2, 1, 2, 1, 2], aromatic: true },
  { zh: '咪唑', en: 'imidazole', atoms: ['N', 'C', 'N', 'C', 'C'], bonds: [1, 2, 1, 2, 1], aromatic: true },
  { zh: '噻唑', en: 'thiazole', atoms: ['S', 'C', 'N', 'C', 'C'], bonds: [1, 2, 1, 2, 1], aromatic: true },
  { zh: '吡喃', en: 'pyran', atoms: ['O', 'C', 'C', 'C', 'C', 'C'], bonds: [1, 2, 1, 2, 1, 1], aromatic: false },
  { zh: '哌啶', en: 'piperidine', atoms: ['N', 'C', 'C', 'C', 'C', 'C'], bonds: [1, 1, 1, 1, 1, 1], aromatic: false },
  { zh: '吗啉', en: 'morpholine', atoms: ['O', 'C', 'C', 'N', 'C', 'C'], bonds: [1, 1, 1, 1, 1, 1], aromatic: false },
]

/** Hantzsch–Widman fallback for single-heteroatom 3–6 membered rings. */
const HW_TABLE: Record<string, { zh: string; en: string }> = {
  'O-3-saturated': { zh: '环氧乙烷', en: 'oxirane' },
  'N-3-saturated': { zh: '氮杂环丙烷', en: 'aziridine' },
  'S-3-saturated': { zh: '硫杂环丙烷', en: 'thiirane' },
  'O-4-saturated': { zh: '氧杂环丁烷', en: 'oxetane' },
  'N-4-saturated': { zh: '氮杂环丁烷', en: 'azetidine' },
  'S-4-saturated': { zh: '硫杂环丁烷', en: 'thietane' },
  'O-5-saturated': { zh: '氧杂环戊烷', en: 'oxolane' },
  'N-5-saturated': { zh: '氮杂环戊烷', en: 'pyrrolidine' },
  'S-5-saturated': { zh: '硫杂环戊烷', en: 'thiolane' },
  'O-6-saturated': { zh: '氧杂环己烷', en: 'oxane' },
  'N-6-saturated': { zh: '氮杂环己烷', en: 'piperidine' },
  'S-6-saturated': { zh: '硫杂环己烷', en: 'thiane' },
  'O-5-unsaturated': { zh: '氧杂环戊二烯', en: 'oxole' },
  'N-5-unsaturated': { zh: '氮杂环戊二烯', en: 'pyrrole' },
  'S-5-unsaturated': { zh: '硫杂环戊二烯', en: 'thiole' },
  'O-6-unsaturated': { zh: '氧杂环己二烯', en: 'pyran' },
  'N-6-unsaturated': { zh: '氮杂环己二烯', en: 'pyridine' },
  'S-6-unsaturated': { zh: '硫杂环己二烯', en: 'thiopyran' },
}

export interface HeterocycleResult {
  name: string
  zhName: string
  enName: string
  parentAtoms: AtomId[]
  heteroPositions: Array<{ element: Element; locant: number }>
  ruleTrace: string[]
  analysis: string[]
  stereoPrefix: string
  cisTransAlias?: string
  meso?: boolean
}

/**
 * Try to name a single ring as a heterocycle. Returns null when the ring
 * is not a (retained or H-W) heterocycle.
 */
export const nameHeterocycle = (
  ring: Ring,
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
  attachment?: RingAttachment,
): HeterocycleResult | null => {
  const { adjacency, atomById } = perceived
  const n = ring.atoms.length
  if (n < 3 || n > 6) return null
  const elements = ring.atoms.map((id) => atomById.get(id)?.element ?? 'C')
  if (!elements.some((e) => e !== 'C')) return null

  const bondOrderAt = (i: number): number => {
    const a = ring.atoms[i]
    const b = ring.atoms[(i + 1) % n]
    return getBondBetween(adjacency, a, b)?.order ?? 1
  }
  const ringBondOrders = ring.atoms.map((_, i) => bondOrderAt(i))

  // Try the retained templates (rotations x directions).
  for (const template of HETEROCYCLE_TEMPLATES) {
    if (template.atoms.length !== n) continue
    if (template.aromatic && !ring.aromatic) continue
    if (!template.aromatic && ring.aromatic) continue
    for (let start = 0; start < n; start += 1) {
      for (const dir of [1, -1]) {
        const ordered = ring.atoms.map((_, i) => ring.atoms[(start + dir * i + n * 2) % n])
        const orderedElements = ordered.map((id) => atomById.get(id)?.element ?? 'C')
        if (!orderedElements.every((e, i) => e === template.atoms[i])) continue
        // Bond orders must match the template (for aromatic rings the
        // Kekulé form may differ; accept either alternating pattern).
        const orderedBonds = ordered.map((_, i) => {
          const a = ordered[i]
          const b = ordered[(i + 1) % n]
          return getBondBetween(adjacency, a, b)?.order ?? 1
        })
        if (template.aromatic) {
          const alternating =
            orderedBonds.every((o, i) => o === template.bonds[i]) ||
            orderedBonds.every((o, i) => o === template.bonds[(i + 1) % n])
          if (!alternating && !orderedBonds.every((o) => o === 1 || o === 2)) continue
        } else if (!orderedBonds.every((o, i) => o === template.bonds[i])) {
          continue
        }
        return finishHeterocycle(template.zh, template.en, ordered, perceived, language, classify, principalGroupAtoms, attachment)
      }
    }
  }

  // Hantzsch–Widman fallback: exactly one heteroatom.
  const heteroIndices = elements.map((e, i) => (e === 'C' ? -1 : i)).filter((i) => i >= 0)
  if (heteroIndices.length === 1) {
    const hetero = elements[heteroIndices[0]]
    const saturated = ringBondOrders.every((o) => o === 1)
    const key = `${hetero}-${n}-${saturated ? 'saturated' : 'unsaturated'}`
    const hw = HW_TABLE[key]
    if (hw) {
      // Numbering: heteroatom is position 1; direction chosen by substituent locants.
      const start = heteroIndices[0]
      const candidates: AtomId[][] = []
      for (const dir of [1, -1]) {
        candidates.push(ring.atoms.map((_, i) => ring.atoms[(start + dir * i + n * 2) % n]))
      }
      const best = pickBestNumbering(candidates, perceived, language, classify, principalGroupAtoms, attachment)
      if (!best) return null
      return finishHeterocycle(hw.zh, hw.en, best, perceived, language, classify, principalGroupAtoms, attachment)
    }
  }

  return null
}

const pickBestNumbering = (
  candidates: AtomId[][],
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
  attachment?: RingAttachment,
): AtomId[] | null => {
  interface Scored {
    ordered: AtomId[]
    locants: number[]
    signature: string
  }
  let best: Scored | null = null
  for (const ordered of candidates) {
    const scored = scoreNumbering(ordered, perceived, language, classify, principalGroupAtoms, attachment)
    if (!scored) continue
    if (
      !best ||
      compareNumberArray(scored.locants, best.locants) < 0 ||
      (compareNumberArray(scored.locants, best.locants) === 0 &&
        scored.signature.localeCompare(best.signature, 'en') < 0)
    ) {
      best = scored
    }
  }
  return best ? best.ordered : null
}

const scoreNumbering = (
  ordered: AtomId[],
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
  attachment?: RingAttachment,
): { ordered: AtomId[]; locants: number[]; signature: string } | null => {
  const tokens = collectRingSubstituents(ordered, perceived, classify, principalGroupAtoms, language, attachment)
  if (!tokens) return null
  const formatted = formatSubstituents(tokens, language)
  return { ordered, locants: formatted.locants, signature: formatted.signature }
}

/** The incoming bond belongs to the parent fragment, not this substituent. */
export interface RingAttachment {
  atom: AtomId
  parent: AtomId
}

/** Substituent tokens for a numbered ring (atoms not in the principal group). */
export const collectRingSubstituents = (
  ordered: AtomId[],
  perceived: PerceivedMolecule,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
  language: Language,
  attachment?: RingAttachment,
): SubstituentToken[] | null => {
  const { adjacency } = perceived
  // Skip neighbours that belong to the same ring SYSTEM as the parent ring
  // (fused/spiro/bridged partners are part of the parent, not substituents).
  // A ring in a DIFFERENT system (e.g. the phenyl of biphenyl) is still a
  // substituent and is classified below. Without this, naming a fused ring
  // recursed forever: the classifier called nameRingSubstituent on the other
  // ring, which collected its substituents, which called the classifier back.
  const systemAtoms = new Set<AtomId>(ordered)
  const first = ordered[0]
  if (first) {
    const system = perceived.ringSystems.find((s) =>
      s.ringIndices.some((idx) => perceived.rings[idx]?.atoms.includes(first)),
    )
    if (system) {
      for (const idx of system.ringIndices) {
        for (const a of perceived.rings[idx]?.atoms ?? []) systemAtoms.add(a)
      }
    }
  }
  const tokens: SubstituentToken[] = []
  for (let i = 0; i < ordered.length; i += 1) {
    const atomId = ordered[i]
    const locant = i + 1
    for (const neighbor of adjacency.get(atomId) ?? []) {
      if (atomId === attachment?.atom && neighbor.atomId === attachment.parent) continue
      if (systemAtoms.has(neighbor.atomId)) continue
      if (principalGroupAtoms.has(neighbor.atomId)) continue
      // A double-bonded O on a ring atom is an oxo substituent (unless the
      // ketone is the principal group, in which case it is in principalGroupAtoms).
      if (neighbor.bond.order === 2 && perceived.atomById.get(neighbor.atomId)?.element === 'O') {
        tokens.push({
          locant,
          name: language === 'en' ? 'oxo' : '氧代',
          sortKey: 'oxo',
        })
        continue
      }
      if (neighbor.bond.order !== 1) continue
      const classified = classify(neighbor.atomId, atomId)
      if (!classified.ok) return null
      tokens.push({ locant, name: classified.name, sortKey: classified.sortKey })
    }
  }
  return tokens
}

const finishHeterocycle = (
  zhBase: string,
  enBase: string,
  ordered: AtomId[],
  perceived: PerceivedMolecule,
  language: Language,
  classify: SubstituentClassifier,
  principalGroupAtoms: Set<AtomId>,
  attachment?: RingAttachment,
): HeterocycleResult | null => {
  const tokens = collectRingSubstituents(ordered, perceived, classify, principalGroupAtoms, language, attachment)
  if (!tokens) return null
  const formatted = formatSubstituents(tokens, language)
  const locantOf = (atomId: AtomId): number => ordered.indexOf(atomId) + 1
  const stereo = analyzeStereo(ordered, locantOf, perceived)
  const heteroPositions = ordered
    .map((id, i) => ({ element: perceived.atomById.get(id)?.element ?? 'C', locant: i + 1 }))
    .filter((h) => h.element !== 'C')

  const base = language === 'en' ? enBase : zhBase
  // A single substituent at position 1 needs no locant (e.g. 2-methylfuran keeps 2-).
  const subText = formatted.text
  const name = subText.length > 0 ? `${subText}-${base}` : base
  const fullName = stereo.prefix ? `${stereo.prefix}${name}` : name

  return {
    name: fullName,
    zhName: language === 'zh' ? fullName : '',
    enName: language === 'en' ? fullName : '',
    parentAtoms: ordered,
    heteroPositions,
    ruleTrace: [
      language === 'en'
        ? `Heterocycle retained name: ${enBase}`
        : `杂环保留名：${zhBase}`,
    ],
    analysis: [
      language === 'en'
        ? `Parent: ${enBase} (heterocycle)`
        : `母体：${zhBase}（杂环）`,
      language === 'en'
        ? `Heteroatoms: ${heteroPositions.map((h) => `${h.element}${h.locant}`).join(', ')}`
        : `杂原子：${heteroPositions.map((h) => `${h.element}${h.locant}`).join('、')}`,
    ],
    stereoPrefix: stereo.prefix,
    cisTransAlias: stereo.cisTransAlias,
    meso: stereo.meso,
  }
}
