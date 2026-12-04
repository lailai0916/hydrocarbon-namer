import { describe, expect, it } from 'vitest'
import { nameMolecule } from '../namingEngine'
import { above, below, build, chainBonds, ring, ringBonds, zigzag, type BuiltMolecule } from './testUtils'

/**
 * Retained-name tests (§6.3): at least 15 entries from handbook §8.
 * The main name stays systematic; the retained name is a separate field.
 * Molecules are built with different coordinates than the table builders
 * to check the signature is coordinate-independent.
 */

const acidOn = (count: number): BuiltMolecule => {
  const atoms = zigzag(count, 40, 200)
  const oDouble = above(atoms, count - 1, 'O')
  const oSingle = below(atoms, count - 1, 'O')
  return build(atoms, [...chainBonds(count), [count - 1, oDouble, 2], [count - 1, oSingle, 1]])
}

const benzeneWith = (substituents: Array<{ at: number; element: 'C' | 'O' | 'N' }>): BuiltMolecule => {
  const atoms = ring(6, 200, 200, 80)
  const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
  for (const sub of substituents) {
    const [, x, y] = atoms[sub.at]
    const dx = x - 200
    const dy = y - 200
    const len = Math.hypot(dx, dy) || 1
    atoms.push([sub.element, x + (dx / len) * 55, y + (dy / len) * 55])
    bonds.push([sub.at, atoms.length - 1, 1])
  }
  return build(atoms, bonds)
}

const cases: Array<{ label: string; built: BuiltMolecule; mainZh: string; mainEn: string; retainedZh: string; retainedEn: string }> = [
  {
    label: 'formaldehyde',
    built: build([['C', 100, 200], ['O', 170, 200]], [[0, 1, 2]]),
    mainZh: '甲醛',
    mainEn: 'methanal',
    retainedZh: '甲醛',
    retainedEn: 'formaldehyde',
  },
  {
    label: 'acetaldehyde',
    built: (() => {
      const atoms = zigzag(2, 40, 200)
      const o = above(atoms, 1, 'O')
      return build(atoms, [...chainBonds(2), [1, o, 2]])
    })(),
    mainZh: '乙醛',
    mainEn: 'ethanal',
    retainedZh: '乙醛',
    retainedEn: 'acetaldehyde',
  },
  {
    label: 'acetone',
    built: (() => {
      const atoms = zigzag(3, 40, 200)
      const o = above(atoms, 1, 'O')
      return build(atoms, [...chainBonds(3), [1, o, 2]])
    })(),
    mainZh: '2-丙酮',
    mainEn: 'propan-2-one',
    retainedZh: '丙酮',
    retainedEn: 'acetone',
  },
  {
    label: 'formic acid',
    built: build([['C', 100, 200], ['O', 170, 158], ['O', 170, 242]], [[0, 1, 2], [0, 2, 1]]),
    mainZh: '甲酸',
    mainEn: 'methanoic acid',
    retainedZh: '甲酸',
    retainedEn: 'formic acid',
  },
  {
    label: 'acetic acid',
    built: acidOn(2),
    mainZh: '乙酸',
    mainEn: 'ethanoic acid',
    retainedZh: '乙酸',
    retainedEn: 'acetic acid',
  },
  {
    label: 'oxalic acid',
    built: (() => {
      const atoms = zigzag(2, 40, 200)
      const o1 = above(atoms, 0, 'O')
      const o2 = below(atoms, 0, 'O')
      const o3 = above(atoms, 1, 'O')
      const o4 = below(atoms, 1, 'O')
      return build(atoms, [...chainBonds(2), [0, o1, 2], [0, o2, 1], [1, o3, 2], [1, o4, 1]])
    })(),
    mainZh: '乙二酸',
    mainEn: 'ethanedioic acid',
    retainedZh: '草酸',
    retainedEn: 'oxalic acid',
  },
  {
    label: 'glycerol',
    built: (() => {
      const atoms = zigzag(3, 40, 200)
      const o1 = above(atoms, 0, 'O')
      const o2 = above(atoms, 1, 'O')
      const o3 = above(atoms, 2, 'O')
      return build(atoms, [...chainBonds(3), [0, o1, 1], [1, o2, 1], [2, o3, 1]])
    })(),
    mainZh: '丙-1,2,3-三醇',
    mainEn: 'propane-1,2,3-triol',
    retainedZh: '甘油',
    retainedEn: 'glycerol',
  },
  {
    label: 'ethylene glycol',
    built: (() => {
      const atoms = zigzag(2, 40, 200)
      const o1 = above(atoms, 0, 'O')
      const o2 = above(atoms, 1, 'O')
      return build(atoms, [...chainBonds(2), [0, o1, 1], [1, o2, 1]])
    })(),
    mainZh: '乙-1,2-二醇',
    mainEn: 'ethane-1,2-diol',
    retainedZh: '乙二醇',
    retainedEn: 'ethylene glycol',
  },
  {
    label: 'phenol',
    built: benzeneWith([{ at: 0, element: 'O' }]),
    mainZh: '苯酚',
    mainEn: 'phenol',
    retainedZh: '苯酚',
    retainedEn: 'phenol',
  },
  {
    label: 'aniline',
    built: benzeneWith([{ at: 0, element: 'N' }]),
    mainZh: '苯胺',
    mainEn: 'aniline',
    retainedZh: '苯胺',
    retainedEn: 'aniline',
  },
  {
    label: 'toluene',
    built: benzeneWith([{ at: 0, element: 'C' }]),
    mainZh: '甲苯',
    mainEn: 'toluene',
    retainedZh: '甲苯',
    retainedEn: 'toluene',
  },
  {
    label: 'styrene',
    built: (() => {
      const atoms = ring(6, 200, 200, 80)
      const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
      const [, x, y] = atoms[0]
      const dx = x - 200
      const dy = y - 200
      const len = Math.hypot(dx, dy) || 1
      atoms.push(['C', x + (dx / len) * 55, y + (dy / len) * 55])
      const v1 = atoms.length - 1
      bonds.push([0, v1, 1])
      atoms.push(['C', atoms[v1][1] + 52, atoms[v1][2] - 16])
      bonds.push([v1, atoms.length - 1, 2])
      return build(atoms, bonds)
    })(),
    mainZh: '苯乙烯',
    mainEn: 'styrene',
    retainedZh: '苯乙烯',
    retainedEn: 'styrene',
  },
  {
    label: 'urea',
    built: build(
      [
        ['C', 150, 200],
        ['O', 150, 128],
        ['N', 90, 230],
        ['N', 210, 230],
      ],
      [[0, 1, 2], [0, 2, 1], [0, 3, 1]],
    ),
    mainZh: '碳酰二胺',
    mainEn: 'carbonic diamide',
    retainedZh: '尿素',
    retainedEn: 'urea',
  },
  {
    label: 'diethyl ether',
    built: build(
      [
        ['C', 40, 200],
        ['C', 110, 200],
        ['O', 180, 200],
        ['C', 250, 200],
        ['C', 320, 200],
      ],
      [[0, 1, 1], [1, 2, 1], [2, 3, 1], [3, 4, 1]],
    ),
    mainZh: '乙氧基乙烷',
    mainEn: 'ethoxyethane',
    retainedZh: '乙醚',
    retainedEn: 'diethyl ether',
  },
  {
    label: 'chloroform',
    built: build(
      [
        ['C', 150, 200],
        ['Cl', 90, 150],
        ['Cl', 210, 150],
        ['Cl', 150, 260],
      ],
      [[0, 1, 1], [0, 2, 1], [0, 3, 1]],
    ),
    mainZh: '三氯甲烷',
    mainEn: 'trichloromethane',
    retainedZh: '氯仿',
    retainedEn: 'chloroform',
  },
  {
    label: 'lactic acid',
    built: (() => {
      const atoms = zigzag(3, 40, 200)
      const oH = above(atoms, 1, 'O')
      const oDouble = above(atoms, 2, 'O')
      const oSingle = below(atoms, 2, 'O')
      return build(atoms, [...chainBonds(3), [1, oH, 1], [2, oDouble, 2], [2, oSingle, 1]])
    })(),
    mainZh: '2-羟基丙酸',
    mainEn: '2-hydroxypropanoic acid',
    retainedZh: '乳酸',
    retainedEn: 'lactic acid',
  },
  {
    label: 'alanine',
    built: (() => {
      const atoms = zigzag(3, 40, 200)
      const n = above(atoms, 1, 'N')
      const oDouble = above(atoms, 2, 'O')
      const oSingle = below(atoms, 2, 'O')
      return build(atoms, [...chainBonds(3), [1, n, 1], [2, oDouble, 2], [2, oSingle, 1]])
    })(),
    mainZh: '2-氨基丙酸',
    mainEn: '2-aminopropanoic acid',
    retainedZh: '丙氨酸',
    retainedEn: 'alanine',
  },
  {
    label: 'acrylic acid',
    built: (() => {
      const atoms = zigzag(3, 40, 200)
      const oDouble = above(atoms, 2, 'O')
      const oSingle = below(atoms, 2, 'O')
      return build(atoms, [...chainBonds(3, { 0: 2 }), [2, oDouble, 2], [2, oSingle, 1]])
    })(),
    mainZh: '丙-2-烯酸',
    mainEn: 'prop-2-enoic acid',
    retainedZh: '丙烯酸',
    retainedEn: 'acrylic acid',
  },
  {
    label: 'acrylonitrile',
    built: (() => {
      const atoms = zigzag(3, 40, 200)
      atoms.push(['N', atoms[2][1] + 70, atoms[2][2]])
      return build(atoms, [...chainBonds(3, { 0: 2 }), [2, 3, 3]])
    })(),
    mainZh: '丙-2-烯腈',
    mainEn: 'prop-2-enenitrile',
    retainedZh: '丙烯腈',
    retainedEn: 'acrylonitrile',
  },
]

describe('retained names', () => {
  for (const c of cases) {
    it(`${c.label}: main ${c.mainZh} / ${c.mainEn}, retained ${c.retainedZh} / ${c.retainedEn}`, () => {
      const zh = nameMolecule(c.built.molecule, 'zh')
      expect(zh.supported).toBe(true)
      expect(zh.name).toBe(c.mainZh)
      expect(zh.retainedName).toBe(c.retainedZh)
      const en = nameMolecule(c.built.molecule, 'en')
      expect(en.supported).toBe(true)
      expect(en.name).toBe(c.mainEn)
      expect(en.retainedName).toBe(c.retainedEn)
    })
  }

  it('aspirin: main 2-acetoxybenzoic acid, retained 阿司匹林', () => {
    // Benzene + COOH at 0, -O-CO-CH3 at 1 (ortho).
    const atoms = ring(6, 200, 200, 80)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
    const radial = (index: number, element: 'C' | 'O' | 'N'): number => {
      const [, x, y] = atoms[index]
      const dx = x - 200
      const dy = y - 200
      const len = Math.hypot(dx, dy) || 1
      atoms.push([element, x + (dx / len) * 55, y + (dy / len) * 55])
      return atoms.length - 1
    }
    const c = radial(0, 'C')
    bonds.push([0, c, 1])
    atoms.push(['O', atoms[c][1] + 38, atoms[c][2] - 30])
    bonds.push([c, atoms.length - 1, 2])
    atoms.push(['O', atoms[c][1] + 38, atoms[c][2] + 30])
    bonds.push([c, atoms.length - 1, 1])
    const o = radial(1, 'O')
    bonds.push([1, o, 1])
    atoms.push(['C', atoms[o][1] + 48, atoms[o][2] - 18])
    const acylC = atoms.length - 1
    bonds.push([o, acylC, 1])
    atoms.push(['O', atoms[acylC][1] + 36, atoms[acylC][2] - 32])
    bonds.push([acylC, atoms.length - 1, 2])
    atoms.push(['C', atoms[acylC][1] + 36, atoms[acylC][2] + 10])
    bonds.push([acylC, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-乙酰氧基苯甲酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('2-acetoxybenzoic acid')
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('阿司匹林')
    expect(nameMolecule(built.molecule, 'en').retainedName).toBe('aspirin')
  })

  it('(2Z)-but-2-enoic acid is NOT crotonic acid (retained name cleared)', () => {
    const atoms: Array<['C' | 'O', number, number]> = [
      ['C', 170, 350],
      ['C', 200, 300],
      ['C', 270, 300],
      ['C', 300, 350],
    ]
    atoms.push(['O', 342, 316])
    const oDouble = atoms.length - 1
    atoms.push(['O', 342, 384])
    const oSingle = atoms.length - 1
    const built = build(atoms, [[0, 1, 1], [1, 2, 2], [2, 3, 1], [3, oDouble, 2], [3, oSingle, 1]])
    expect(nameMolecule(built.molecule, 'en').name).toBe('(2Z)-but-2-enoic acid')
    expect(nameMolecule(built.molecule, 'en').retainedName).toBeUndefined()
  })
})
