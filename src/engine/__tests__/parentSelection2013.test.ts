import { describe, expect, it } from 'vitest'
import { nameMolecule } from '../namingEngine'
import { nameHydrocarbon } from '../namingEngine'
import { above, build, chainBonds, zigzag } from './testUtils'

/**
 * IUPAC 2013 parent-selection changes (§6.4): the old engine used the
 * 1979/1993 order (multiple-bond count BEFORE chain length); IUPAC 2013
 * (P-44) puts chain length first. These molecules intentionally change
 * output, so they are asserted here — NOT in the regression golden tests.
 */

describe('IUPAC 2013 parent selection (chain length before multiple bonds)', () => {
  it('CH3CH2CH2CH(CH=CH2)CH2CH2CH3 -> 4-ethenylheptane (not 3-propylhex-1-ene)', () => {
    // 7-carbon chain with a vinyl branch on C4.
    const atoms = zigzag(7)
    const vinyl = above(atoms, 3, 'C')
    atoms.push(['C', atoms[vinyl][1] + 56, atoms[vinyl][2] - 30])
    const vinylEnd = atoms.length - 1
    const built = build(atoms, [...chainBonds(7), [3, vinyl, 1], [vinyl, vinylEnd, 2]])
    const zh = nameMolecule(built.molecule, 'zh')
    expect(zh.name).toBe('4-乙烯基庚烷')
    expect(zh.name).not.toContain('丙基')
    const en = nameMolecule(built.molecule, 'en')
    expect(en.name).toBe('4-ethenylheptane')
    expect(en.name).not.toContain('propyl')
  })

  it('HO-CH2-CH(Bu)-CH=CH2 -> 2-ethenylhexan-1-ol (not 2-butylbut-3-en-1-ol)', () => {
    // HO-CH2-CH(CH2CH2CH2CH3)-CH=CH2
    const atoms = zigzag(4)
    const o = above(atoms, 0, 'O')
    const butyl = above(atoms, 1, 'C')
    atoms.push(['C', atoms[butyl][1] + 56, atoms[butyl][2] - 30])
    const b2 = atoms.length - 1
    atoms.push(['C', atoms[b2][1] + 56, atoms[b2][2] + 30])
    const b3 = atoms.length - 1
    atoms.push(['C', atoms[b3][1] + 56, atoms[b3][2] - 30])
    const b4 = atoms.length - 1
    const built = build(atoms, [
      ...chainBonds(4, { 2: 2 }),
      [0, o, 1],
      [1, butyl, 1],
      [butyl, b2, 1],
      [b2, b3, 1],
      [b3, b4, 1],
    ])
    const zh = nameMolecule(built.molecule, 'zh')
    expect(zh.name).toBe('2-乙烯基己-1-醇')
    expect(zh.name).not.toContain('丁基')
    const en = nameMolecule(built.molecule, 'en')
    expect(en.name).toBe('2-ethenylhexan-1-ol')
    expect(en.name).not.toContain('butyl')
  })

  it('the old hydrocarbon path now also follows 2013 order', () => {
    // Same skeleton as the first case, through nameHydrocarbon.
    const atoms = zigzag(7)
    const vinyl = above(atoms, 3, 'C')
    atoms.push(['C', atoms[vinyl][1] + 56, atoms[vinyl][2] - 30])
    const vinylEnd = atoms.length - 1
    const built = build(atoms, [...chainBonds(7), [3, vinyl, 1], [vinyl, vinylEnd, 2]])
    expect(nameHydrocarbon(built.molecule, 'zh').name).toBe('4-乙烯基庚烷')
    expect(nameHydrocarbon(built.molecule, 'en').name).toBe('4-ethenylheptane')
  })
})
