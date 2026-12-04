import { describe, expect, it } from 'vitest';
import { nameMolecule } from '../namingEngine';
import {
  above,
  below,
  build,
  chainBonds,
  ring,
  ringBonds,
  zigzag,
} from './testUtils';

/**
 * Edge-case tests (§6.3): the 13 tricky points from the plan, each with
 * an assertion and a reverse assertion (what the name must NOT be).
 */

describe('edge case 1: first point of difference, not the sum', () => {
  it('2,6,7-trimethylnonane (sums tie at 15)', () => {
    // CC(C)CCCCC(C)C(C)CC  -- 2,6,7-trimethylnonane
    const atoms = zigzag(9);
    const m1 = above(atoms, 1, 'C');
    const m2 = above(atoms, 5, 'C');
    const m3 = above(atoms, 6, 'C');
    const built = build(atoms, [
      ...chainBonds(9),
      [1, m1, 1],
      [5, m2, 1],
      [6, m3, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2,6,7-三甲基壬烷');
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '2,6,7-trimethylnonane'
    );
    expect(nameMolecule(built.molecule, 'zh').name).not.toBe(
      '3,4,8-三甲基壬烷'
    );
    expect(nameMolecule(built.molecule, 'en').name).not.toBe(
      '3,4,8-trimethylnonane'
    );
  });
});

describe('edge case 2: alphabetical (IUPAC) vs simple-first (high school)', () => {
  it('3-ethyl-5-methylheptane, high-school variant 3-methyl-5-ethylheptane', () => {
    const atoms = zigzag(7);
    const ethyl = above(atoms, 2, 'C');
    atoms.push(['C', atoms[ethyl][1] + 56, atoms[ethyl][2] - 30]);
    const ethylEnd = atoms.length - 1;
    const methyl = below(atoms, 4, 'C');
    const built = build(atoms, [
      ...chainBonds(7),
      [2, ethyl, 1],
      [ethyl, ethylEnd, 1],
      [4, methyl, 1],
    ]);
    const zh = nameMolecule(built.molecule, 'zh');
    expect(zh.name).toBe('3-乙基-5-甲基庚烷');
    expect(zh.highSchoolVariant).toBe('3-甲基-5-乙基庚烷');
    const en = nameMolecule(built.molecule, 'en');
    expect(en.name).toBe('3-ethyl-5-methylheptane');
    expect(en.highSchoolVariant).toBe('3-methyl-5-ethylheptane');
  });
});

describe('edge case 3: principal group beats the longest chain', () => {
  it('3-ethylhexanoic acid (acid parent beats the hexane chain)', () => {
    // CCCC(CC(=O)O)CC. The longest chain containing the -COOH is 6, so the
    // preferred parent is hexanoic acid with an ethyl at C3 — a propyl at C3
    // of a pentanoic acid always extends the chain, so '3-propylpentanoic
    // acid' can never be the preferred name. The 6-carbon pure hydrocarbon
    // chain (hexane) loses to the acid parent by the principal-group rule.
    const atoms = zigzag(5);
    const propyl = above(atoms, 2, 'C');
    atoms.push(['C', atoms[propyl][1] + 56, atoms[propyl][2] - 30]);
    const p2 = atoms.length - 1;
    atoms.push(['C', atoms[p2][1] + 56, atoms[p2][2] + 30]);
    const p3 = atoms.length - 1;
    const oDouble = above(atoms, 4, 'O');
    const oSingle = below(atoms, 4, 'O');
    const built = build(atoms, [
      ...chainBonds(5),
      [2, propyl, 1],
      [propyl, p2, 1],
      [p2, p3, 1],
      [4, oDouble, 2],
      [4, oSingle, 1],
    ]);
    const zh = nameMolecule(built.molecule, 'zh');
    expect(zh.name).toBe('3-乙基己酸');
    expect(zh.name).not.toContain('己烷');
    const en = nameMolecule(built.molecule, 'en');
    expect(en.name).toBe('3-ethylhexanoic acid');
    expect(en.name).not.toContain('hexane');
  });
});

describe('edge case 4: -COOH / -CHO / -CN carbon is C1, unnumbered', () => {
  it('acetic acid has no 1-', () => {
    const atoms = zigzag(2);
    const oDouble = above(atoms, 1, 'O');
    const oSingle = below(atoms, 1, 'O');
    const built = build(atoms, [
      ...chainBonds(2),
      [1, oDouble, 2],
      [1, oSingle, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('乙酸');
    expect(nameMolecule(built.molecule, 'zh').name).not.toContain('1-');
    expect(nameMolecule(built.molecule, 'en').name).toBe('ethanoic acid');
  });

  it('propanal has no 1-', () => {
    const atoms = zigzag(3);
    const o = above(atoms, 2, 'O');
    const built = build(atoms, [...chainBonds(3), [2, o, 2]]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('丙醛');
    expect(nameMolecule(built.molecule, 'en').name).toBe('propanal');
  });

  it('propanenitrile has no 1-', () => {
    const atoms = zigzag(3);
    atoms.push(['N', atoms[2][1] + 70, atoms[2][2]]);
    const built = build(atoms, [...chainBonds(3), [2, 3, 3]]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('丙腈');
    expect(nameMolecule(built.molecule, 'en').name).toBe('propanenitrile');
  });
});

describe('edge case 5: multi-group downgrading', () => {
  it('3-oxobutanoic acid', () => {
    const atoms = zigzag(4);
    const oKetone = above(atoms, 1, 'O');
    const oDouble = above(atoms, 3, 'O');
    const oSingle = below(atoms, 3, 'O');
    const built = build(atoms, [
      ...chainBonds(4),
      [1, oKetone, 2],
      [3, oDouble, 2],
      [3, oSingle, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('3-氧代丁酸');
    expect(nameMolecule(built.molecule, 'en').name).toBe('3-oxobutanoic acid');
  });

  it('3-sulfopropanoic acid', () => {
    // HOOC-CH2-CH2-SO3H
    const atoms = zigzag(3);
    const oDouble = above(atoms, 2, 'O');
    const oSingle = below(atoms, 2, 'O');
    const s = below(atoms, 0, 'S');
    const so1 = above(atoms, s, 'O');
    const so2 = below(atoms, s, 'O');
    atoms.push(['O', atoms[s][1] + 56, atoms[s][2]]);
    const so3 = atoms.length - 1;
    const built = build(atoms, [
      ...chainBonds(3),
      [2, oDouble, 2],
      [2, oSingle, 1],
      [0, s, 1],
      [s, so1, 2],
      [s, so2, 2],
      [s, so3, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('3-磺基丙酸');
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '3-sulfopropanoic acid'
    );
  });

  it('4-hydroxybenzaldehyde', () => {
    const atoms = ring(6);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(
      6,
      [0, 2, 4]
    ) as Array<[number, number, 1 | 2 | 3]>;
    const radial = (index: number, element: 'C' | 'O'): number => {
      const [, x, y] = atoms[index];
      const dx = x - 320;
      const dy = y - 300;
      const len = Math.hypot(dx, dy) || 1;
      atoms.push([element, x + (dx / len) * 62, y + (dy / len) * 62]);
      return atoms.length - 1;
    };
    const c = radial(0, 'C');
    bonds.push([0, c, 1]);
    atoms.push(['O', atoms[c][1] + 42, atoms[c][2] - 34]);
    bonds.push([c, atoms.length - 1, 2]);
    const o = radial(3, 'O');
    bonds.push([3, o, 1]);
    const built = build(atoms, bonds);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('4-羟基苯甲醛');
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '4-hydroxybenzaldehyde'
    );
  });

  it('2-aminopropanoic acid', () => {
    const atoms = zigzag(3);
    const n = above(atoms, 1, 'N');
    const oDouble = above(atoms, 2, 'O');
    const oSingle = below(atoms, 2, 'O');
    const built = build(atoms, [
      ...chainBonds(3),
      [1, n, 1],
      [2, oDouble, 2],
      [2, oSingle, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-氨基丙酸');
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '2-aminopropanoic acid'
    );
  });
});

describe('edge case 6: esters and N-substitution', () => {
  it('ethyl ethanoate', () => {
    const atoms = zigzag(2);
    const oDouble = above(atoms, 1, 'O');
    const oSingle = below(atoms, 1, 'O');
    atoms.push(['C', atoms[oSingle][1] + 56, atoms[oSingle][2] + 40]);
    const ethylC = atoms.length - 1;
    atoms.push(['C', atoms[ethylC][1] + 70, atoms[ethylC][2]]);
    const ethylEnd = atoms.length - 1;
    const built = build(atoms, [
      ...chainBonds(2),
      [1, oDouble, 2],
      [1, oSingle, 1],
      [oSingle, ethylC, 1],
      [ethylC, ethylEnd, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('乙酸乙酯');
    expect(nameMolecule(built.molecule, 'en').name).toBe('ethyl ethanoate');
  });

  it('N-methylethanamide', () => {
    const atoms = zigzag(2);
    const oDouble = above(atoms, 1, 'O');
    const n = below(atoms, 1, 'N');
    atoms.push(['C', atoms[n][1] + 14, atoms[n][2] + 58]);
    const methyl = atoms.length - 1;
    const built = build(atoms, [
      ...chainBonds(2),
      [1, oDouble, 2],
      [1, n, 1],
      [n, methyl, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('N-甲基乙酰胺');
    expect(nameMolecule(built.molecule, 'en').name).toBe('N-methylethanamide');
    expect(nameMolecule(built.molecule, 'zh').name.startsWith('N-')).toBe(true);
  });

  it('N,N-dimethylaniline: N- prefix first', () => {
    const atoms = ring(6);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(
      6,
      [0, 2, 4]
    ) as Array<[number, number, 1 | 2 | 3]>;
    const [, x, y] = atoms[0];
    const dx = x - 320;
    const dy = y - 300;
    const len = Math.hypot(dx, dy) || 1;
    atoms.push(['N', x + (dx / len) * 62, y + (dy / len) * 62]);
    const n = atoms.length - 1;
    bonds.push([0, n, 1]);
    atoms.push(['C', atoms[n][1] - 40, atoms[n][2] - 44]);
    const m1 = atoms.length - 1;
    bonds.push([n, m1, 1]);
    atoms.push(['C', atoms[n][1] + 40, atoms[n][2] - 44]);
    const m2 = atoms.length - 1;
    bonds.push([n, m2, 1]);
    const built = build(atoms, bonds);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('N,N-二甲基苯胺');
    expect(nameMolecule(built.molecule, 'en').name).toBe('N,N-dimethylaniline');
    expect(nameMolecule(built.molecule, 'zh').name.startsWith('N,N-')).toBe(
      true
    );
  });
});

describe('edge case 7: complex substituents use bis/tris (双/三)', () => {
  it('CC(CC(C)C)C(CC(C)C)C is 2,4,5,7-tetramethyloctane, not a bis-butane', () => {
    // CC(CC(C)C)C(CC(C)C)C. The longest chain is 8 (octane), so the
    // preferred parent is octane with four methyls — the '2,3-bis(2-
    // methylpropyl)butane' parent is not the longest chain (PubChem IUPAC
    // name for this SMILES is 2,4,5,7-tetramethyloctane).
    const atoms = zigzag(4);
    const bonds: Array<[number, number, 1 | 2 | 3]> = [...chainBonds(4)];
    const branch = (chainIndex: number): void => {
      const ch2 = above(atoms, chainIndex, 'C');
      const ch = above(atoms, ch2, 'C');
      const m1 = above(atoms, ch, 'C');
      const m2 = below(atoms, ch, 'C');
      bonds.push([chainIndex, ch2, 1], [ch2, ch, 1], [ch, m1, 1], [ch, m2, 1]);
    };
    branch(1);
    branch(2);
    const built = build(atoms, bonds);
    const zh = nameMolecule(built.molecule, 'zh');
    expect(zh.name).toBe('2,4,5,7-四甲基辛烷');
    expect(zh.name).not.toContain('丁烷');
    const en = nameMolecule(built.molecule, 'en');
    expect(en.name).toBe('2,4,5,7-tetramethyloctane');
    expect(en.name).not.toContain('butane');
  });

  it('1,4-bis(2-methylpropyl)benzene: two identical complex substituents', () => {
    // Benzene with an isobutyl (-CH2-CH(CH3)2) at each para position: the
    // benzene parent really is the parent, and the two identical complex
    // substituents take bis / 双 (not di / 二).
    const atoms = ring(6, 200, 200, 80);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(
      6,
      [0, 2, 4]
    ) as Array<[number, number, 1 | 2 | 3]>;
    const branch = (chainIndex: number): void => {
      const ch2 = above(atoms, chainIndex, 'C');
      const ch = above(atoms, ch2, 'C');
      const m1 = above(atoms, ch, 'C');
      const m2 = below(atoms, ch, 'C');
      bonds.push([chainIndex, ch2, 1], [ch2, ch, 1], [ch, m1, 1], [ch, m2, 1]);
    };
    branch(0);
    branch(3);
    const built = build(atoms, bonds);
    const zh = nameMolecule(built.molecule, 'zh');
    expect(zh.name).toBe('1,4-双（2-甲基丙基）苯');
    expect(zh.name).not.toContain('二（2-甲基丙基）');
    const en = nameMolecule(built.molecule, 'en');
    expect(en.name).toBe('1,4-bis(2-methylpropyl)benzene');
    expect(en.name).not.toContain('di(2-methylpropyl)');
  });
});

describe('edge case 8: enyne double-bond priority', () => {
  it('pent-1-en-4-yne, not pent-4-en-1-yne', () => {
    const atoms = zigzag(5);
    const built = build(atoms, chainBonds(5, { 0: 2, 3: 3 }));
    expect(nameMolecule(built.molecule, 'zh').name).toBe('戊-1-烯-4-炔');
    expect(nameMolecule(built.molecule, 'en').name).toBe('pent-1-en-4-yne');
    expect(nameMolecule(built.molecule, 'zh').name).not.toBe('戊-4-烯-1-炔');
  });
});

describe('edge case 9: E/Z vs cis/trans divergence', () => {
  it('(2E)-2-chloro-2-butene, cis alias (both CH3 below, Cl above)', () => {
    const atoms: Array<['C' | 'Cl', number, number]> = [
      ['C', 170, 350], // CH3 on C2, below
      ['C', 200, 300], // C2
      ['C', 270, 300], // C3
      ['C', 300, 350], // CH3 on C3, below
      ['Cl', 170, 250], // Cl on C2, above
    ];
    const built = build(atoms, [
      [0, 1, 1],
      [1, 2, 2],
      [2, 3, 1],
      [1, 4, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2E)-2-氯-2-丁烯');
    // IUPAC PIN is 2-chlorobut-2-ene (PubChem); '2-chloro-2-butene' is the common name.
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '(2E)-2-chlorobut-2-ene'
    );
    expect(nameMolecule(built.molecule, 'zh').cisTransAlias).toBe(
      '顺-2-氯-2-丁烯'
    );
  });

  it('(2Z)-2-chloro-2-butene, trans alias (CH3 groups on opposite sides)', () => {
    const atoms: Array<['C' | 'Cl', number, number]> = [
      ['C', 170, 350], // CH3 on C2, below
      ['C', 200, 300], // C2
      ['C', 270, 300], // C3
      ['C', 300, 250], // CH3 on C3, above
      ['Cl', 170, 250], // Cl on C2, above
    ];
    const built = build(atoms, [
      [0, 1, 1],
      [1, 2, 2],
      [2, 3, 1],
      [1, 4, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2Z)-2-氯-2-丁烯');
    // IUPAC PIN is 2-chlorobut-2-ene (PubChem); '2-chloro-2-butene' is the common name.
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '(2Z)-2-chlorobut-2-ene'
    );
    expect(nameMolecule(built.molecule, 'zh').cisTransAlias).toBe(
      '反-2-氯-2-丁烯'
    );
  });
});

describe('edge case 10: meso-tartaric acid', () => {
  it('(2R,3S)-2,3-dihydroxybutanedioic acid, meso', () => {
    const atoms = zigzag(4);
    const o2 = above(atoms, 1, 'O');
    const o3 = below(atoms, 2, 'O');
    const oDouble1 = above(atoms, 0, 'O');
    const oSingle1 = below(atoms, 0, 'O');
    const oDouble4 = above(atoms, 3, 'O');
    const oSingle4 = below(atoms, 3, 'O');
    const built = build(atoms, [
      ...chainBonds(4),
      [1, o2, 1, 'wedge'],
      [2, o3, 1, 'hash'],
      [0, oDouble1, 2],
      [0, oSingle1, 1],
      [3, oDouble4, 2],
      [3, oSingle4, 1],
    ]);
    const zh = nameMolecule(built.molecule, 'zh');
    expect(zh.name).toBe('(2R,3S)-2,3-二羟基丁二酸');
    expect(zh.meso).toBe(true);
    const en = nameMolecule(built.molecule, 'en');
    expect(en.name).toBe('(2R,3S)-2,3-dihydroxybutanedioic acid');
    expect(en.meso).toBe(true);
  });

  it('(2S,3S) control: chiral, not meso', () => {
    const atoms = zigzag(4);
    const o2 = above(atoms, 1, 'O');
    const o3 = below(atoms, 2, 'O');
    const oDouble1 = above(atoms, 0, 'O');
    const oSingle1 = below(atoms, 0, 'O');
    const oDouble4 = above(atoms, 3, 'O');
    const oSingle4 = below(atoms, 3, 'O');
    const built = build(atoms, [
      ...chainBonds(4),
      [1, o2, 1, 'wedge'],
      [2, o3, 1, 'wedge'],
      [0, oDouble1, 2],
      [0, oSingle1, 1],
      [3, oDouble4, 2],
      [3, oSingle4, 1],
    ]);
    const zh = nameMolecule(built.molecule, 'zh');
    expect(zh.name).toBe('(2S,3S)-2,3-二羟基丁二酸');
    expect(zh.meso).toBe(false);
  });
});

describe('edge case 11: bridged / spiro / saturated fused', () => {
  it('bicyclo[2.2.1]heptane', () => {
    const atoms: Array<['C', number, number]> = [
      ['C', 200, 200],
      ['C', 400, 200],
      ['C', 250, 120],
      ['C', 350, 120],
      ['C', 250, 280],
      ['C', 350, 280],
      ['C', 300, 200],
    ];
    const built = build(atoms, [
      [0, 2, 1],
      [2, 3, 1],
      [3, 1, 1],
      [0, 4, 1],
      [4, 5, 1],
      [5, 1, 1],
      [0, 6, 1],
      [6, 1, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('双环[2.2.1]庚烷');
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      'bicyclo[2.2.1]heptane'
    );
  });

  it('spiro[4.5]decane', () => {
    const atoms = ring(5, 260, 300, 80);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(5) as Array<
      [number, number, 1 | 2 | 3]
    >;
    const [, x0, y0] = atoms[0];
    const [, x1, y1] = atoms[1];
    const [, x4, y4] = atoms[4];
    const cx = (x1 + x4) / 2;
    const cy = (y1 + y4) / 2;
    const dirX = x0 - cx;
    const dirY = y0 - cy;
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len;
    const ny = dirY / len;
    const centreX = x0 + nx * 80;
    const centreY = y0 + ny * 80;
    const newAtoms: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const angle = Math.atan2(-ny, -nx) + ((i + 1) * 2 * Math.PI) / 6;
      atoms.push([
        'C',
        centreX + 80 * Math.cos(angle),
        centreY + 80 * Math.sin(angle),
      ]);
      newAtoms.push(atoms.length - 1);
    }
    bonds.push([0, newAtoms[0], 1]);
    for (let i = 0; i < newAtoms.length - 1; i += 1)
      bonds.push([newAtoms[i], newAtoms[i + 1], 1]);
    bonds.push([newAtoms[newAtoms.length - 1], 0, 1]);
    const built = build(atoms, bonds);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('螺[4.5]癸烷');
    expect(nameMolecule(built.molecule, 'en').name).toBe('spiro[4.5]decane');
  });

  it('decahydronaphthalene (saturated fused)', () => {
    const atoms = ring(6);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(6) as Array<
      [number, number, 1 | 2 | 3]
    >;
    const e1 = atoms.length;
    atoms.push(['C', 484.6, 205]);
    const e2 = atoms.length;
    atoms.push(['C', 566.9, 252.5]);
    const e3 = atoms.length;
    atoms.push(['C', 566.9, 347.5]);
    const e4 = atoms.length;
    atoms.push(['C', 484.6, 395]);
    bonds.push([2, e1, 1], [e1, e2, 1], [e2, e3, 1], [e3, e4, 1], [e4, 1, 1]);
    const built = build(atoms, bonds);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('十氢化萘');
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      'decahydronaphthalene'
    );
  });
});

describe('edge case 12: heterocycle numbering O>S>N, ring as substituent, merged locants', () => {
  it('morpholine: O1, N4', () => {
    // O-CH2-CH2-NH-CH2-CH2- (6-ring)
    const atoms: Array<['C' | 'O' | 'N', number, number]> = [
      ['O', 320, 205],
      ['C', 402, 252],
      ['C', 402, 347],
      ['N', 320, 395],
      ['C', 237, 347],
      ['C', 237, 252],
    ];
    const built = build(atoms, ringBonds(6));
    expect(nameMolecule(built.molecule, 'zh').name).toBe('吗啉');
    expect(nameMolecule(built.molecule, 'en').name).toBe('morpholine');
  });

  it('thiazole: S1, N3', () => {
    // S-C=N-C=C (5-ring)
    const atoms: Array<['C' | 'S' | 'N', number, number]> = [
      ['S', 320, 205],
      ['C', 402, 252],
      ['N', 402, 347],
      ['C', 320, 395],
      ['C', 237, 347],
    ];
    const built = build(atoms, [
      [0, 1, 1],
      [1, 2, 2],
      [2, 3, 1],
      [3, 4, 2],
      [4, 0, 1],
    ]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('噻唑');
    expect(nameMolecule(built.molecule, 'en').name).toBe('thiazole');
  });

  it('2-phenylacetic acid: benzene as a substituent', () => {
    const atoms = ring(6);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(
      6,
      [0, 2, 4]
    ) as Array<[number, number, 1 | 2 | 3]>;
    const [, x, y] = atoms[0];
    const dx = x - 320;
    const dy = y - 300;
    const len = Math.hypot(dx, dy) || 1;
    atoms.push(['C', x + (dx / len) * 62, y + (dy / len) * 62]);
    const ch2 = atoms.length - 1;
    bonds.push([0, ch2, 1]);
    atoms.push(['C', atoms[ch2][1] + 62, atoms[ch2][2]]);
    const carbonyl = atoms.length - 1;
    bonds.push([ch2, carbonyl, 1]);
    atoms.push(['O', atoms[carbonyl][1] + 42, atoms[carbonyl][2] - 34]);
    bonds.push([carbonyl, atoms.length - 1, 2]);
    atoms.push(['O', atoms[carbonyl][1] + 42, atoms[carbonyl][2] + 34]);
    bonds.push([carbonyl, atoms.length - 1, 1]);
    const built = build(atoms, bonds);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-苯基乙酸');
    expect(nameMolecule(built.molecule, 'en').name).toBe('2-phenylacetic acid');
  });

  it('2,3-dimethylbutane: locants merged, not 2-methyl-3-methyl', () => {
    const atoms = zigzag(4);
    const m1 = above(atoms, 1, 'C');
    const m2 = below(atoms, 2, 'C');
    const built = build(atoms, [...chainBonds(4), [1, m1, 1], [2, m2, 1]]);
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2,3-二甲基丁烷');
    expect(nameMolecule(built.molecule, 'en').name).toBe('2,3-dimethylbutane');
    expect(nameMolecule(built.molecule, 'zh').name).not.toContain(
      '2-甲基-3-甲基'
    );
  });
});

describe('edge case 13: retained names', () => {
  it('formaldehyde: main methanal, retained formaldehyde', () => {
    const built = build(
      [
        ['C', 100, 300],
        ['O', 170, 300],
      ],
      [[0, 1, 2]]
    );
    expect(nameMolecule(built.molecule, 'en').name).toBe('methanal');
    expect(nameMolecule(built.molecule, 'en').retainedName).toBe(
      'formaldehyde'
    );
    expect(nameMolecule(built.molecule, 'zh').name).toBe('甲醛');
  });

  it('acetic acid: main ethanoic acid, retained acetic acid', () => {
    const atoms = zigzag(2);
    const oDouble = above(atoms, 1, 'O');
    const oSingle = below(atoms, 1, 'O');
    const built = build(atoms, [
      ...chainBonds(2),
      [1, oDouble, 2],
      [1, oSingle, 1],
    ]);
    expect(nameMolecule(built.molecule, 'en').name).toBe('ethanoic acid');
    expect(nameMolecule(built.molecule, 'en').retainedName).toBe('acetic acid');
  });

  it('glycerol: main propane-1,2,3-triol, retained glycerol', () => {
    const atoms = zigzag(3);
    const o1 = above(atoms, 0, 'O');
    const o2 = above(atoms, 1, 'O');
    const o3 = above(atoms, 2, 'O');
    const built = build(atoms, [
      ...chainBonds(3),
      [0, o1, 1],
      [1, o2, 1],
      [2, o3, 1],
    ]);
    expect(nameMolecule(built.molecule, 'en').name).toBe('propane-1,2,3-triol');
    expect(nameMolecule(built.molecule, 'en').retainedName).toBe('glycerol');
    expect(nameMolecule(built.molecule, 'zh').name).toBe('丙-1,2,3-三醇');
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('甘油');
  });

  it('aspirin: main 2-acetoxybenzoic acid, retained aspirin', () => {
    const atoms = ring(6);
    const bonds: Array<[number, number, 1 | 2 | 3]> = ringBonds(
      6,
      [0, 2, 4]
    ) as Array<[number, number, 1 | 2 | 3]>;
    const radial = (index: number, element: 'C' | 'O'): number => {
      const [, x, y] = atoms[index];
      const dx = x - 320;
      const dy = y - 300;
      const len = Math.hypot(dx, dy) || 1;
      atoms.push([element, x + (dx / len) * 62, y + (dy / len) * 62]);
      return atoms.length - 1;
    };
    const c = radial(0, 'C');
    bonds.push([0, c, 1]);
    atoms.push(['O', atoms[c][1] + 42, atoms[c][2] - 34]);
    bonds.push([c, atoms.length - 1, 2]);
    atoms.push(['O', atoms[c][1] + 42, atoms[c][2] + 34]);
    bonds.push([c, atoms.length - 1, 1]);
    const o = radial(1, 'O');
    bonds.push([1, o, 1]);
    atoms.push(['C', atoms[o][1] + 52, atoms[o][2] - 20]);
    const acylC = atoms.length - 1;
    bonds.push([o, acylC, 1]);
    atoms.push(['O', atoms[acylC][1] + 88, atoms[acylC][2] - 52]);
    bonds.push([acylC, atoms.length - 1, 2]);
    atoms.push(['C', atoms[acylC][1] + 88, atoms[acylC][2] + 12]);
    bonds.push([acylC, atoms.length - 1, 1]);
    const built = build(atoms, bonds);
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '2-acetoxybenzoic acid'
    );
    expect(nameMolecule(built.molecule, 'en').retainedName).toBe('aspirin');
    expect(nameMolecule(built.molecule, 'zh').name).toBe('2-乙酰氧基苯甲酸');
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('阿司匹林');
  });

  it('crotonic acid: main (2E)-but-2-enoic acid, retained crotonic acid', () => {
    const atoms = zigzag(4);
    const oDouble = above(atoms, 3, 'O');
    const oSingle = below(atoms, 3, 'O');
    const built = build(atoms, [
      ...chainBonds(4, { 1: 2 }),
      [3, oDouble, 2],
      [3, oSingle, 1],
    ]);
    expect(nameMolecule(built.molecule, 'en').name).toBe(
      '(2E)-but-2-enoic acid'
    );
    expect(nameMolecule(built.molecule, 'en').retainedName).toBe(
      'crotonic acid'
    );
    expect(nameMolecule(built.molecule, 'zh').name).toBe('(2E)-丁-2-烯酸');
    expect(nameMolecule(built.molecule, 'zh').retainedName).toBe('巴豆酸');
  });
});
