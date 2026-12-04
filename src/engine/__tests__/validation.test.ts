import { describe, expect, it } from 'vitest'
import type { Element } from '../../types/molecule'
import { nameMolecule } from '../namingEngine'
import { computeFormula } from '../formulaEngine'
import { validateMolecule } from '../validationEngine'
import { analyzeMolecule } from '../analysisEngine'
import { above, below, build, chainBonds, ring, ringBonds, zigzag, type BuiltMolecule } from './testUtils'

/**
 * Validation tests (§6.3): 14 molecules, Chinese + English, covering the
 * full-element Hill formula, the valence rules (nitro / sulfonic
 * exceptions), rings now allowed, and unsupported elements.
 */

const acidOn = (count: number): BuiltMolecule => {
  const atoms = zigzag(count)
  const oDouble = above(atoms, count - 1, 'O')
  const oSingle = below(atoms, count - 1, 'O')
  return build(atoms, [...chainBonds(count), [count - 1, oDouble, 2], [count - 1, oSingle, 1]])
}

const benzeneWith = (substituents: Array<{ at: number; element: 'C' | 'O' | 'N' | 'S' | 'Cl' }>): BuiltMolecule => {
  const atoms = ring(6)
  const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
  for (const sub of substituents) {
    const [, x, y] = atoms[sub.at]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push([sub.element, x + (dx / len) * 62, y + (dy / len) * 62])
    bonds.push([sub.at, atoms.length - 1, 1])
  }
  return build(atoms, bonds)
}

describe('molecular formula (Hill order)', () => {
  it('nitrobenzene C6H5NO2', () => {
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
    const [, x, y] = atoms[0]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push(['N', x + (dx / len) * 62, y + (dy / len) * 62])
    const n = atoms.length - 1
    bonds.push([0, n, 1])
    atoms.push(['O', atoms[n][1] - 30, atoms[n][2] - 44])
    bonds.push([n, atoms.length - 1, 2])
    atoms.push(['O', atoms[n][1] + 30, atoms[n][2] - 44])
    bonds.push([n, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(computeFormula(built.molecule).formula).toBe('C6H5NO2')
    expect(nameMolecule(built.molecule, 'zh').name).toBe('硝基苯')
    expect(nameMolecule(built.molecule, 'en').name).toBe('nitrobenzene')
  })

  it('ethyl ethanoate C4H8O2', () => {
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
    expect(computeFormula(built.molecule).formula).toBe('C4H8O2')
  })

  it('N-methylethanamide C3H7NO', () => {
    const atoms = zigzag(2)
    const oDouble = above(atoms, 1, 'O')
    const n = below(atoms, 1, 'N')
    atoms.push(['C', atoms[n][1] + 14, atoms[n][2] + 58])
    const methyl = atoms.length - 1
    const built = build(atoms, [...chainBonds(2), [1, oDouble, 2], [1, n, 1], [n, methyl, 1]])
    expect(computeFormula(built.molecule).formula).toBe('C3H7NO')
  })

  it('acetic acid C2H4O2', () => {
    expect(computeFormula(acidOn(2).molecule).formula).toBe('C2H4O2')
  })

  it('benzene C6H6', () => {
    expect(computeFormula(benzeneWith([]).molecule).formula).toBe('C6H6')
  })

  it('chloroform CHCl3 (C first, H second, then alphabetical)', () => {
    const built = build(
      [
        ['C', 200, 300],
        ['Cl', 140, 250],
        ['Cl', 260, 250],
        ['Cl', 200, 360],
      ],
      [[0, 1, 1], [0, 2, 1], [0, 3, 1]],
    )
    expect(computeFormula(built.molecule).formula).toBe('CHCl3')
  })
})

describe('validation', () => {
  it('rings are allowed now (cyclohexane is valid)', () => {
    const built = build(ring(6), ringBonds(6))
    const result = validateMolecule(built.molecule, 'zh')
    expect(result.isLegal).toBe(true)
    expect(result.isSupported).toBe(true)
  })

  it('benzene is valid', () => {
    const built = benzeneWith([])
    const result = validateMolecule(built.molecule, 'en')
    expect(result.isLegal).toBe(true)
    expect(result.isSupported).toBe(true)
  })

  it('nitro nitrogen (bond order sum 4) is legal', () => {
    const atoms = ring(6)
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6, [0, 2, 4]) as Array<[number, number, 1 | 2 | 3]>
    const [, x, y] = atoms[0]
    const dx = x - 320
    const dy = y - 300
    const len = Math.hypot(dx, dy) || 1
    atoms.push(['N', x + (dx / len) * 62, y + (dy / len) * 62])
    const n = atoms.length - 1
    bonds.push([0, n, 1])
    atoms.push(['O', atoms[n][1] - 30, atoms[n][2] - 44])
    bonds.push([n, atoms.length - 1, 2])
    atoms.push(['O', atoms[n][1] + 30, atoms[n][2] - 44])
    bonds.push([n, atoms.length - 1, 1])
    const built = build(atoms, bonds)
    expect(validateMolecule(built.molecule, 'zh').isLegal).toBe(true)
  })

  it('sulfonic sulfur(VI) (bond order sum 6) is legal', () => {
    const atoms = zigzag(3)
    const s = above(atoms, 2, 'S')
    const o1 = above(atoms, s, 'O')
    const o2 = below(atoms, s, 'O')
    atoms.push(['O', atoms[s][1] + 56, atoms[s][2]])
    const o3 = atoms.length - 1
    const built = build(atoms, [...chainBonds(3), [2, s, 1], [s, o1, 2], [s, o2, 2], [s, o3, 1]])
    expect(validateMolecule(built.molecule, 'zh').isLegal).toBe(true)
  })

  it('carbon with valence 5 is illegal', () => {
    const built = build(
      [
        ['C', 200, 300],
        ['C', 140, 250],
        ['C', 260, 250],
        ['C', 140, 350],
        ['C', 260, 350],
        ['C', 200, 220],
      ],
      [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1], [0, 5, 1]],
    )
    expect(validateMolecule(built.molecule, 'zh').isLegal).toBe(false)
  })

  it('phosphorus is unsupported (not illegal), with a specific reason', () => {
    // 'P' is not a supported Element, so the atoms array is cast through
    // unknown: the point is that validation reports it as unsupported.
    const built = build(
      [
        ['C', 200, 300],
        ['P', 270, 300],
      ] as unknown as Array<[Element, number, number]>,
      [[0, 1, 1]],
    )
    const result = validateMolecule(built.molecule, 'zh')
    expect(result.isLegal).toBe(true)
    expect(result.isSupported).toBe(false)
    expect(result.details.join('')).toContain('P')
  })

  it('disconnected fragments are illegal', () => {
    const built = build(
      [
        ['C', 100, 300],
        ['C', 170, 300],
        ['C', 400, 300],
      ],
      [[0, 1, 1]],
    )
    expect(validateMolecule(built.molecule, 'zh').isLegal).toBe(false)
  })

  it('empty molecule is empty', () => {
    const result = validateMolecule({ atoms: [], bonds: [] }, 'zh')
    expect(result.isEmpty).toBe(true)
  })
})

describe('analysis pipeline', () => {
  it('ethyl ethanoate: full analysis with principal group and parent kind', () => {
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
    const zh = analyzeMolecule(built.molecule, 'zh')
    expect(zh.status).toBe('ok')
    expect(zh.name).toBe('乙酸乙酯')
    expect(zh.formula).toBe('C4H8O2')
    expect(zh.principalGroup).toBe('ester')
    expect(zh.parentKind).toBe('chain')
    const en = analyzeMolecule(built.molecule, 'en')
    expect(en.name).toBe('ethyl ethanoate')
  })

  it('benzoic acid: ring parent, retained name shown', () => {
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
    const zh = analyzeMolecule(built.molecule, 'zh')
    expect(zh.status).toBe('ok')
    expect(zh.name).toBe('苯甲酸')
    expect(zh.formula).toBe('C7H6O2')
    expect(zh.parentKind).toBe('benzene')
    expect(zh.retainedName).toBe('苯甲酸')
  })
})
