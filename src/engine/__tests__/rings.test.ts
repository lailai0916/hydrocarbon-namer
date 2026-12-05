import { describe, expect, it } from 'vitest'
import { nameMolecule } from '../namingEngine'
import { analyzeMolecule } from '../analysisEngine'
import { build, ring, ringBonds, type BuiltMolecule } from './testUtils'

/**
 * Ring tests (§6.3): cycloalkanes / cycloalkenes, substituted benzenes,
 * fused systems, ring parents with suffix groups, and a ring as a
 * substituent (2-phenylacetic acid).
 */

/** A benzene ring (Kekulé) with radial substituents at given ring indices. */
const benzeneWith = (
  substituents: Array<{ at: number; element: 'C' | 'O' | 'N'; extra?: (atoms: Array<['C' | 'O' | 'N' | 'S' | 'F' | 'Cl' | 'Br' | 'I', number, number]>, root: number) => Array<[number, number, 1 | 2 | 3]> }>,
): BuiltMolecule => {
  const atoms = ring(6)
  const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
  for (const sub of substituents) {
    const [, x, y] = atoms[sub.at]
    const cx = 320
    const cy = 300
    const dx = x - cx
    const dy = y - cy
    const len = Math.hypot(dx, dy) || 1
    atoms.push([sub.element, x + (dx / len) * 62, y + (dy / len) * 62])
    const root = atoms.length - 1
    bonds.push([sub.at, root, 1])
    if (sub.extra) bonds.push(...sub.extra(atoms, root))
  }
  return build(atoms, bonds)
}

/** A cycloalkane / cycloalkene ring with radial substituents. */
const cycloWith = (
  size: number,
  doubleAt: number[],
  substituents: Array<{ at: number; element: 'C' | 'O' | 'N' | 'S'; order?: 1 | 2 }>,
): BuiltMolecule => {
  const atoms = ring(size)
  const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(size, doubleAt) as Array<[number, number, 1 | 2 | 3]>
  for (const sub of substituents) {
    const [, x, y] = atoms[sub.at]
    const cx = 320
    const cy = 300
    const dx = x - cx
    const dy = y - cy
    const len = Math.hypot(dx, dy) || 1
    atoms.push([sub.element, x + (dx / len) * 62, y + (dy / len) * 62])
    const root = atoms.length - 1
    bonds.push([sub.at, root, sub.order ?? 1])
  }
  return build(atoms, bonds)
}

const cases: Array<{ label: string; built: BuiltMolecule; zh: string; en: string }> = [
  {
    label: 'cyclopropane',
    built: build(ring(3), ringBonds(3)),
    zh: '环丙烷',
    en: 'cyclopropane',
  },
  {
    label: 'cyclohexane',
    built: build(ring(6), ringBonds(6)),
    zh: '环己烷',
    en: 'cyclohexane',
  },
  {
    label: '1,3-dimethylcyclohexane',
    built: cycloWith(6, [], [{ at: 0, element: 'C' }, { at: 2, element: 'C' }]),
    zh: '1,3-二甲基环己烷',
    en: '1,3-dimethylcyclohexane',
  },
  {
    label: '3-methylcyclohexene',
    built: cycloWith(6, [0], [{ at: 2, element: 'C' }]),
    zh: '3-甲基环己烯',
    en: '3-methylcyclohexene',
  },
  {
    label: 'toluene',
    built: benzeneWith([{ at: 0, element: 'C' }]),
    zh: '甲苯',
    en: 'toluene',
  },
  {
    label: 'o-xylene',
    built: benzeneWith([{ at: 0, element: 'C' }, { at: 1, element: 'C' }]),
    zh: '1,2-二甲基苯',
    en: '1,2-dimethylbenzene',
  },
  {
    label: 'm-xylene',
    built: benzeneWith([{ at: 0, element: 'C' }, { at: 2, element: 'C' }]),
    zh: '1,3-二甲基苯',
    en: '1,3-dimethylbenzene',
  },
  {
    label: 'p-xylene',
    built: benzeneWith([{ at: 0, element: 'C' }, { at: 3, element: 'C' }]),
    zh: '1,4-二甲基苯',
    en: '1,4-dimethylbenzene',
  },
  {
    label: '1,3,5-trimethylbenzene',
    built: benzeneWith([{ at: 0, element: 'C' }, { at: 2, element: 'C' }, { at: 4, element: 'C' }]),
    zh: '1,3,5-三甲基苯',
    en: '1,3,5-trimethylbenzene',
  },
  {
    label: 'cyclohexanone',
    built: cycloWith(6, [], [{ at: 0, element: 'O', order: 2 }]),
    zh: '环己酮',
    en: 'cyclohexanone',
  },
]

describe('ring naming', () => {
  for (const c of cases) {
    it(`${c.label}: ${c.zh} / ${c.en}`, () => {
      const zh = nameMolecule(c.built.molecule, 'zh')
      expect(zh.supported).toBe(true)
      expect(zh.name).toBe(c.zh)
      const en = nameMolecule(c.built.molecule, 'en')
      expect(en.supported).toBe(true)
      expect(en.name).toBe(c.en)
    })
  }

  it('naphthalene', () => {
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [1, 3, 5]) as Array<[number, number, 1 | 2 | 3]>
    const e1 = atoms.length
    atoms.push(['C', 484.6, 205])
    const e2 = atoms.length
    atoms.push(['C', 566.9, 252.5])
    const e3 = atoms.length
    atoms.push(['C', 566.9, 347.5])
    const e4 = atoms.length
    atoms.push(['C', 484.6, 395])
    bonds.push([2, e1, 1], [e1, e2, 2], [e2, e3, 1], [e3, e4, 2], [e4, 1, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('萘')
    expect(nameMolecule(built.molecule, 'en').name).toBe('naphthalene')
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('萘')
  })

  it('1-methylnaphthalene', () => {
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [1, 3, 5]) as Array<[number, number, 1 | 2 | 3]>
    const e1 = atoms.length
    atoms.push(['C', 484.6, 205])
    const e2 = atoms.length
    atoms.push(['C', 566.9, 252.5])
    const e3 = atoms.length
    atoms.push(['C', 566.9, 347.5])
    const e4 = atoms.length
    atoms.push(['C', 484.6, 395])
    bonds.push([2, e1, 1], [e1, e2, 2], [e2, e3, 1], [e3, e4, 2], [e4, 1, 1])
    // Methyl on the alpha carbon (atom 0, adjacent to bridgehead 1).
    const [, x, y] = atoms[0]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push(['C', x + (dx / len) * 62, y + (dy / len) * 62])
    bonds.push([0, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('1-甲基萘')
    expect(nameMolecule(built.molecule, 'en').name).toBe('1-methylnaphthalene')
  })

  it('2-naphthol: fused parent with an -OH suffix', () => {
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [1, 3, 5]) as Array<[number, number, 1 | 2 | 3]>
    const e1 = atoms.length
    atoms.push(['C', 484.6, 205])
    const e2 = atoms.length
    atoms.push(['C', 566.9, 252.5])
    const e3 = atoms.length
    atoms.push(['C', 566.9, 347.5])
    const e4 = atoms.length
    atoms.push(['C', 484.6, 395])
    bonds.push([2, e1, 1], [e1, e2, 2], [e2, e3, 1], [e3, e4, 2], [e4, 1, 1])
    // -OH on a beta carbon (atom 5, adjacent to alpha atom 0 and bridgehead 4).
    const [, x, y] = atoms[5]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push(['O', x + (dx / len) * 62, y + (dy / len) * 62])
    bonds.push([5, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('萘-2-酚')
    expect(nameMolecule(built.molecule, 'en').name).toBe('naphthalen-2-ol')
  })

  it('benzoic acid: benzene parent with a -COOH suffix', () => {
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
    const [, x, y] = atoms[0]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push(['C', x + (dx / len) * 62, y + (dy / len) * 62])
    const c = atoms.length - 1
    bonds.push([0, c, 1])
    atoms.push(['O', atoms[c][1] + 42, atoms[c][2] - 34])
    bonds.push([c, atoms.length - 1, 2])
    atoms.push(['O', atoms[c][1] + 42, atoms[c][2] + 34])
    bonds.push([c, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('苯甲酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('benzoic acid')
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('苯甲酸')
  })

  it('2-phenylacetic acid: ring as a substituent, chain parent', () => {
    // Ph-CH2-COOH
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
    const [, x, y] = atoms[0]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push(['C', x + (dx / len) * 62, y + (dy / len) * 62])
    const ch2 = atoms.length - 1
    bonds.push([0, ch2, 1])
    atoms.push(['C', atoms[ch2][1] + 62, atoms[ch2][2]])
    const carbonyl = atoms.length - 1
    bonds.push([ch2, carbonyl, 1])
    atoms.push(['O', atoms[carbonyl][1] + 42, atoms[carbonyl][2] - 34])
    bonds.push([carbonyl, atoms.length - 1, 2])
    atoms.push(['O', atoms[carbonyl][1] + 42, atoms[carbonyl][2] + 34])
    bonds.push([carbonyl, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-苯基乙酸')
    expect(nameMolecule(built.molecule, 'en').name).toBe('2-phenylacetic acid')
  })

  it('spiro[4.5]decane', () => {
    // Two rings sharing one atom: a 5-ring and a 6-ring.
    const atoms = ring(5, 260, 300, 80)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(5) as Array<[number, number, 1 | 2 | 3]>
    // Second ring shares atom 0; add 5 new atoms forming a 6-ring.
    const [, x0, y0] = atoms[0]
    const [, x1, y1] = atoms[1]
    const [, x4, y4] = atoms[4]
    // Place the new ring on the far side of atom 0 (away from the first ring).
    const cx = (x1 + x4) / 2
    const cy = (y1 + y4) / 2
    const dirX = x0 - cx
    const dirY = y0 - cy
    const len = Math.hypot(dirX, dirY) || 1
    const nx = dirX / len
    const ny = dirY / len
    // Hexagon vertices around a centre offset from atom 0 along (nx, ny).
    const centreX = x0 + nx * 80
    const centreY = y0 + ny * 80
    const newAtoms: number[] = []
    for (let i = 0; i < 5; i += 1) {
      const angle = Math.atan2(-ny, -nx) + ((i + 1) * 2 * Math.PI) / 6
      atoms.push(['C', centreX + 80 * Math.cos(angle), centreY + 80 * Math.sin(angle)])
      newAtoms.push(atoms.length - 1)
    }
    // Bonds: atom0 - new0 - new1 - new2 - new3 - new4 - atom0.
    bonds.push([0, newAtoms[0], 1])
    for (let i = 0; i < newAtoms.length - 1; i += 1) bonds.push([newAtoms[i], newAtoms[i + 1], 1])
    bonds.push([newAtoms[newAtoms.length - 1], 0, 1])
    const built = build(atoms, bonds)
    expect(nameMolecule(built.molecule, 'zh').name).toBe('螺[4.5]癸烷')
    expect(nameMolecule(built.molecule, 'en').name).toBe('spiro[4.5]decane')
  })

  it('bicyclo[2.2.1]heptane (norbornane)', () => {
    // Bridgeheads B1, B2; bridges of 2, 2, 1 atoms.
    const atoms: Array<['C', number, number]> = [
      ['C', 200, 200], // B1 (0)
      ['C', 400, 200], // B2 (1)
      ['C', 250, 120], // bridge A (2)
      ['C', 350, 120], // bridge A (3)
      ['C', 250, 280], // bridge B (4)
      ['C', 350, 280], // bridge B (5)
      ['C', 300, 200], // bridge C, 1 atom (6)
    ]
    const built = build(atoms, [
      [0, 2, 1],
      [2, 3, 1],
      [3, 1, 1],
      [0, 4, 1],
      [4, 5, 1],
      [5, 1, 1],
      [0, 6, 1],
      [6, 1, 1],
    ])
    expect(nameMolecule(built.molecule, 'zh').name).toBe('双环[2.2.1]庚烷')
    expect(nameMolecule(built.molecule, 'en').name).toBe('bicyclo[2.2.1]heptane')
  })
})

/** Para-linked benzene rings, as drawn with the editor's ring tool. */
const linkedBenzenes = (count: number): BuiltMolecule => {
  const atoms: Parameters<typeof build>[0] = []
  const bonds: Parameters<typeof build>[1] = []
  for (let i = 0; i < count; i += 1) {
    const first = atoms.length
    atoms.push(...ring(6, 100 + 220 * i, 300, 90, 0))
    for (const [a, b, order] of ringBonds(6, [0, 2, 4])) {
      bonds.push([first + a, first + b, order])
    }
    if (i > 0) bonds.push([first - 6, first + 3, 1])
  }
  return build(atoms, bonds)
}

describe('single-bond-linked ring substituents', () => {
  it('names three benzene rings from the same entry point as the editor', () => {
    const { molecule } = linkedBenzenes(3)
    expect(analyzeMolecule(molecule, 'en')).toMatchObject({
      status: 'ok', name: '1,4-diphenylbenzene', formula: 'C18H14',
    })
    expect(analyzeMolecule(molecule, 'zh')).toMatchObject({
      status: 'ok', name: '1,4-二苯基苯', formula: 'C18H14',
    })
  })

  it('retains a different substituent on the attachment atom', () => {
    const atoms = [...ring(6, 100, 300, 90, 0), ...ring(6, 320, 300, 90, 0)]
    atoms.push(['C', 220, 375])
    const bonds: Parameters<typeof build>[1] = [...ringBonds(6, [0, 2, 4])]
    bonds.push(...ringBonds(6).map(([a, b, order]): [number, number, typeof order] => [a + 6, b + 6, order]))
    bonds.push([0, 9, 1], [9, 12, 1])
    const { molecule } = build(atoms, bonds)
    expect(analyzeMolecule(molecule, 'en')).toMatchObject({
      status: 'ok', formula: 'C13H18', name: '(1-methyl-cyclohexyl)benzene',
    })
  })

  it('completes analysis of ten linked rings without dropping the molecule', () => {
    const { molecule } = linkedBenzenes(10)
    expect(analyzeMolecule(molecule, 'en')).toMatchObject({ status: 'ok', formula: 'C60H42' })

    // A pyridine at one end exercises the linked heterocycle path too.
    const mixed = { ...molecule, atoms: molecule.atoms.map((a, i) => i === 1 ? { ...a, element: 'N' as const } : a) }
    expect(analyzeMolecule(mixed, 'en')).toMatchObject({ status: 'ok', formula: 'C59H41N' })
  })
})
