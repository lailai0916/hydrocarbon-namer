import { describe, expect, it } from 'vitest'
import { nameMolecule } from '../namingEngine'
import { above, below, build, chainBonds, zigzag, type BuiltMolecule } from './testUtils'
import { FUNCTIONAL_GROUPS } from '../../model/functionalGroups'

/**
 * Functional-group tests (§6.3): priority table spot checks, and naming
 * of ester / amide / acyl halide / anhydride / thiol / halo / nitro.
 */

describe('functional group priority table', () => {
  it('orders carboxylic acid > sulfonic acid > anhydride > ester > acyl halide > amide > nitrile > aldehyde > ketone > phenol > alcohol > amine > thiol > ether', () => {
    const order = [
      'carboxylic-acid',
      'sulfonic-acid',
      'anhydride',
      'ester',
      'acyl-halide',
      'amide',
      'nitrile',
      'aldehyde',
      'ketone',
      'phenol',
      'alcohol',
      'amine',
      'thiol',
      'ether',
    ] as const
    for (let i = 0; i < order.length - 1; i += 1) {
      expect(FUNCTIONAL_GROUPS[order[i]].priority).toBeGreaterThan(FUNCTIONAL_GROUPS[order[i + 1]].priority)
    }
  })

  it('gives halo / nitro the lowest seniority (substituent only)', () => {
    expect(FUNCTIONAL_GROUPS.halo.priority).toBe(10)
    expect(FUNCTIONAL_GROUPS.nitro.priority).toBe(10)
    expect(FUNCTIONAL_GROUPS.alkene.priority).toBe(20)
  })
})

/** -COOH on the last carbon of a zigzag chain. */
const acidOn = (count: number): BuiltMolecule => {
  const atoms = zigzag(count)
  const oDouble = above(atoms, count - 1, 'O')
  const oSingle = below(atoms, count - 1, 'O')
  return build(atoms, [...chainBonds(count), [count - 1, oDouble, 2], [count - 1, oSingle, 1]])
}

/** -CHO on the last carbon of a zigzag chain. */
const aldehydeOn = (count: number): BuiltMolecule => {
  const atoms = zigzag(count)
  const o = above(atoms, count - 1, 'O')
  return build(atoms, [...chainBonds(count), [count - 1, o, 2]])
}

/** -CN on the last carbon of a zigzag chain. */
const nitrileOn = (count: number): BuiltMolecule => {
  const atoms = zigzag(count)
  atoms.push(['N', atoms[count - 1][1] + 70, atoms[count - 1][2]])
  return build(atoms, [...chainBonds(count), [count - 1, count, 3]])
}

const cases: Array<{ label: string; built: BuiltMolecule; zh: string; en: string; principalGroup?: string }> = [
  { label: 'acetic acid', built: acidOn(2), zh: '乙酸', en: 'ethanoic acid', principalGroup: 'carboxylic-acid' },
  { label: 'propanoic acid', built: acidOn(3), zh: '丙酸', en: 'propanoic acid', principalGroup: 'carboxylic-acid' },
  { label: 'acetaldehyde', built: aldehydeOn(2), zh: '乙醛', en: 'ethanal', principalGroup: 'aldehyde' },
  { label: 'propanal', built: aldehydeOn(3), zh: '丙醛', en: 'propanal', principalGroup: 'aldehyde' },
  { label: 'acetonitrile', built: nitrileOn(2), zh: '乙腈', en: 'ethanenitrile', principalGroup: 'nitrile' },
  { label: 'propanenitrile', built: nitrileOn(3), zh: '丙腈', en: 'propanenitrile', principalGroup: 'nitrile' },
]

describe('functional group naming', () => {
  for (const c of cases) {
    it(`${c.label}: ${c.zh} / ${c.en}`, () => {
      const zh = nameMolecule(c.built.molecule, 'zh')
      expect(zh.supported).toBe(true)
      expect(zh.name).toBe(c.zh)
      if (c.principalGroup) expect(zh.principalGroup).toBe(c.principalGroup)
      const en = nameMolecule(c.built.molecule, 'en')
      expect(en.supported).toBe(true)
      expect(en.name).toBe(c.en)
      if (c.principalGroup) expect(en.principalGroup).toBe(c.principalGroup)
    })
  }

  it('butan-2-one: ketone suffix with locant', () => {
    const atoms = zigzag(4)
    const o = above(atoms, 1, 'O')
    const built = build(atoms, [...chainBonds(4), [1, o, 2]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-丁酮')
    expect(nameMolecule(built.molecule, 'en').name).toBe('butan-2-one')
  })

  it('butan-2-ol: alcohol suffix with locant', () => {
    const atoms = zigzag(4)
    const o = above(atoms, 1, 'O')
    const built = build(atoms, [...chainBonds(4), [1, o, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-丁醇')
    expect(nameMolecule(built.molecule, 'en').name).toBe('butan-2-ol')
    expect(nameMolecule(built.molecule, 'zh').principalGroup).toBe('alcohol')
  })

  it('propan-2-amine: amine suffix with locant', () => {
    const atoms = zigzag(3)
    const n = above(atoms, 1, 'N')
    const built = build(atoms, [...chainBonds(3), [1, n, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-丙胺')
    expect(nameMolecule(built.molecule, 'en').name).toBe('propan-2-amine')
  })

  it('ethane-1-thiol: thiol suffix', () => {
    const atoms = zigzag(2)
    const s = above(atoms, 1, 'S')
    const built = build(atoms, [...chainBonds(2), [1, s, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('1-乙硫醇')
    expect(nameMolecule(built.molecule, 'en').name).toBe('ethane-1-thiol')
  })

  it('ethyl ethanoate: ester (acid part + alkoxy)', () => {
    // CH3-C(=O)-O-CH2-CH3
    const atoms = zigzag(2)
    const oDouble = above(atoms, 1, 'O')
    const oSingle = below(atoms, 1, 'O')
    atoms.push(['C', atoms[oSingle][1] + 56, atoms[oSingle][2] + 40])
    const ethylC = atoms.length - 1
    atoms.push(['C', atoms[ethylC][1] + 70, atoms[ethylC][2]])
    const ethylEnd = atoms.length - 1
    const built = build(atoms, [
      ...chainBonds(2),
      [1, oDouble, 2],
      [1, oSingle, 1],
      [oSingle, ethylC, 1],
      [ethylC, ethylEnd, 1],
    ])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('乙酸乙酯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('ethyl ethanoate')
  })

  it('N-methylethanamide: amide with an N-substituent', () => {
    // CH3-C(=O)-NH-CH3
    const atoms = zigzag(2)
    const oDouble = above(atoms, 1, 'O')
    const n = below(atoms, 1, 'N')
    atoms.push(['C', atoms[n][1] + 14, atoms[n][2] + 58])
    const methyl = atoms.length - 1
    const built = build(atoms, [...chainBonds(2), [1, oDouble, 2], [1, n, 1], [n, methyl, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('N-甲基乙酰胺')
    expect(nameMolecule(built.molecule, 'en').name).toBe('N-methylethanamide')
  })

  it('ethanoyl chloride: acyl halide', () => {
    // CH3-C(=O)-Cl
    const atoms = zigzag(2)
    const oDouble = above(atoms, 1, 'O')
    const cl = below(atoms, 1, 'Cl')
    const built = build(atoms, [...chainBonds(2), [1, oDouble, 2], [1, cl, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('乙酰氯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('ethanoyl chloride')
  })

  it('acetic anhydride: symmetric anhydride', () => {
    // CH3-C(=O)-O-C(=O)-CH3
    const atoms = zigzag(2)
    const oDouble1 = above(atoms, 1, 'O')
    const oBridge = below(atoms, 1, 'O')
    atoms.push(['C', atoms[oBridge][1] + 56, atoms[oBridge][2] + 40])
    const c2 = atoms.length - 1
    const oDouble2 = above(atoms, c2, 'O')
    atoms.push(['C', atoms[c2][1] + 70, atoms[c2][2]])
    const ch3 = atoms.length - 1
    const built = build(atoms, [
      ...chainBonds(2),
      [1, oDouble1, 2],
      [1, oBridge, 1],
      [oBridge, c2, 1],
      [c2, oDouble2, 2],
      [c2, ch3, 1],
    ])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('乙酸酐')
    expect(nameMolecule(built.molecule, 'en').name).toBe('acetic anhydride')
  })

  it('3-oxobutanoic acid: acid outranks ketone (oxo prefix)', () => {
    // CH3-CO-CH2-COOH
    const atoms = zigzag(4)
    const oKetone = above(atoms, 1, 'O')
    const oDouble = above(atoms, 3, 'O')
    const oSingle = below(atoms, 3, 'O')
    const built = build(atoms, [
      ...chainBonds(4),
      [1, oKetone, 2],
      [3, oDouble, 2],
      [3, oSingle, 1],
    ])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('3-氧代丁酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('3-oxobutanoic acid')
    expect(nameMolecule(built.molecule, 'zh').principalGroup).toBe('carboxylic-acid')
  })

  it('2-aminopropanoic acid: acid outranks amine (amino prefix)', () => {
    // CH3-CH(NH2)-COOH
    const atoms = zigzag(3)
    const n = above(atoms, 1, 'N')
    const oDouble = above(atoms, 2, 'O')
    const oSingle = below(atoms, 2, 'O')
    const built = build(atoms, [...chainBonds(3), [1, n, 1], [2, oDouble, 2], [2, oSingle, 1]])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-氨基丙酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('2-aminopropanoic acid')
  })

  it('propane-1-sulfonic acid: sulfonic acid suffix', () => {
    // CH3-CH2-CH2-SO3H
    const atoms = zigzag(3)
    const s = above(atoms, 2, 'S')
    const o1 = above(atoms, s, 'O')
    const o2 = below(atoms, s, 'O')
    atoms.push(['O', atoms[s][1] + 56, atoms[s][2]])
    const o3 = atoms.length - 1
    const built = build(atoms, [
      ...chainBonds(3),
      [2, s, 1],
      [s, o1, 2],
      [s, o2, 2],
      [s, o3, 1],
    ])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('丙-1-磺酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('propane-1-sulfonic acid')
  })
})
