import { Molecule as OclMolecule } from 'openchemlib';
import { ATOMIC_NUMBER } from '../engine/cip';
import { inspectGraph } from '../engine/basicGraph';
import type { PerceivedMolecule } from '../engine/perception';
import { ezForDoubleBond, rsForCenter } from '../engine/stereo';
import type { AtomId, Molecule } from '../types/molecule';
import { buildAdjacency } from '../utils/graphUtils';
import { stereoBondFrom } from './moleculeModel';
import { STAMP_BOND } from './templates';

const MAX_LAYOUT_ATOMS = 1000;
const WIDTH = 1280;
const HEIGHT = 760;
const PADDING = 48;

type Point = { x: number; y: number };

function bounds(points: Point[]) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, right, top, bottom };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function fitToCanvas(source: Molecule, points: Point[]) {
  const { left, right, top, bottom } = bounds(points);
  const width = right - left;
  const height = bottom - top;
  const scale = Math.min(
    STAMP_BOND,
    (WIDTH - 2 * PADDING) / (width || 1),
    (HEIGHT - 2 * PADDING) / (height || 1)
  );
  const old = bounds(source.atoms);
  const halfWidth = (width * scale) / 2;
  const halfHeight = (height * scale) / 2;
  const centreX = clamp(
    (old.left + old.right) / 2,
    PADDING + halfWidth,
    WIDTH - PADDING - halfWidth
  );
  const centreY = clamp(
    (old.top + old.bottom) / 2,
    PADDING + halfHeight,
    HEIGHT - PADDING - halfHeight
  );
  return points.map(({ x, y }) => ({
    x: (x - (left + right) / 2) * scale + centreX,
    y: (y - (top + bottom) / 2) * scale + centreY,
  }));
}

type Adjacency = ReturnType<typeof buildAdjacency>;

/** Use a true regular polygon for a standalone monocycle, including large rings
 * for which the chemistry toolkit deliberately uses a folded depiction. */
function regularRing(molecule: Molecule, adjacency: Adjacency): Point[] | null {
  const n = molecule.atoms.length;
  if (
    n < 3 ||
    molecule.bonds.length !== n ||
    [...adjacency.values()].some((neighbors) => neighbors.length !== 2)
  )
    return null;
  const first = molecule.atoms[0].id;
  let previous: AtomId | null = null;
  let current = first;
  const positions = new Map<AtomId, Point>();
  const radius = 1 / (2 * Math.sin(Math.PI / n));

  for (let i = 0; i < n; i++) {
    if (positions.has(current)) return null;
    const theta = (2 * Math.PI * i) / n - Math.PI / 2;
    positions.set(current, {
      x: radius * Math.cos(theta),
      y: radius * Math.sin(theta),
    });
    const next = adjacency
      .get(current)!
      .find(({ atomId }) => atomId !== previous)!.atomId;
    previous = current;
    current = next;
  }
  return current === first
    ? molecule.atoms.map(({ id }) => positions.get(id)!)
    : null;
}

function hasCrowdedAtoms(points: Point[]) {
  // Avoid accepting superposed labels from a failed depiction. Very complex
  // cages may still need a human-drawn projection of crossing bonds.
  const cellSize = 0.3;
  const cells = new Map<string, Point[]>();
  for (const point of points) {
    const x = Math.floor(point.x / cellSize);
    const y = Math.floor(point.y / cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of cells.get(`${x + dx}:${y + dy}`) ?? []) {
          if (Math.hypot(point.x - other.x, point.y - other.y) < cellSize)
            return true;
        }
      }
    }
    const key = `${x}:${y}`;
    const bucket = cells.get(key);
    if (bucket) bucket.push(point);
    else cells.set(key, [point]);
  }
  return false;
}

/** Detect changes to assigned stereo under the app's own coordinate convention.
 * Only the graph and implicit hydrogens are needed by the stereo calculations. */
function observeStereo(
  adjacency: Adjacency,
  implicitH: Map<AtomId, number>,
  tetrahedra: AtomId[],
  acyclicDoubles: Molecule['bonds']
) {
  if (tetrahedra.length === 0 && acyclicDoubles.length === 0) return () => '';
  return (molecule: Molecule) => {
    const stereoGraph: PerceivedMolecule = {
      molecule,
      adjacency,
      implicitH,
      atomById: new Map(molecule.atoms.map((atom) => [atom.id, atom])),
      valenceOverflow: [],
      groups: [],
      rings: [],
      ringSystems: [],
      ringAtomSet: new Set(),
      nitroAtoms: new Set(),
      sulfonicSulfur: new Set(),
    };
    return [
      ...tetrahedra.map(
        (id) => rsForCenter(id, stereoGraph)?.descriptor ?? '-'
      ),
      ...acyclicDoubles.map(
        ({ a, b }) => ezForDoubleBond(a, b, stereoGraph)?.descriptor ?? '-'
      ),
    ].join('');
  };
}

/** Create a new drawing of the same graph, preserving atom IDs, bond objects,
 * wedge/hash directions and double-bond geometry. Returns the original object
 * if layout is unsafe/unavailable; callers should not record a no-op. */
export function tidyMolecule(molecule: Molecule): Molecule {
  if (molecule.atoms.length < 2 || molecule.atoms.length > MAX_LAYOUT_ATOMS)
    return molecule;
  if (
    molecule.atoms.some(
      ({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y)
    )
  )
    return molecule;

  try {
    const graph = inspectGraph(molecule);
    if (graph.malformed || graph.unknownElement || graph.valenceOverflow.length)
      return molecule;
    const adjacency = buildAdjacency(molecule);
    const degree = (id: AtomId) => adjacency.get(id)?.length ?? 0;
    const builder = new OclMolecule(
      molecule.atoms.length,
      molecule.bonds.length
    );
    const ids = new Map(
      molecule.atoms.map((atom) => {
        const i = builder.addAtom(ATOMIC_NUMBER[atom.element]);
        builder.setAtomX(i, atom.x / STAMP_BOND);
        builder.setAtomY(i, atom.y / STAMP_BOND);
        if (atom.charge) builder.setAtomCharge(i, atom.charge);
        return [atom.id, i];
      })
    );
    const centres = new Set<AtomId>();
    const bondIndices = molecule.bonds.map((bond) => {
      const marked = bond.stereo === 'wedge' || bond.stereo === 'hash';
      const from = marked ? stereoBondFrom(bond, degree) : bond.a;
      if (marked) centres.add(from);
      const to = from === bond.a ? bond.b : bond.a;
      const i = builder.addBond(ids.get(from)!, ids.get(to)!);
      if (marked) {
        builder.setBondType(
          i,
          bond.stereo === 'wedge'
            ? OclMolecule.cBondTypeUp
            : OclMolecule.cBondTypeDown
        );
      } else {
        builder.setBondOrder(i, bond.order);
      }
      return i;
    });

    // OCL ring flags omit some very large rings. Also retaining E/Z on any
    // geometrically assigned but unrecognized ring bond is safer than changing it.
    builder.ensureHelperArrays(OclMolecule.cHelperRings);
    const doubles = molecule.bonds.filter(
      (bond, i) => bond.order === 2 && !builder.isSmallRingBond(bondIndices[i])
    );
    const signature = observeStereo(
      adjacency,
      graph.implicitH,
      [...centres],
      doubles
    );
    const before = signature(molecule);
    let points = regularRing(molecule, adjacency);
    if (!points) {
      // Capture geometric cis/trans and wedge parity before laying out.
      // With only ring helpers, the inventor can lay out a cis alkene as trans.
      builder.ensureHelperArrays(OclMolecule.cHelperParities);
      builder.inventCoordinates({ keepHydrogens: true, seed: 0 });
      points = molecule.atoms.map(({ id }) => {
        const i = ids.get(id)!;
        return { x: builder.getAtomX(i), y: builder.getAtomY(i) };
      });
    }
    if (
      points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y)) ||
      hasCrowdedAtoms(points)
    )
      return molecule;

    // Reflection preserves length and E/Z, while allowing a depiction whose
    // unmodified wedges already match the original tetrahedral configuration.
    for (const candidate of [
      points,
      points.map(({ x, y }) => ({ x: -x, y })),
    ]) {
      const positions = fitToCanvas(molecule, candidate);
      const placed = {
        ...molecule,
        atoms: molecule.atoms.map((atom, i) => ({ ...atom, ...positions[i] })),
      };
      if (signature(placed) === before) {
        return placed.atoms.every(
          (atom, i) =>
            Math.hypot(
              atom.x - molecule.atoms[i].x,
              atom.y - molecule.atoms[i].y
            ) < 0.001
        )
          ? molecule
          : placed;
      }
    }
  } catch {
    // Invalid drafts and unsupported projections must not damage the drawing.
  }
  return molecule;
}
