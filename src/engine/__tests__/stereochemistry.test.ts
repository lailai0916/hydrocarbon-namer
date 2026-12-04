import { describe, expect, it } from 'vitest'
import { nameMolecule } from '../namingEngine'
import { analyzeStereo, rsForCenter } from '../stereo'
import { perceive } from '../perception'
import { setBondStereo, stereoBondFrom, upsertBond } from '../../model/moleculeModel'
import type { Element } from '../../types/molecule'
import { above, below, build, chainBonds, zigzag, type BuiltMolecule } from './testUtils'

/**
 * Stereochemistry tests (§6.3): E/Z, cis/trans alias, R/S (wedge/hash),
 * meso-tartaric acid, and unspecified stereo.
 */

/** (2E)-but-2-ene: zigzag gives the trans geometry. */
const eButene = (): BuiltMolecule => build(zigzag(4), chainBonds(4, { 1: 2 }))

/** (2Z)-but-2-ene: double bond horizontal, both CH3 below. */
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
  it('(2E)-but-2-ene', () => {
    const built = eButene()
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2E)-2-丁烯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2E)-but-2-ene')
    expect(nameMolecule(built.molecule, 'zh').cisTransAlias).toBe('反-2-丁烯')
  })

  it('(2Z)-but-2-ene, with a cis alias', () => {
    const built = zButene()
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2Z)-2-丁烯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2Z)-but-2-ene')
    expect(nameMolecule(built.molecule, 'zh').cisTransAlias).toBe('顺-2-丁烯')
    expect(nameMolecule(built.molecule, 'en').cisTransAlias).toBe('cis-but-2-ene')
  })

  it('(2E)-but-2-enoic acid (crotonic acid): E/Z main name, retained name kept', () => {
    const atoms = zigzag(4)
    const oDouble = above(atoms, 3, 'O')
    const oSingle = below(atoms, 3, 'O')
    const built = build(atoms, [...chainBonds(4, { 1: 2 }), [3, oDouble, 2], [3, oSingle, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2E)-丁-2-烯酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2E)-but-2-enoic acid')
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('巴豆酸')
  })
})

describe('R/S', () => {
  it('(2R)-butan-2-ol: -OH on a wedge', () => {
    const built = butanol2('wedge')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2R)-2-丁醇')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2R)-butan-2-ol')
  })

  it('(2S)-butan-2-ol: -OH on a hash', () => {
    const built = butanol2('hash')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2S)-2-丁醇')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2S)-butan-2-ol')
  })

  it('(2R)-lactic acid: -OH on a wedge', () => {
    const built = lacticAcid('wedge')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2R)-2-羟基丙酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2R)-2-hydroxypropanoic acid')
  })

  it('(2S)-lactic acid: -OH on a hash', () => {
    const built = lacticAcid('hash')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2S)-2-羟基丙酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2S)-2-hydroxypropanoic acid')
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

  it('(2S,3S)-tartaric acid: chiral, not meso', () => {
    const built = tartaricAcid('wedge', 'wedge')
    const zh = nameMolecule(built.molecule, 'zh')
    expect(zh.name).toBe('(2S,3S)-2,3-二羟基丁二酸')
    expect(zh.meso).toBe(false)
  })
})


describe('independent wedge and hash regressions', () => {
  const atoms: Array<[Element, number, number]> = [
    ['C', 170, 340], // methyl, lower left
    ['C', 250, 300], // C2, H is implicit
    ['C', 330, 345], // ethyl, lower right
    ['C', 415, 300],
    ['O', 250, 230], // highest priority, above
  ]

  // MOL V2000 + RDKit cross-check: OH > ethyl > methyl > H.
  // With the OH wedge toward the viewer the drawing is R; hash is S.
  it.each([['wedge', 'R'], ['hash', 'S']] as const)(
    'matches an independently assigned 2-butanol canvas sketch (%s → %s)',
    (stereo, configuration) => {
      const plain = build(atoms, chainBonds(4))
      const drawn = upsertBond(plain.molecule, plain.ids[1], plain.ids[4], 1, stereo)
      expect(nameMolecule(drawn, 'en').name).toBe(`(2${configuration})-butan-2-ol`)
      expect(nameMolecule(drawn, 'zh').name).toBe(`(2${configuration})-2-丁醇`)
    },
  )

  it('preserves 2R under canvas rotation, translation, bond lengths and storage order', () => {
    const transformed: Array<[Element, number, number]> = atoms.map(([el, x, y], i) => {
      const stretch = [0.15, 1, 2, 1, 1.8][i]
      return [el, (y - 300) * stretch + 740, -(x - 250) * stretch + 200]
    })
    const b = build(transformed, [...chainBonds(4), [1, 4, 1, 'wedge']])
    const reordered = { atoms: [...b.molecule.atoms].reverse(), bonds: [...b.molecule.bonds].reverse() }
    expect(nameMolecule(reordered, 'en').name).toBe('(2R)-butan-2-ol')
  })

  it('inverts R/S on reflection with the solid wedge still pointing forward', () => {
    const mirrored: Array<[Element, number, number]> = atoms.map(([el, x, y]) => [el, 500 - x, y])
    expect(nameMolecule(build(mirrored, [...chainBonds(4), [1, 4, 1, 'wedge']]).molecule, 'en').name)
      .toBe('(2S)-butan-2-ol')
  })

  it('does not assign the unmarked end of a bond joining two equal-degree stereocentres', () => {
    const t = tartaricAcid('wedge', 'hash')
    const unmarked = { ...t.molecule, bonds: t.molecule.bonds.map((b) => ({
      ...b, stereo: undefined, stereoFrom: undefined,
    })) }
    const m = upsertBond(unmarked, t.ids[2], t.ids[1], 1, 'wedge')
    const p = perceive(m)
    const bond = m.bonds.find((b) => [b.a, b.b].includes(t.ids[1]) && [b.a, b.b].includes(t.ids[2]))!
    const degree = (id: string) => p.adjacency.get(id)?.length ?? 0
    expect(degree(t.ids[1])).toBe(degree(t.ids[2]))
    expect(stereoBondFrom(bond, degree)).toBe(t.ids[2])
    expect(rsForCenter(t.ids[2], p)?.specified).toBe(true)
    expect(rsForCenter(t.ids[1], p)).toEqual({ descriptor: null, specified: false })
    const cleared = upsertBond(m, t.ids[1], t.ids[2], 2)
    expect(cleared.bonds.find((b) => b.id === bond.id)?.stereoFrom).toBeUndefined()
  })

  it('stores the visual narrow end when applying stereo directly to an existing bond', () => {
    const built = build(atoms, [...chainBonds(4), [4, 1, 1]])
    const oh = built.molecule.bonds.at(-1)!
    const marked = setBondStereo(built.molecule, oh.id, 'wedge')
    const saved = marked.bonds.find((b) => b.id === oh.id)!
    expect(saved.stereoFrom).toBe(built.ids[1])
    expect(stereoBondFrom(saved, (id) => id === built.ids[4] ? 4 : 1)).toBe(built.ids[1])
    expect(nameMolecule(marked, 'en').name).toBe('(2R)-butan-2-ol')
    expect(setBondStereo(marked, oh.id, 'none').bonds.at(-1)?.stereoFrom).toBeUndefined()
  })

  it('keeps a single descriptor unnumbered for a single-atom parent', () => {
    const b = build(
      [['C', 250, 300], ['I', 250, 230], ['Br', 320, 300], ['Cl', 250, 355], ['F', 180, 300]],
      [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1, 'hash']],
    )
    // Clockwise I → Br → Cl, with F on the dashed bond pointing away.
    const p = perceive(b.molecule)
    expect(rsForCenter(b.ids[0], p)?.descriptor).toBe('R')
    expect(analyzeStereo([b.ids[0]], () => 1, p).prefix).toBe('(R)-')
  })

  it('does not assign a stereocentre to identical CIP ligands', () => {
    const b = build(zigzag(3).concat([['O', 150, 185]]), [...chainBonds(3), [1, 3, 1, 'wedge']])
    expect(rsForCenter(b.ids[1], perceive(b.molecule))).toBeNull()
    expect(nameMolecule(b.molecule, 'en').name).toBe('propan-2-ol')
  })

  it('is uncertain when projected directions collapse to a line', () => {
    const collinear: Array<[Element, number, number]> = atoms.map(([el, x], i) => [el, i === 4 ? 250 : x, i === 4 ? 235 : 300])
    const b = build(collinear, [...chainBonds(4), [1, 4, 1, 'wedge']])
    expect(rsForCenter(b.ids[1], perceive(b.molecule))).toEqual({ descriptor: null, specified: false })
  })

  it('applies the meso chain tie-break regardless of atom order', () => {
    const b = tartaricAcid('wedge', 'hash')
    const en = nameMolecule({ ...b.molecule, atoms: [...b.molecule.atoms].reverse() }, 'en')
    expect(en.name).toBe('(2R,3S)-2,3-dihydroxybutanedioic acid')
    expect(en.meso).toBe(true)
  })
})

describe('stereo numbering ties', () => {
  it('chooses the Z end on a constitutionally symmetric diene, in either storage order', () => {
    const b = build(
      [['C', 100, 350], ['C', 170, 300], ['C', 240, 300], ['C', 320, 350], ['C', 390, 350], ['C', 460, 400]],
      chainBonds(6, { 1: 2, 3: 2 }),
    )
    for (const atoms of [b.molecule.atoms, [...b.molecule.atoms].reverse()]) {
      expect(nameMolecule({ ...b.molecule, atoms }, 'en').name).toBe('(2Z,4E)-hexa-2,4-diene')
    }
  })

  it('does not offer a cis/trans alias that drops a separate R/S descriptor', () => {
    const b = build(
      [['C', 100, 350], ['C', 170, 300], ['C', 240, 300], ['C', 320, 350], ['C', 390, 300], ['O', 320, 425]],
      [...chainBonds(5, { 1: 2 }), [3, 5, 1, 'wedge']],
    )
    const name = nameMolecule(b.molecule, 'en')
    expect(name.stereochemistry).toMatch(/^\(2[RS],3Z\)-$/)
    expect(name.cisTransAlias).toBeUndefined()
  })
})
