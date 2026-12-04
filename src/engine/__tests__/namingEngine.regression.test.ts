import { describe, expect, it } from 'vitest'
import { nameHydrocarbon } from '../namingEngine'
import { above, below, build, chainBonds, zigzag, type BuiltMolecule } from './testUtils'

/**
 * Regression golden tests (§6.0): lock the current pure-hydrocarbon outputs.
 * These molecules must keep producing exactly these names after the refactor.
 *
 * Note: the 2,6,7-trimethylnonane / 3-ethyl-5-methylheptane cases and the
 * enyne Chinese format (戊-1-烯-4-炔) are asserted as specified in the plan;
 * the two molecules whose output intentionally changes under IUPAC 2013
 * parent selection (4-乙烯基庚烷, 2-乙烯基己-1-醇) are covered separately in
 * parentSelection2013.test.ts and are EXCLUDED from this file.
 */

const cases: Array<{ label: string; built: BuiltMolecule; zh: string; en: string }> = []

cases.push({ label: 'methane', built: build([['C', 100, 300]], []), zh: '甲烷', en: 'methane' })
cases.push({ label: 'ethane', built: build(zigzag(2), chainBonds(2)), zh: '乙烷', en: 'ethane' })

{
  const atoms = zigzag(4)
  const m = above(atoms, 1, 'C')
  cases.push({
    label: '2-methylbutane',
    built: build(atoms, [...chainBonds(4), [1, m, 1]]),
    zh: '2-甲基丁烷',
    en: '2-methylbutane',
  })
}

{
  const atoms = zigzag(5)
  const m1 = above(atoms, 1, 'C')
  const m2 = below(atoms, 2, 'C')
  cases.push({
    label: '2,3-dimethylpentane',
    built: build(atoms, [...chainBonds(5), [1, m1, 1], [2, m2, 1]]),
    zh: '2,3-二甲基戊烷',
    en: '2,3-dimethylpentane',
  })
}

{
  // neopentane: central carbon + 4 methyls
  const atoms: Array<['C', number, number]> = [
    ['C', 300, 300],
    ['C', 225, 245],
    ['C', 375, 245],
    ['C', 225, 355],
    ['C', 375, 355],
  ]
  cases.push({
    label: '2,2-dimethylpropane',
    built: build(atoms, [
      [0, 1, 1],
      [0, 2, 1],
      [0, 3, 1],
      [0, 4, 1],
    ]),
    zh: '2,2-二甲基丙烷',
    en: '2,2-dimethylpropane',
  })
}

cases.push({
  label: 'but-2-ene',
  built: build(zigzag(4), chainBonds(4, { 1: 2 })),
  zh: '2-丁烯',
  en: 'but-2-ene',
})
cases.push({
  label: 'but-2-yne',
  built: build(zigzag(4), chainBonds(4, { 1: 3 })),
  zh: '2-丁炔',
  en: 'but-2-yne',
})
cases.push({
  label: 'pent-1-en-4-yne',
  built: build(zigzag(5), chainBonds(5, { 0: 2, 3: 3 })),
  zh: '戊-1-烯-4-炔',
  en: 'pent-1-en-4-yne',
})

{
  const atoms = zigzag(9)
  const m1 = above(atoms, 1, 'C')
  const m2 = below(atoms, 5, 'C')
  const m3 = above(atoms, 6, 'C')
  cases.push({
    label: '2,6,7-trimethylnonane',
    built: build(atoms, [...chainBonds(9), [1, m1, 1], [5, m2, 1], [6, m3, 1]]),
    zh: '2,6,7-三甲基壬烷',
    en: '2,6,7-trimethylnonane',
  })
}

{
  const atoms = zigzag(7)
  const e1 = above(atoms, 2, 'C')
  const e2 = above(atoms, e1, 'C')
  const m1 = below(atoms, 4, 'C')
  cases.push({
    label: '3-ethyl-5-methylheptane',
    built: build(atoms, [...chainBonds(7), [2, e1, 1], [e1, e2, 1], [4, m1, 1]]),
    zh: '3-乙基-5-甲基庚烷',
    en: '3-ethyl-5-methylheptane',
  })
}

cases.push({
  label: 'buta-1,3-diene',
  built: build(zigzag(4), chainBonds(4, { 0: 2, 2: 2 })),
  zh: '1,3-丁二烯',
  en: 'buta-1,3-diene',
})

{
  const atoms = zigzag(4)
  const m1 = below(atoms, 2, 'C')
  cases.push({
    label: '3-methylbut-1-ene',
    built: build(atoms, [...chainBonds(4, { 0: 2 }), [2, m1, 1]]),
    zh: '3-甲基-1-丁烯',
    en: '3-methylbut-1-ene',
  })
}

describe('hydrocarbon naming regression (golden)', () => {
  for (const c of cases) {
    it(`${c.label}`, () => {
      const zh = nameHydrocarbon(c.built.molecule, 'zh')
      const en = nameHydrocarbon(c.built.molecule, 'en')
      expect(zh.supported).toBe(true)
      expect(en.supported).toBe(true)
      expect(zh.name).toBe(c.zh)
      expect(en.name).toBe(c.en)
    })
  }
})
