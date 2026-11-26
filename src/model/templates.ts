/**
 * Molecule templates (§5.1): functional-group and ring stamps.
 *
 * A template is a small fragment whose `anchor` atom is the attachment
 * point: stamping on empty canvas puts the anchor at the click point;
 * stamping on an existing atom bonds the anchor to that atom (placed one
 * bond length away, in the direction of the click). All offsets are in
 * canvas units; BOND is the standard stamp bond length.
 */
import type { BondOrder, BondStereo, Element } from '../types/molecule';

export const STAMP_BOND = 56;

export interface TemplateAtom {
  element: Element;
  /** Offset from the anchor atom (the anchor itself is at 0,0). */
  dx: number;
  dy: number;
}

export interface TemplateBond {
  a: number;
  b: number;
  order: BondOrder;
  stereo?: BondStereo;
}

export interface MoleculeTemplate {
  id: string;
  /** i18n key for the label. */
  labelKey: string;
  /** Index of the attachment atom (0,0 in template coordinates). */
  anchor: number;
  atoms: TemplateAtom[];
  bonds: TemplateBond[];
  /** Ring templates are stamped centred on the click point. */
  ring?: { size: number; elements: Element[]; doubleBonds: number[] };
}

const group = (
  id: string,
  labelKey: string,
  atoms: TemplateAtom[],
  bonds: TemplateBond[],
  anchor = 0
): MoleculeTemplate => ({ id, labelKey, anchor, atoms, bonds });

/** Functional-group templates. The anchor is the atom that bonds to the target. */
export const FUNCTIONAL_GROUP_TEMPLATES: MoleculeTemplate[] = [
  group('oh', 'template.hydroxy', [{ element: 'O', dx: 0, dy: 0 }], []),
  group(
    'cho',
    'template.formyl',
    [
      { element: 'C', dx: 0, dy: 0 },
      { element: 'O', dx: 48, dy: -40 },
    ],
    [{ a: 0, b: 1, order: 2 }]
  ),
  group(
    'cooh',
    'template.carboxy',
    [
      { element: 'C', dx: 0, dy: 0 },
      { element: 'O', dx: 48, dy: -40 },
      { element: 'O', dx: 48, dy: 40 },
    ],
    [
      { a: 0, b: 1, order: 2 },
      { a: 0, b: 2, order: 1 },
    ]
  ),
  group(
    'co2ch3',
    'template.methoxycarbonyl',
    [
      { element: 'C', dx: 0, dy: 0 },
      { element: 'O', dx: 48, dy: -40 },
      { element: 'O', dx: 48, dy: 40 },
      { element: 'C', dx: 96, dy: 72 },
    ],
    [
      { a: 0, b: 1, order: 2 },
      { a: 0, b: 2, order: 1 },
      { a: 2, b: 3, order: 1 },
    ]
  ),
  group(
    'conh2',
    'template.carbamoyl',
    [
      { element: 'C', dx: 0, dy: 0 },
      { element: 'O', dx: 48, dy: -40 },
      { element: 'N', dx: 48, dy: 40 },
    ],
    [
      { a: 0, b: 1, order: 2 },
      { a: 0, b: 2, order: 1 },
    ]
  ),
  group(
    'cn',
    'template.cyano',
    [
      { element: 'C', dx: 0, dy: 0 },
      { element: 'N', dx: 56, dy: 0 },
    ],
    [{ a: 0, b: 1, order: 3 }]
  ),
  group('nh2', 'template.amino', [{ element: 'N', dx: 0, dy: 0 }], []),
  group(
    'no2',
    'template.nitro',
    [
      { element: 'N', dx: 0, dy: 0 },
      { element: 'O', dx: 48, dy: -40 },
      { element: 'O', dx: 48, dy: 40 },
    ],
    [
      { a: 0, b: 1, order: 2 },
      { a: 0, b: 2, order: 1 },
    ]
  ),
  group('sh', 'template.thiol', [{ element: 'S', dx: 0, dy: 0 }], []),
  group(
    'och3',
    'template.methoxy',
    [
      { element: 'O', dx: 0, dy: 0 },
      { element: 'C', dx: 56, dy: 0 },
    ],
    [{ a: 0, b: 1, order: 1 }]
  ),
];

const ringTemplate = (
  id: string,
  labelKey: string,
  size: number,
  elements: Element[],
  doubleBonds: number[]
): MoleculeTemplate => {
  // Regular polygon, vertex 0 (the anchor) at the top; the other vertices
  // follow clockwise. Atoms are offsets from the ring centre.
  const radius = 58;
  const atoms: TemplateAtom[] = [];
  for (let i = 0; i < size; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / size;
    atoms.push({
      element: elements[i],
      dx: Math.round(radius * Math.cos(angle)),
      dy: Math.round(radius * Math.sin(angle)),
    });
  }
  const bonds: TemplateBond[] = [];
  for (let i = 0; i < size; i += 1) {
    bonds.push({
      a: i,
      b: (i + 1) % size,
      order: doubleBonds.includes(i) ? 2 : 1,
    });
  }
  return {
    id,
    labelKey,
    anchor: 0,
    atoms,
    bonds,
    ring: { size, elements, doubleBonds },
  };
};

/** Ring templates. The anchor is vertex 0 (top of the polygon). */
export const RING_TEMPLATES: MoleculeTemplate[] = [
  ringTemplate(
    'benzene',
    'template.benzene',
    6,
    ['C', 'C', 'C', 'C', 'C', 'C'],
    [0, 2, 4]
  ),
  ringTemplate(
    'cyclohexane',
    'template.cyclohexane',
    6,
    ['C', 'C', 'C', 'C', 'C', 'C'],
    []
  ),
  ringTemplate(
    'cyclopentane',
    'template.cyclopentane',
    5,
    ['C', 'C', 'C', 'C', 'C'],
    []
  ),
  ringTemplate('furan', 'template.furan', 5, ['O', 'C', 'C', 'C', 'C'], [1, 3]),
  ringTemplate(
    'thiophene',
    'template.thiophene',
    5,
    ['S', 'C', 'C', 'C', 'C'],
    [1, 3]
  ),
  ringTemplate(
    'pyrrole',
    'template.pyrrole',
    5,
    ['N', 'C', 'C', 'C', 'C'],
    [1, 3]
  ),
  ringTemplate(
    'pyridine',
    'template.pyridine',
    6,
    ['N', 'C', 'C', 'C', 'C', 'C'],
    [0, 2, 4]
  ),
  ringTemplate(
    'pyrimidine',
    'template.pyrimidine',
    6,
    ['N', 'C', 'N', 'C', 'C', 'C'],
    [0, 2, 4]
  ),
];

export const ALL_TEMPLATES: MoleculeTemplate[] = [
  ...FUNCTIONAL_GROUP_TEMPLATES,
  ...RING_TEMPLATES,
];

export const findTemplate = (id: string): MoleculeTemplate | undefined =>
  ALL_TEMPLATES.find((t) => t.id === id);

/** Absolute atom positions for a template stamped with its anchor at (x, y). */
export const templateAtomPositions = (
  template: MoleculeTemplate,
  x: number,
  y: number
): Array<{ element: Element; x: number; y: number }> => {
  if (template.ring) {
    // Ring templates are centred on the click point.
    return template.atoms.map((a) => ({
      element: a.element,
      x: x + a.dx,
      y: y + a.dy,
    }));
  }
  return template.atoms.map((a) => ({
    element: a.element,
    x: x + a.dx,
    y: y + a.dy,
  }));
};
