import type { AtomId, Bond, Element, Molecule } from '../types/molecule';

type Kind = 'pyridina' | 'pyrrola' | 'furana' | 'thiophena' | 'benzena';
type Pair = readonly [number, number];
type Ring = { atoms: AtomId[]; kind: Kind; hetero: number };
type Link = { to: number; at: AtomId };
type Row = { kind: Kind; locant: number; pair: Pair };

// IUPAC Blue Book P-44.2.1: heterocycles first; nitrogen before
// oxygen/sulfur, and six-membered pyridine before five-membered pyrrole.
const seniority: Kind[] = [
  'pyridina',
  'pyrrola',
  'furana',
  'thiophena',
  'benzena',
];
const units = [
  '',
  'hen',
  'do',
  'tri',
  'tetra',
  'penta',
  'hexa',
  'hepta',
  'octa',
  'nona',
];
const tens = [
  '',
  'deca',
  'icosa',
  'triaconta',
  'tetraconta',
  'pentaconta',
  'hexaconta',
  'heptaconta',
  'octaconta',
  'nonaconta',
];
const hundreds = [
  '',
  'hecta',
  'dicta',
  'tricta',
  'tetracta',
  'pentacta',
  'hexacta',
  'heptacta',
  'octacta',
  'nonacta',
];
const thousands = [
  '',
  'kilia',
  'dilia',
  'trilia',
  'tetralia',
  'pentalia',
  'hexalia',
  'heptalia',
  'octalia',
  'nonalia',
];

function numberPrefix(n: number): string {
  if (n === 1) return '';
  if (n === 2) return 'di';
  const unit = n % 10;
  const ten = Math.floor(n / 10) % 10;
  const start =
    unit === 1 && ten === 1
      ? 'undeca'
      : units[unit] +
        (ten === 2 && /[aeiou]$/.test(units[unit]) ? 'cosa' : tens[ten]);
  return (
    start + hundreds[Math.floor(n / 100) % 10] + thousands[Math.floor(n / 1000)]
  );
}

function classifyRing(
  atoms: AtomId[],
  bondOrders: number[],
  elements: Map<AtomId, Element>
): Ring | null {
  const heteros = atoms
    .map((id, i) => (elements.get(id) === 'C' ? -1 : i))
    .filter((i) => i !== -1);
  const hetero = heteros[0] ?? -1;
  let kind: Kind | undefined;
  if (!heteros.length && atoms.length === 6) kind = 'benzena';
  if (heteros.length === 1) {
    const e = elements.get(atoms[hetero]);
    if (atoms.length === 6 && e === 'N') kind = 'pyridina';
    if (atoms.length === 5) {
      if (e === 'O') kind = 'furana';
      if (e === 'S') kind = 'thiophena';
      if (e === 'N') kind = 'pyrrola';
    }
  }
  if (!kind) return null;
  // Recognize a valid Kekulé form, not just the total number of double bonds.
  for (let i = 0; i < atoms.length; i++) {
    const before = bondOrders[(i + atoms.length - 1) % atoms.length];
    const after = bondOrders[i];
    if (before > 2 || after > 2) return null;
    const doubleCount = Number(before === 2) + Number(after === 2);
    if (doubleCount !== (atoms.length === 5 && i === hetero ? 0 : 1))
      return null;
  }
  return { atoms, kind, hetero };
}

function compare(a: readonly number[], b: readonly number[]): number {
  for (let k = 0; k < a.length && k < b.length; k++)
    if (a[k] !== b[k]) return a[k] - b[k];
  return a.length - b.length;
}

function unordered([a, b]: Pair): Pair {
  return a < b ? [a, b] : [b, a];
}

function attachmentLocants(ring: Ring, first: AtomId, second: AtomId): Pair {
  const a = ring.atoms.indexOf(first),
    b = ring.atoms.indexOf(second),
    n = ring.atoms.length;
  if (ring.hetero < 0) {
    // For benzene the lower neighbor always attaches to position 1.
    return [1, 1 + Math.min((a - b + n) % n, (b - a + n) % n)];
  }
  // Pyridine / furan / thiophene / pyrrole keep their heteroatom at position 1.
  const plus: Pair = [
    1 + ((a - ring.hetero + n) % n),
    1 + ((b - ring.hetero + n) % n),
  ];
  const minus: Pair = [
    1 + ((ring.hetero - a + n) % n),
    1 + ((ring.hetero - b + n) % n),
  ];
  return (compare(unordered(plus), unordered(minus)) || compare(plus, minus)) <=
    0
    ? plus
    : minus;
}

function compareNumberings(a: Row[], b: Row[]): number {
  // P-26.4.1.3: give the lowest phane positions to the senior amplificants.
  for (const kind of seniority) {
    const byKind = (rows: Row[]) => rows.filter((r) => r.kind === kind);
    const x = byKind(a),
      y = byKind(b);
    const placeComparison = compare(
      x.map((r) => r.locant),
      y.map((r) => r.locant)
    );
    if (placeComparison) return placeComparison;
  }
  // P-26.4.2.2: of equal amplificants the lower unordered attachment
  // set belongs to the lowest available corresponding phane position.
  let asymmetricSingleton: Kind | undefined;
  let asymmetricCount = 0;
  for (const kind of seniority) {
    const x = a.filter((r) => r.kind === kind),
      y = b.filter((r) => r.kind === kind);
    if (x.length >= 2) {
      const pairComparison = compare(
        x.flatMap((r) => unordered(r.pair)),
        y.flatMap((r) => unordered(r.pair))
      );
      if (pairComparison) return pairComparison;
    } else if (x.length && !['benzena'].includes(kind)) {
      const ringSize = kind === 'pyridina' ? 6 : 5;
      if (x[0].pair[0] + x[0].pair[1] !== ringSize + 2) {
        asymmetricCount++;
        asymmetricSingleton = kind;
      }
    }
  }
  // P-26.4.2.1/3: if only one unsymmetrical amplificant remains, orient
  // it toward the lower-numbered adjacent member when alternatives remain.
  if (asymmetricSingleton && asymmetricCount === 1) {
    const one = compare(
      a.find((r) => r.kind === asymmetricSingleton)!.pair,
      b.find((r) => r.kind === asymmetricSingleton)!.pair
    );
    if (one) return one;
  }
  // P-26.4.2.4: compare ordered attachment locants by superatom position.
  return compare(
    a.flatMap((r) => r.pair),
    b.flatMap((r) => r.pair)
  );
}

export interface PhaneName {
  name: string;
  preferred: boolean;
  commonName?: string;
}

/**
 * Direct, unsubstituted cyclic assemblies of distinct aromatic rings.
 * The only inter-ring bonds are single bonds between ring carbons.
 * The Blue Book P-26 gives the structural naming scheme. A four- or
 * five-node assembly may be described with the scheme but the result
 * is not a preferred IUPAC name under P-52.2.5.
 */
export function namePhane(molecule: Molecule): PhaneName | null {
  if (molecule.atoms.length < 15) return null;
  const elements = new Map<AtomId, Element>();
  const edges = new Map<AtomId, Bond[]>();
  for (const atom of molecule.atoms) {
    if (atom.charge || !['C', 'N', 'O', 'S'].includes(atom.element))
      return null;
    elements.set(atom.id, atom.element);
    edges.set(atom.id, []);
  }
  for (const bond of molecule.bonds) {
    if (bond.stereo && bond.stereo !== 'none') return null;
    edges.get(bond.a)?.push(bond);
    edges.get(bond.b)?.push(bond);
  }
  if ([...edges.values()].some((bonds) => bonds.length < 2 || bonds.length > 3))
    return null;

  const other = (b: Bond, id: AtomId) => (b.a === id ? b.b : b.a);
  const owner = new Map<AtomId, number>();
  const rings: Ring[] = [];
  const ringBonds = new Set<Bond>();
  // Search only five-/six-membered rings at degree <=3: constant work
  // per vertex, independent of the size of the overall macrocycle.
  for (const { id: start } of molecule.atoms) {
    const visit = (path: AtomId[], bonds: Bond[]) => {
      const last = path[path.length - 1];
      for (const bond of edges.get(last) ?? []) {
        const next = other(bond, last);
        if (next === start && path.length >= 5 && path[1] < last) {
          const loop = [...bonds, bond];
          const ring = classifyRing(
            path,
            loop.map((b) => b.order),
            elements
          );
          if (ring) {
            if (ring.atoms.some((id) => owner.has(id))) return false;
            ring.atoms.forEach((id) => owner.set(id, rings.length));
            loop.forEach((b) => ringBonds.add(b));
            rings.push(ring);
          }
        } else if (next > start && path.length < 6 && !path.includes(next)) {
          if (!visit([...path, next], [...bonds, bond])) return false;
        }
      }
      return true;
    };
    if (!visit([start], [])) return null;
  }
  if (
    owner.size !== molecule.atoms.length ||
    rings.length < 3 ||
    rings.length > 9999
  )
    return null;

  const links: Link[][] = rings.map(() => []);
  for (const bond of molecule.bonds) {
    const a = owner.get(bond.a),
      b = owner.get(bond.b);
    if (a === undefined || b === undefined) return null;
    if (a === b) {
      if (!ringBonds.has(bond)) return null; // chord or fusion, not an amplificant here
      continue;
    }
    if (
      bond.order !== 1 ||
      elements.get(bond.a) !== 'C' ||
      elements.get(bond.b) !== 'C'
    )
      return null;
    links[a].push({ to: b, at: bond.a });
    links[b].push({ to: a, at: bond.b });
  }
  if (
    links.some(
      (l) => l.length !== 2 || l[0].to === l[1].to || l[0].at === l[1].at
    )
  )
    return null;
  const cycle = [0];
  while (cycle.length < rings.length) {
    const current = cycle[cycle.length - 1];
    const link = links[current].find((l) => l.to !== cycle[cycle.length - 2])!;
    if (link.to === 0) return null; // disconnected ring assemblies
    cycle.push(link.to);
  }
  if (!links[cycle[cycle.length - 1]].some((l) => l.to === 0)) return null;

  const n = cycle.length;
  let best: Row[] | undefined;
  // Keep the allocation bounded for uniform nanohoops (any direction and
  // start gives the same result); name policy can cap other structures.
  const signature = (i: number) =>
    rings[i].kind +
    unordered(attachmentLocants(rings[i], links[i][0].at, links[i][1].at)).join(
      ','
    );
  const uniformBenzena =
    rings[0].kind === 'benzena' &&
    rings.every((_, i) => signature(i) === signature(0));
  for (let start = 0; start < (uniformBenzena ? 1 : n); start++) {
    for (const step of uniformBenzena ? [1] : [1, -1]) {
      const at = (i: number) => cycle[(start + step * i + n) % n];
      const rows = cycle.map((_, i): Row => {
        const current = at(i);
        const previousPos = (i + n - 1) % n,
          nextPos = (i + 1) % n;
        const [lower, higher] =
          previousPos < nextPos
            ? [previousPos, nextPos]
            : [nextPos, previousPos];
        return {
          kind: rings[current].kind,
          locant: i + 1,
          pair: attachmentLocants(
            rings[current],
            links[current].find((l) => l.to === at(lower))!.at,
            links[current].find((l) => l.to === at(higher))!.at
          ),
        };
      });
      if (!best || compareNumberings(rows, best) < 0) best = rows;
    }
  }
  if (!best) return null;
  const prefixes = seniority.flatMap((kind) => {
    const rows = best.filter((r) => r.kind === kind);
    if (!rows.length) return [];
    const groups = new Map<string, number[]>();
    for (const row of rows) {
      const key = row.pair.join(',');
      const group = groups.get(key) ?? [];
      group.push(row.locant);
      groups.set(key, group);
    }
    const locants = [...groups]
      .map(([key, group]) => `${group.join(',')}(${key})`)
      .join(',');
    return [`${locants}-${numberPrefix(rows.length)}${kind}`];
  });
  const nonOrthoCount = rings.filter((ring, i) => {
    const [a, b] = links[i].map((l) => ring.atoms.indexOf(l.at));
    const distance = Math.abs(a - b);
    return distance > 1 && distance < ring.atoms.length - 1;
  }).length;
  return {
    name: `${prefixes.join('-')}cyclo${numberPrefix(n)}phane`,
    preferred: n >= 6 && nonOrthoCount >= 2,
    ...(uniformBenzena && best[0].pair[1] === 4
      ? { commonName: `[${n}]cycloparaphenylene` }
      : {}),
  };
}
