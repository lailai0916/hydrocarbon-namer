import type { BondOrder, Element, Molecule } from '../types/molecule';
import type { ExampleMolecule } from './examples';

type Unit = {
  elements: Element[];
  incoming: number;
  outgoing: number;
};

const benzene: Unit = {
  elements: ['C', 'C', 'C', 'C', 'C', 'C'],
  incoming: 0,
  outgoing: 3,
};
const thiophene: Unit = {
  elements: ['S', 'C', 'C', 'C', 'C'],
  incoming: 1,
  outgoing: 4,
};
const pyridine: Unit = {
  elements: ['N', 'C', 'C', 'C', 'C', 'C'],
  incoming: 1,
  outgoing: 4,
};

function drawPhane(units: Unit[]): Molecule {
  const atoms: Molecule['atoms'] = [];
  const bonds: Molecule['bonds'] = [];
  const connect = (a: string, b: string, order: BondOrder) =>
    bonds.push({ id: `b${bonds.length}`, a, b, order });
  const large = units.length > 4;
  units.forEach(({ elements, incoming, outgoing }, i) => {
    const theta = -Math.PI / 2 + (2 * Math.PI * i) / units.length;
    const r = large ? 250 : 132;
    const centerX = 640 + r * Math.cos(theta);
    const centerY = 380 + r * Math.sin(theta);
    const delta = (2 * Math.PI) / elements.length;
    const arc =
      ((outgoing - incoming + elements.length) % elements.length) * delta;
    const phase = theta - Math.PI / 2 - incoming * delta - (arc - Math.PI) / 2;
    const ringRadius = large ? 42 : 62;
    elements.forEach((element, j) => {
      const id = `r${i}-${j}`;
      atoms.push({
        id,
        element,
        x: centerX + ringRadius * Math.cos(phase + j * delta),
        y: centerY + ringRadius * Math.sin(phase + j * delta),
      });
      const order = (elements.length === 5 ? j % 2 === 1 : j % 2 === 0) ? 2 : 1;
      connect(id, `r${i}-${(j + 1) % elements.length}`, order);
    });
    const next = (i + 1) % units.length;
    connect(`r${i}-${outgoing}`, `r${next}-${units[next].incoming}`, 1);
  });
  return { atoms, bonds };
}

export const buildCycloparaphenylene12 = () =>
  drawPhane(Array.from({ length: 12 }, () => benzene));
export const buildMixedCyclophane = () =>
  drawPhane([benzene, thiophene, benzene, pyridine]);

export const PHANE_EXAMPLES: ExampleMolecule[] = [
  {
    id: 'e-12-cycloparaphenylene',
    group: 'edge',
    formula: 'C72H48',
    zh: '[12] 环对苯撑',
    en: '[12]Cycloparaphenylene',
    noteZh: '12 个苯环以对位首尾相连。',
    noteEn: 'Twelve benzene rings linked cyclically through para positions.',
    build: buildCycloparaphenylene12,
  },
  {
    id: 'e-mixed-cyclophane',
    group: 'edge',
    formula: 'C21H13NS',
    zh: '含噻吩和吡啶的四环大环',
    en: 'Thiophene–pyridine macrocycle',
    noteZh: '苯环取 1,4 位，噻吩与吡啶取 2,5 位。',
    noteEn: 'Benzene uses 1,4 attachments; thiophene and pyridine use 2,5.',
    build: buildMixedCyclophane,
  },
];
