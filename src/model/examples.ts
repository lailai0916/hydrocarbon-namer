import { PHANE_EXAMPLES } from './phaneExamples';
/**
 * Example gallery data (§5.4): the 14 validation molecules plus one
 * representative molecule per tricky edge case (§6.3).
 *
 * The constructions share the same moleculeBuilder helpers as the tests
 * (zigzag / ring / ringBonds / chainBonds / above / below), so the gallery
 * and the test suite cannot drift apart in builder vocabulary.
 */
import type { Molecule } from '../types/molecule';
import {
  above,
  below,
  buildMolecule,
  chainBonds,
  ring,
  ringBonds,
  zigzag,
} from './moleculeBuilder';

export interface ExampleMolecule {
  id: string;
  group: 'validation' | 'edge';
  /** Structure shorthand shown on the card. */
  formula: string;
  zh: string;
  en: string;
  /** Short note shown under the name (what the example demonstrates). */
  noteZh?: string;
  noteEn?: string;
  build: () => Molecule;
}

type BondTuple =
  [number, number, 1 | 2 | 3] | [number, number, 1 | 2 | 3, 'wedge' | 'hash'];

const mol = (
  atoms: Array<
    ['C' | 'O' | 'N' | 'S' | 'F' | 'Cl' | 'Br' | 'I', number, number]
  >,
  bonds: BondTuple[]
): Molecule =>
  buildMolecule(
    atoms,
    bonds as Array<[number, number, 1 | 2 | 3, 'wedge' | 'hash' | undefined]>
  ).molecule;

/** -COOH on the last carbon of a zigzag chain. */
const acidOn = (count: number): Molecule => {
  const atoms = zigzag(count);
  const oDouble = above(atoms, count - 1, 'O');
  const oSingle = below(atoms, count - 1, 'O');
  return mol(atoms, [
    ...chainBonds(count),
    [count - 1, oDouble, 2],
    [count - 1, oSingle, 1],
  ]);
};

/** -NO2 on a ring atom, laid out radially. Returns the N index. */
const nitroOnRing = (
  atoms: Array<
    ['C' | 'O' | 'N' | 'S' | 'F' | 'Cl' | 'Br' | 'I', number, number]
  >,
  index: number,
  cx: number,
  cy: number
): number => {
  const [, x, y] = atoms[index];
  const dx = x - cx;
  const dy = y - cy;
  const len = Math.hypot(dx, dy) || 1;
  atoms.push(['N', x + (dx / len) * 62, y + (dy / len) * 62]);
  const n = atoms.length - 1;
  atoms.push(['O', atoms[n][1] - 30, atoms[n][2] - 44]);
  atoms.push(['O', atoms[n][1] + 30, atoms[n][2] - 44]);
  return n;
};

/** -COOH on a ring atom: a carbonyl C radially out, then =O and -OH on it. Returns the carbonyl C index. */
const carboxyOnRing = (
  atoms: Array<
    ['C' | 'O' | 'N' | 'S' | 'F' | 'Cl' | 'Br' | 'I', number, number]
  >,
  index: number,
  cx: number,
  cy: number
): number => {
  const [, x, y] = atoms[index];
  const dx = x - cx;
  const dy = y - cy;
  const len = Math.hypot(dx, dy) || 1;
  atoms.push(['C', x + (dx / len) * 62, y + (dy / len) * 62]);
  const c = atoms.length - 1;
  atoms.push(['O', atoms[c][1] + 42, atoms[c][2] - 34]);
  atoms.push(['O', atoms[c][1] + 42, atoms[c][2] + 34]);
  return c;
};

const VALIDATION: ExampleMolecule[] = [
  {
    id: 'v-hydroxybutanoic-acid',
    group: 'validation',
    formula: 'CH3-CH(OH)-CH2-COOH',
    zh: '3-羟基丁酸',
    en: '3-hydroxybutanoic acid',
    build: () => {
      const atoms = zigzag(4);
      const oDouble = above(atoms, 3, 'O');
      const oSingle = below(atoms, 3, 'O');
      const oh = above(atoms, 1, 'O');
      return mol(atoms, [
        ...chainBonds(4),
        [3, oDouble, 2],
        [3, oSingle, 1],
        [1, oh, 1],
      ]);
    },
  },
  {
    id: 'v-nitrobenzoic-acid',
    group: 'validation',
    formula: '4-O2N-C6H4-COOH',
    zh: '4-硝基苯甲酸',
    en: '4-nitrobenzoic acid',
    build: () => {
      const atoms = ring(6);
      const bonds = ringBonds(6, [0, 2, 4]) as BondTuple[];
      const c = carboxyOnRing(atoms, 0, 320, 300);
      bonds.push([0, c, 1], [c, atoms.length - 2, 2], [c, atoms.length - 1, 1]);
      const n = nitroOnRing(atoms, 3, 320, 300);
      bonds.push([3, n, 1], [n, atoms.length - 2, 2], [n, atoms.length - 1, 1]);
      return mol(atoms, bonds);
    },
  },
  {
    id: 'v-crotonic-acid',
    group: 'validation',
    formula: 'CH3-CH=CH-COOH (E)',
    zh: '(2E)-丁-2-烯酸',
    en: '(2E)-but-2-enoic acid',
    build: () => {
      const atoms = zigzag(4);
      const oDouble = above(atoms, 3, 'O');
      const oSingle = below(atoms, 3, 'O');
      return mol(atoms, [
        ...chainBonds(4, { 1: 2 }),
        [3, oDouble, 2],
        [3, oSingle, 1],
      ]);
    },
  },
  {
    id: 'v-alanine',
    group: 'validation',
    formula: 'CH3-CH(NH2)-COOH',
    zh: '2-氨基丙酸',
    en: '2-aminopropanoic acid',
    build: () => {
      const atoms = zigzag(3);
      const oDouble = above(atoms, 2, 'O');
      const oSingle = below(atoms, 2, 'O');
      const nh2 = above(atoms, 1, 'N');
      return mol(atoms, [
        ...chainBonds(3),
        [2, oDouble, 2],
        [2, oSingle, 1],
        [1, nh2, 1],
      ]);
    },
  },
  {
    id: 'v-ethyl-ethanoate',
    group: 'validation',
    formula: 'CH3-COO-CH2CH3',
    zh: '乙酸乙酯',
    en: 'ethyl ethanoate',
    build: () => {
      const atoms = zigzag(2);
      const oDouble = above(atoms, 1, 'O');
      const oSingle = below(atoms, 1, 'O');
      atoms.push(['C', atoms[oSingle][1] + 56, atoms[oSingle][2] + 40]);
      const ethylC = atoms.length - 1;
      atoms.push(['C', atoms[ethylC][1] + 70, atoms[ethylC][2]]);
      const ethylEnd = atoms.length - 1;
      return mol(atoms, [
        ...chainBonds(2),
        [1, oDouble, 2],
        [1, oSingle, 1],
        [oSingle, ethylC, 1],
        [ethylC, ethylEnd, 1],
      ]);
    },
  },
  {
    id: 'v-butanone',
    group: 'validation',
    formula: 'CH3-CO-CH2CH3',
    zh: '2-丁酮',
    en: 'butan-2-one',
    build: () => {
      const atoms = zigzag(4);
      const o = above(atoms, 1, 'O');
      return mol(atoms, [...chainBonds(4), [1, o, 2]]);
    },
  },
  {
    id: 'v-trimethylnonane',
    group: 'validation',
    formula: '2,6,7-(CH3)3-C9H20',
    zh: '2,6,7-三甲基壬烷',
    en: '2,6,7-trimethylnonane',
    build: () => {
      const atoms = zigzag(9);
      const bonds = [...chainBonds(9)] as BondTuple[];
      for (const at of [1, 5, 6]) {
        const m = above(atoms, at, 'C');
        bonds.push([at, m, 1]);
      }
      return mol(atoms, bonds);
    },
  },
  {
    id: 'v-ethyl-methylheptane',
    group: 'validation',
    formula: '3-C2H5-5-CH3-C7H16',
    zh: '3-乙基-5-甲基庚烷',
    en: '3-ethyl-5-methylheptane',
    build: () => {
      const atoms = zigzag(7);
      const bonds = [...chainBonds(7)] as BondTuple[];
      const e1 = above(atoms, 2, 'C');
      atoms.push(['C', atoms[e1][1] + 56, atoms[e1][2] - 30]);
      bonds.push([2, e1, 1], [e1, atoms.length - 1, 1]);
      const m = above(atoms, 4, 'C');
      bonds.push([4, m, 1]);
      return mol(atoms, bonds);
    },
  },
  {
    id: 'v-benzoic-acid',
    group: 'validation',
    formula: 'C6H5-COOH',
    zh: '苯甲酸',
    en: 'benzoic acid',
    build: () => {
      const atoms = ring(6);
      const bonds = ringBonds(6, [0, 2, 4]) as BondTuple[];
      const c = carboxyOnRing(atoms, 0, 320, 300);
      bonds.push([0, c, 1], [c, atoms.length - 2, 2], [c, atoms.length - 1, 1]);
      return mol(atoms, bonds);
    },
  },
  {
    id: 'v-n-methylacetamide',
    group: 'validation',
    formula: 'CH3-CO-NH-CH3',
    zh: 'N-甲基乙酰胺',
    en: 'N-methylethanamide',
    build: () => {
      const atoms = zigzag(2);
      const oDouble = above(atoms, 1, 'O');
      const n = below(atoms, 1, 'N');
      atoms.push(['C', atoms[n][1] + 56, atoms[n][2] + 40]);
      const methyl = atoms.length - 1;
      return mol(atoms, [
        ...chainBonds(2),
        [1, oDouble, 2],
        [1, n, 1],
        [n, methyl, 1],
      ]);
    },
  },
  {
    id: 'v-furan',
    group: 'validation',
    formula: 'C4H4O',
    zh: '呋喃',
    en: 'furan',
    build: () => {
      const atoms = ring(5, 320, 300, 80);
      atoms[0] = ['O', atoms[0][1], atoms[0][2]];
      return mol(atoms, ringBonds(5, [1, 3]) as BondTuple[]);
    },
  },
  {
    id: 'v-spirodecane',
    group: 'validation',
    formula: 'C10H18',
    zh: '螺[4.5]癸烷',
    en: 'spiro[4.5]decane',
    build: () => {
      const atoms = ring(5, 260, 300, 80);
      const bonds = ringBonds(5) as BondTuple[];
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
      return mol(atoms, bonds);
    },
  },
  {
    id: 'v-norbornane',
    group: 'validation',
    formula: 'C7H12',
    zh: '双环[2.2.1]庚烷',
    en: 'bicyclo[2.2.1]heptane',
    build: () =>
      mol(
        [
          ['C', 200, 200],
          ['C', 400, 200],
          ['C', 250, 120],
          ['C', 350, 120],
          ['C', 250, 280],
          ['C', 350, 280],
          ['C', 300, 200],
        ],
        [
          [0, 2, 1],
          [2, 3, 1],
          [3, 1, 1],
          [0, 4, 1],
          [4, 5, 1],
          [5, 1, 1],
          [0, 6, 1],
          [6, 1, 1],
        ]
      ),
  },
  {
    id: 'v-cis-butene',
    group: 'validation',
    formula: 'CH3-CH=CH-CH3 (cis)',
    zh: '顺-2-丁烯',
    en: 'cis-but-2-ene',
    build: () =>
      mol(
        [
          ['C', 150, 370],
          ['C', 200, 300],
          ['C', 270, 300],
          ['C', 320, 370],
        ],
        [
          [0, 1, 1],
          [1, 2, 2],
          [2, 3, 1],
        ]
      ),
  },
];

const EDGE: ExampleMolecule[] = [
  {
    id: 'e-first-point',
    group: 'edge',
    formula: '2,6,7-(CH3)3-C9H20',
    zh: '2,6,7-三甲基壬烷',
    en: '2,6,7-trimethylnonane',
    noteZh: '首点位次，不看位次和',
    noteEn: 'First point of difference, not the sum',
    build: () => VALIDATION.find((v) => v.id === 'v-trimethylnonane')!.build(),
  },
  {
    id: 'e-alphabetical',
    group: 'edge',
    formula: '3-C2H5-5-CH3-C7H16',
    zh: '3-乙基-5-甲基庚烷',
    en: '3-ethyl-5-methylheptane',
    noteZh: '字母序 vs 高中简序',
    noteEn: 'Alphabetical vs high-school simple-first order',
    build: () =>
      VALIDATION.find((v) => v.id === 'v-ethyl-methylheptane')!.build(),
  },
  {
    id: 'e-principal-beats-chain',
    group: 'edge',
    formula: 'CCCC(CC(=O)O)CC',
    zh: '3-乙基己酸',
    en: '3-ethylhexanoic acid',
    noteZh: '主官能团胜过最长链',
    noteEn: 'Principal group beats the longest chain',
    build: () => {
      const atoms = zigzag(5);
      const propyl = above(atoms, 2, 'C');
      atoms.push(['C', atoms[propyl][1] + 56, atoms[propyl][2] - 30]);
      const p2 = atoms.length - 1;
      atoms.push(['C', atoms[p2][1] + 56, atoms[p2][2] + 30]);
      const p3 = atoms.length - 1;
      const oDouble = above(atoms, 4, 'O');
      const oSingle = below(atoms, 4, 'O');
      return mol(atoms, [
        ...chainBonds(5),
        [2, propyl, 1],
        [propyl, p2, 1],
        [p2, p3, 1],
        [4, oDouble, 2],
        [4, oSingle, 1],
      ]);
    },
  },
  {
    id: 'e-acid-c1',
    group: 'edge',
    formula: 'CH3-CH2-COOH',
    zh: '丙酸',
    en: 'propanoic acid',
    noteZh: '-COOH 碳是 C1，不编号',
    noteEn: '-COOH carbon is C1, unnumbered',
    build: () => acidOn(3),
  },
  {
    id: 'e-downgrade',
    group: 'edge',
    formula: 'OHC-CH2-COOH',
    zh: '3-氧代丙酸',
    en: '3-oxopropanoic acid',
    noteZh: '多官能团降级为取代基',
    noteEn: 'Extra groups downgraded to substituents',
    build: () => {
      const atoms = zigzag(3);
      const oDouble = above(atoms, 2, 'O');
      const oSingle = below(atoms, 2, 'O');
      const oxo = above(atoms, 0, 'O');
      return mol(atoms, [
        ...chainBonds(3),
        [2, oDouble, 2],
        [2, oSingle, 1],
        [0, oxo, 2],
      ]);
    },
  },
  {
    id: 'e-ester-n',
    group: 'edge',
    formula: 'CH3-CO-NH-CH3',
    zh: 'N-甲基乙酰胺',
    en: 'N-methylethanamide',
    noteZh: '酯与 N-取代',
    noteEn: 'Ester and N-substitution',
    build: () =>
      VALIDATION.find((v) => v.id === 'v-n-methylacetamide')!.build(),
  },
  {
    id: 'e-bis',
    group: 'edge',
    formula: '1,4-(iBu)2-C6H4',
    zh: '1,4-双（2-甲基丙基）苯',
    en: '1,4-bis(2-methylpropyl)benzene',
    noteZh: '复杂取代基用 bis/双，不用 di/二',
    noteEn: 'Complex substituents take bis, not di',
    build: () => {
      const atoms = ring(6, 200, 200, 80);
      const bonds = ringBonds(6, [0, 2, 4]) as BondTuple[];
      const branch = (chainIndex: number): void => {
        const ch2 = above(atoms, chainIndex, 'C');
        const ch = above(atoms, ch2, 'C');
        const m1 = above(atoms, ch, 'C');
        const m2 = below(atoms, ch, 'C');
        bonds.push(
          [chainIndex, ch2, 1],
          [ch2, ch, 1],
          [ch, m1, 1],
          [ch, m2, 1]
        );
      };
      branch(0);
      branch(3);
      return mol(atoms, bonds);
    },
  },
  {
    id: 'e-enyne',
    group: 'edge',
    formula: 'HC≡C-CH2-CH=CH2',
    zh: '戊-1-烯-4-炔',
    en: 'pent-1-en-4-yne',
    noteZh: '双键优先得小编号',
    noteEn: 'Double bond gets the low locant',
    build: () => mol(zigzag(5), chainBonds(5, { 0: 2, 3: 3 }) as BondTuple[]),
  },
  {
    id: 'e-ez-cis',
    group: 'edge',
    formula: 'CH3-C(Cl)=CH-CH3 (E)',
    zh: '(2E)-2-氯-2-丁烯',
    en: '(2E)-2-chlorobut-2-ene',
    noteZh: 'E/Z 与顺反分歧',
    noteEn: 'E/Z vs cis/trans divergence',
    build: () =>
      mol(
        [
          ['C', 170, 350],
          ['C', 200, 300],
          ['C', 270, 300],
          ['C', 300, 350],
          ['Cl', 170, 250],
        ],
        [
          [0, 1, 1],
          [1, 2, 2],
          [2, 3, 1],
          [1, 4, 1],
        ]
      ),
  },
  {
    id: 'e-meso',
    group: 'edge',
    formula: '(2R,3S)-HOOC-CH(OH)-CH(OH)-COOH',
    zh: '(2R,3S)-2,3-二羟基丁二酸',
    en: '(2R,3S)-2,3-dihydroxybutanedioic acid',
    noteZh: '内消旋体（meso）',
    noteEn: 'Meso compound',
    build: () => {
      const atoms = zigzag(4);
      const o2 = above(atoms, 1, 'O');
      const o3 = below(atoms, 2, 'O');
      const oDouble1 = above(atoms, 0, 'O');
      const oSingle1 = below(atoms, 0, 'O');
      const oDouble4 = above(atoms, 3, 'O');
      const oSingle4 = below(atoms, 3, 'O');
      return mol(atoms, [
        ...chainBonds(4),
        [1, o2, 1, 'wedge'],
        [2, o3, 1, 'hash'],
        [0, oDouble1, 2],
        [0, oSingle1, 1],
        [3, oDouble4, 2],
        [3, oSingle4, 1],
      ]);
    },
  },
  {
    id: 'e-decalin',
    group: 'edge',
    formula: 'C10H18',
    zh: '十氢化萘',
    en: 'decahydronaphthalene',
    noteZh: '饱和稠环',
    noteEn: 'Saturated fused ring',
    build: () => {
      const atoms = ring(6);
      const bonds = ringBonds(6) as BondTuple[];
      const e1 = atoms.length;
      atoms.push(['C', 484.6, 205]);
      const e2 = atoms.length;
      atoms.push(['C', 566.9, 252.5]);
      const e3 = atoms.length;
      atoms.push(['C', 566.9, 347.5]);
      const e4 = atoms.length;
      atoms.push(['C', 484.6, 395]);
      bonds.push([2, e1, 1], [e1, e2, 1], [e2, e3, 1], [e3, e4, 1], [e4, 1, 1]);
      return mol(atoms, bonds);
    },
  },
  {
    id: 'e-phenylacetic',
    group: 'edge',
    formula: 'C6H5-CH2-COOH',
    zh: '2-苯基乙酸',
    en: '2-phenylacetic acid',
    noteZh: '苯环作取代基，链作母体',
    noteEn: 'Ring as a substituent, chain as parent',
    build: () => {
      // Phenyl-CH2-COOH: a methylene between the ring and the carbonyl C.
      const atoms = ring(6, 200, 200, 80);
      const bonds = ringBonds(6, [0, 2, 4]) as BondTuple[];
      const [, x, y] = atoms[0];
      const dx = x - 200;
      const dy = y - 200;
      const len = Math.hypot(dx, dy) || 1;
      atoms.push(['C', x + (dx / len) * 62, y + (dy / len) * 62]);
      const ch2 = atoms.length - 1;
      bonds.push([0, ch2, 1]);
      const c = carboxyOnRing(atoms, ch2, x, y);
      bonds.push(
        [ch2, c, 1],
        [c, atoms.length - 2, 2],
        [c, atoms.length - 1, 1]
      );
      return mol(atoms, bonds);
    },
  },
  {
    id: 'e-retained',
    group: 'edge',
    formula: 'CHCl3',
    zh: '三氯甲烷',
    en: 'trichloromethane',
    noteZh: '保留名：氯仿',
    noteEn: 'Retained name: chloroform',
    build: () =>
      mol(
        [
          ['C', 150, 200],
          ['Cl', 90, 150],
          ['Cl', 210, 150],
          ['Cl', 150, 260],
        ],
        [
          [0, 1, 1],
          [0, 2, 1],
          [0, 3, 1],
        ]
      ),
  },
];

export const EXAMPLES: ExampleMolecule[] = [...VALIDATION, ...EDGE, ...PHANE_EXAMPLES];

export const findExample = (id: string): ExampleMolecule | undefined =>
  EXAMPLES.find((e) => e.id === id);
