import { describe, expect, it } from 'vitest'
import { nameMolecule } from '../namingEngine'
import { above, below, build, chainBonds, zigzag, type BuiltMolecule } from './testUtils'

/**
 * Stereochemistry tests (§6.3): E/Z, cis/trans alias, R/S (wedge/hash),
 * meso-tartaric acid, and unspecified stereo.
 */

/** (E)-but-2-ene: zigzag gives the trans geometry. */
const eButene = (): BuiltMolecule => build(zigzag(4), chainBonds(4, { 1: 2 }))

/** (Z)-but-2-ene: double bond horizontal, both CH3 below. */
const zButene = (): BuiltMolecule => {
  const atoms: Array<['C', number, number]> = [
    ['C', 170, 350],
    ['C', 200, 300],
    ['C', 270, 300],
    ['C', 300, 350],
  ]
  return build(atoms, [[0, 1, 1], [1, 2, 2], [2, 3, 1]])
}

/** 2-butanol with the -OH on a wedge (up) or hash (up) bond from C2. */
const butanol2 = (stereo: 'wedge' | 'hash'): BuiltMolecule => {
  const atoms = zigzag(4)
  const o = above(atoms, 1, 'O')
  return build(atoms, [...chainBonds(4), [1, o, 1, stereo]])
}

/** Lactic acid with the -OH on a wedge / hash bond from C2. */
const lacticAcid = (stereo: 'wedge' | 'hash'): BuiltMolecule => {
  const atoms = zigzag(3)
  const oH = above(atoms, 1, 'O')
  const oDouble = above(atoms, 2, 'O')
  const oSingle = below(atoms, 2, 'O')
  return build(atoms, [...chainBonds(3), [1, oH, 1, stereo], [2, oDouble, 2], [2, oSingle, 1]])
}

/** Tartaric acid: C2-OH up, C3-OH down; stereo given per centre. */
const tartaricAcid = (c2: 'wedge' | 'hash', c3: 'wedge' | 'hash'): BuiltMolecule => {
  const atoms = zigzag(4)
  const o2 = above(atoms, 1, 'O')
  const o3 = below(atoms, 2, 'O')
  const oDouble1 = above(atoms, 0, 'O')
  const oSingle1 = below(atoms, 0, 'O')
  const oDouble4 = above(atoms, 3, 'O')
  const oSingle4 = below(atoms, 3, 'O')
  return build(atoms, [
    ...chainBonds(4),
    [1, o2, 1, c2],
    [2, o3, 1, c3],
    [0, oDouble1, 2],
    [0, oSingle1, 1],
    [3, oDouble4, 2],
    [3, oSingle4, 1],
  ])
}

describe('E/Z and cis/trans', () => {
  it('(E)-but-2-ene', () => {
    const built = eButene()
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(E)-2-丁烯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(E)-but-2-ene')
    expect(nameMolecule(built.molecule, 'zh').cisTransAlias).toBe('反-2-丁烯')
  })

  it('(Z)-but-2-ene, with a cis alias', () => {
    const built = zButene()
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(Z)-2-丁烯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(Z)-but-2-ene')
    expect(nameMolecule(built.molecule, 'zh').cisTransAlias).toBe('顺-2-丁烯')
    expect(nameMolecule(built.molecule, 'en').cisTransAlias).toBe('cis-but-2-ene')
  })

  it('(E)-but-2-enoic acid (crotonic acid): E/Z main name, retained name kept', () => {
    const atoms = zigzag(4)
    const oDouble = above(atoms, 3, 'O')
    const oSingle = below(atoms, 3, 'O')
    const built = build(atoms, [...chainBonds(4, { 1: 2 }), [3, oDouble, 2], [3, oSingle, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(E)-丁-2-烯酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(E)-but-2-enoic acid')
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('巴豆酸')
  })
})

describe('R/S', () => {
  it('(S)-butan-2-ol: -OH on a wedge', () => {
    const built = butanol2('wedge')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(S)-2-丁醇')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(S)-butan-2-ol')
  })

  it('(R)-butan-2-ol: -OH on a hash', () => {
    const built = butanol2('hash')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(R)-2-丁醇')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(R)-butan-2-ol')
  })

  it('(S)-lactic acid: -OH on a wedge', () => {
    const built = lacticAcid('wedge')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(S)-2-羟基丙酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(S)-2-hydroxypropanoic acid')
  })

  it('(R)-lactic acid: -OH on a hash', () => {
    const built = lacticAcid('hash')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(R)-2-羟基丙酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(R)-2-hydroxypropanoic acid')
  })

  it('butan-2-ol without stereo annotation: no R/S, stereo unspecified', () => {
    const atoms = zigzag(4)
    const o = above(atoms, 1, 'O')
    const built = build(atoms, [...chainBonds(4), [1, o, 1]])
    const zh = nameMolecule(built.molecule, 'zh')
    expect(zh.name).toBe('2-丁醇')
    expect(zh.stereochemistry).toBeFalsy()
  })
})

describe('meso', () => {
  it('meso-tartaric acid: (2R,3S), meso, no optical activity', () => {
    const built = tartaricAcid('wedge', 'hash')
    const zh = nameMolecule(built.molecule, 'zh')
    expect(zh.name).toBe('(2R,3S)-2,3-二羟基丁二酸')
    expect(zh.meso).toBe(true)
    const en = nameMolecule(built.molecule, 'en')
    expect(en.name).toBe('(2R,3S)-2,3-dihydroxybutanedioic acid')
    expect(en.meso).toBe(true)
  })

  it('(2R,3R)-tartaric acid: chiral, not meso', () => {
    const built = tartaricAcid('wedge', 'wedge')
    const zh = nameMolecule(built.molecule, 'zh')
    expect(zh.name).toBe('(2R,3R)-2,3-二羟基丁二酸')
    expect(zh.meso).toBe(false)
  })
})
