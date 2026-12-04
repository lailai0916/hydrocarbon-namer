import type { AtomId } from '../types/molecule'
import type { Language } from '../i18n'
import { getBondBetween } from '../utils/graphUtils'
import { stereoBondFrom } from '../model/moleculeModel'
import { cipEnvironmentSignature, cipRank, compareCipSubstituents } from './cip'
import type { PerceivedMolecule } from './perception'

export interface DoubleBondStereo {
  locant: number
  descriptor: 'E' | 'Z'
  cisTrans?: 'cis' | 'trans'
}

export interface CenterStereo {
  locant: number
  descriptor: 'R' | 'S' | null
  specified: boolean
}

export interface StereoResult {
  /** Combined stereo prefix, e.g. "(2E)-", "(2R,3S)-", or '' when none. */
  prefix: string
  doubleBonds: DoubleBondStereo[]
  centers: CenterStereo[]
  meso: boolean
  /** True when stereogenic elements exist but their configuration is undetermined. */
  unspecified: boolean
  /** cis/trans alias for display, e.g. 'cis' for (2Z)-but-2-ene. */
  cisTransAlias?: 'cis' | 'trans'
}

interface Vec3 {
  x: number
  y: number
  z: number
}

const cross2d = (dx: number, dy: number, vx: number, vy: number): number => dx * vy - dy * vx

const det3 = (a: Vec3, b: Vec3, c: Vec3): number => {
  return (
    a.x * (b.y * c.z - b.z * c.y) -
    a.y * (b.x * c.z - b.z * c.x) +
    a.z * (b.x * c.y - b.y * c.x)
  )
}

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })

const atomPos = (perceived: PerceivedMolecule, atomId: AtomId): { x: number; y: number } => {
  const atom = perceived.atomById.get(atomId)
  return atom ? { x: atom.x, y: atom.y } : { x: 0, y: 0 }
}

/**
 * Position of an implicit hydrogen on `centre`: opposite to the sum of the
 * unit vectors of the drawn bonds (the remaining tetrahedral direction).
 */
const implicitHPos = (
  perceived: PerceivedMolecule,
  centre: AtomId,
  drawnNeighbours: AtomId[],
): { x: number; y: number } => {
  const c = atomPos(perceived, centre)
  let sx = 0
  let sy = 0
  for (const n of drawnNeighbours) {
    const p = atomPos(perceived, n)
    const dx = p.x - c.x
    const dy = p.y - c.y
    const len = Math.hypot(dx, dy) || 1
    sx += dx / len
    sy += dy / len
  }
  if (Math.hypot(sx, sy) < 0.1) {
    // Degenerate layout: put H opposite to the first drawn neighbour.
    const p = drawnNeighbours.length > 0 ? atomPos(perceived, drawnNeighbours[0]) : { x: c.x + 1, y: c.y }
    const dx = p.x - c.x
    const dy = p.y - c.y
    const len = Math.hypot(dx, dy) || 1
    return { x: c.x - (dx / len) * 50, y: c.y - (dy / len) * 50 }
  }
  const len = Math.hypot(sx, sy)
  return { x: c.x - (sx / len) * 50, y: c.y - (sy / len) * 50 }
}

/**
 * E/Z for one double bond between `a` and `b` (both in the parent).
 * Returns null when the double bond is not stereogenic.
 */
export const ezForDoubleBond = (
  a: AtomId,
  b: AtomId,
  perceived: PerceivedMolecule,
): { descriptor: 'E' | 'Z'; cisTrans?: 'cis' | 'trans' } | null => {
  const { adjacency } = perceived
  const subsAt = (end: AtomId, otherEnd: AtomId): AtomId[] => {
    return (adjacency.get(end) ?? [])
      .filter((n) => n.atomId !== otherEnd && n.bond.order === 1)
      .map((n) => n.atomId)
  }
  const subsA = subsAt(a, b)
  const subsB = subsAt(b, a)
  // A terminal double bond (CH2=) is not stereogenic: one end carries two
  // identical hydrogens. (Acrylic acid, acrylonitrile, pent-1-en-4-yne…)
  if (subsA.length === 0 || subsB.length === 0) return null
  // A double-bond atom with two identical substituents is not stereogenic.
  const identicalAt = (subs: AtomId[], end: AtomId): boolean => {
    if (subs.length === 2) {
      return compareCipSubstituents(subs[0], subs[1], end, end, perceived) === 0
    }
    return false
  }
  if (subsA.length > 1 && identicalAt(subsA, a)) return null
  if (subsB.length > 1 && identicalAt(subsB, b)) return null
  // Highest-priority substituent on each side (implicit H counts as a substituent).
  const rankAt = (end: AtomId, subs: AtomId[]): AtomId | 'H' => {
    if (subs.length === 0) return 'H'
    if (subs.length === 1) {
      // The other substituent is implicit H; the drawn one outranks H.
      return subs[0]
    }
    const ranked = cipRank(end, subs, perceived)
    return ranked[0]
  }
  const highA = rankAt(a, subsA)
  const highB = rankAt(b, subsB)

  const posA = atomPos(perceived, a)
  const posB = atomPos(perceived, b)
  const dx = posB.x - posA.x
  const dy = posB.y - posA.y

  const sideOf = (end: 'a' | 'b', sub: AtomId | 'H'): number => {
    let p: { x: number; y: number }
    if (sub === 'H') {
      const drawn = end === 'a' ? subsA : subsB
      const centre = end === 'a' ? a : b
      p = implicitHPos(perceived, centre, drawn)
    } else {
      p = atomPos(perceived, sub)
    }
    const origin = end === 'a' ? posA : posB
    return cross2d(dx, dy, p.x - origin.x, p.y - origin.y)
  }

  const sideA = sideOf('a', highA)
  const sideB = sideOf('b', highB)
  if (Math.abs(sideA) < 1e-6 || Math.abs(sideB) < 1e-6) return null
  const descriptor: 'E' | 'Z' = (sideA > 0) === (sideB > 0) ? 'Z' : 'E'

  // cis/trans alias: only when the two ends share an identical substituent.
  let cisTrans: 'cis' | 'trans' | undefined
  const sig = (sub: AtomId | 'H', end: AtomId): string => {
    if (sub === 'H') return 'H'
    return `${perceived.atomById.get(sub)?.element ?? ''}:${cipEnvironmentSignature(sub, end, perceived)}`
  }
  const sigA = sig(highA, a)
  const sigB = sig(highB, b)
  void sigA
  void sigB
  // Find any identical pair across the two ends.
  const allA: Array<AtomId | 'H'> = subsA.length > 0 ? subsA : ['H']
  const allB: Array<AtomId | 'H'> = subsB.length > 0 ? subsB : ['H']
  outer: for (const sa of allA) {
    for (const sb of allB) {
      if (sig(sa, a) === sig(sb, b)) {
        const sA = sideOf('a', sa)
        const sB = sideOf('b', sb)
        if (Math.abs(sA) < 1e-6 || Math.abs(sB) < 1e-6) continue
        cisTrans = (sA > 0) === (sB > 0) ? 'cis' : 'trans'
        break outer
      }
    }
  }

  return { descriptor, cisTrans }
}

/**
 * R/S for one tetrahedral carbon `centre` with four substituents.
 * Returns null when the centre is not stereogenic (substituents not all
 * distinct), and { descriptor: null } when the configuration is not
 * specified by the drawing (all bonds in the plane).
 */
export const rsForCenter = (
  centre: AtomId,
  perceived: PerceivedMolecule,
): { descriptor: 'R' | 'S' | null; specified: boolean } | null => {
  const { adjacency } = perceived
  const centreAtom = perceived.atomById.get(centre)
  if (!centreAtom || centreAtom.element !== 'C') return null
  const neighbours = (adjacency.get(centre) ?? []).filter((n) => n.bond.order === 1).map((n) => n.atomId)
  const hCount = perceived.implicitH.get(centre) ?? 0
  // A stereocentre needs exactly four substituents (drawn + implicit H).
  if (neighbours.length + hCount !== 4) return null
  if (neighbours.length < 3) return null

  // CIP ranking of all four substituents (implicit H = atomic number 1).
  const subs: Array<AtomId | 'H'> = [...neighbours]
  for (let i = 0; i < hCount; i += 1) subs.push('H')
  const compareSub = (x: AtomId | 'H', y: AtomId | 'H'): number => {
    if (x === 'H' && y === 'H') return 0
    if (x === 'H') return 1
    if (y === 'H') return -1
    return compareCipSubstituents(x, y, centre, centre, perceived)
  }
  const ranked = [...subs].sort(compareSub)
  // All four must be distinct.
  for (let i = 0; i < ranked.length - 1; i += 1) {
    if (compareSub(ranked[i], ranked[i + 1]) === 0) return null
  }

  const posOf = (id: AtomId): Vec3 => {
    const point = perceived.atomById.get(id)!
    const bond = getBondBetween(adjacency, centre, id)
    const fromCentre = bond && stereoBondFrom(bond, (atom) => adjacency.get(atom)?.length ?? 0) === centre
    const z = fromCentre && bond.stereo === 'wedge' ? 1 : fromCentre && bond.stereo === 'hash' ? -1 : 0
    // Right-handed coordinates: x right, y up, z toward the viewer.
    // Canvas y increases down. Normalise the projected direction so drawing
    // a substituent bond shorter or longer does not change its chirality.
    const x = point.x - centreAtom.x
    const y = centreAtom.y - point.y
    const length = Math.hypot(x, y)
    return length > 0 ? { x: x / length, y: y / length, z } : { x: 0, y: 0, z: 0 }
  }
  const drawn = ranked.filter((id) => id !== 'H').map(posOf)
  if (drawn.some((p) => p.x === 0 && p.y === 0) || drawn.every((p) => p.z === 0)) {
    return { descriptor: null, specified: false }
  }

  // An implicit H is the lowest priority. For three drawn vectors a,b,c,
  // taking H as -(a+b+c) gives exactly 4*det(a,b,c), so the sign can
  // be computed without making up a screen position for the hydrogen.
  const [p1, p2, p3, p4] = drawn
  const volume = p4
    ? det3(sub(p1, p4), sub(p2, p4), sub(p3, p4))
    : det3(p1, p2, p3)
  if (Math.abs(volume) < 1e-8) return { descriptor: null, specified: false }
  // With the lowest priority away, 1 → 2 → 3 clockwise is R.
  return { descriptor: volume < 0 ? 'R' : 'S', specified: true }
}

/**
 * Full stereo analysis for a parent (chain or ring) given its atoms in
 * numbering order and a locant lookup.
 */
export const analyzeStereo = (
  parentAtoms: AtomId[],
  locantOf: (atomId: AtomId) => number,
  perceived: PerceivedMolecule,
): StereoResult => {
  const doubleBonds: DoubleBondStereo[] = []
  const centers: CenterStereo[] = []
  let unspecified = false

  for (let i = 0; i < parentAtoms.length; i += 1) {
    const a = parentAtoms[i]
    const b = parentAtoms[(i + 1) % parentAtoms.length]
    const isRingClosure = i === parentAtoms.length - 1
    // For chains, only consecutive pairs; for rings, the closure pair too.
    // The caller passes a ring flag via parentAtoms being cyclic; we detect
    // the closure bond by checking whether a bond exists between them.
    if (isRingClosure) {
      const bond = getBondBetween(perceived.adjacency, a, b)
      if (!bond || bond.order !== 2) continue
    } else {
      const bond = getBondBetween(perceived.adjacency, a, b)
      if (!bond || bond.order !== 2) continue
    }
    // Double bonds inside a ring are configurationally locked (cis for
    // small rings); E/Z is only written for acyclic double bonds.
    const inSameRing = perceived.rings.some((r) => r.atoms.includes(a) && r.atoms.includes(b))
    if (inSameRing) continue
    const locant = Math.min(locantOf(a), locantOf(b))
    const ez = ezForDoubleBond(a, b, perceived)
    if (ez) {
      doubleBonds.push({ locant, descriptor: ez.descriptor, cisTrans: ez.cisTrans })
    }
  }

  for (const atomId of parentAtoms) {
    const rs = rsForCenter(atomId, perceived)
    if (!rs) continue
    const locant = locantOf(atomId)
    centers.push({ locant, descriptor: rs.descriptor, specified: rs.specified })
    if (!rs.specified) unspecified = true
  }

  // meso: two stereocentres in identical environments with opposite configs.
  let meso = false
  if (centers.filter((c) => c.specified).length >= 2) {
    for (let i = 0; i < parentAtoms.length; i += 1) {
      for (let j = i + 1; j < parentAtoms.length; j += 1) {
        const ci = centers.find((c) => c.locant === locantOf(parentAtoms[i]))
        const cj = centers.find((c) => c.locant === locantOf(parentAtoms[j]))
        if (!ci || !cj || !ci.specified || !cj.specified) continue
        if (ci.descriptor === cj.descriptor) continue
        // Environment signature: sorted CIP signatures of the four substituents.
        const sigOf = (centre: AtomId): string => {
          const nbrs = (perceived.adjacency.get(centre) ?? []).map((n) => n.atomId)
          const sigs = nbrs
            .map((n) => cipEnvironmentSignature(n, centre, perceived))
            .sort()
            .join(';')
          const h = perceived.implicitH.get(centre) ?? 0
          return `${sigs}|H${h}`
        }
        if (sigOf(parentAtoms[i]) === sigOf(parentAtoms[j])) {
          meso = true
        }
      }
    }
  }

  // Build the combined prefix, descriptors ordered by locant.
  const tokens: Array<{ locant: number; text: string }> = []
  for (const db of doubleBonds) {
    tokens.push({ locant: db.locant, text: db.descriptor })
  }
  for (const c of centers) {
    if (c.specified && c.descriptor) {
      tokens.push({ locant: c.locant, text: c.descriptor })
    }
  }
  tokens.sort((x, y) => x.locant - y.locant)
  // P-91.3 / P-93.4: cite the parent locant even for one descriptor
  // (e.g. (2R)-butan-2-ol and (2Z)-but-2-ene). A one-atom parent
  // with no numbered position (e.g. halogenated methane) has no locant.
  const prefix = tokens.length
    ? `(${tokens.map((t) => `${parentAtoms.length === 1 ? '' : t.locant}${t.text}`).join(',')})-`
    : ''

  // A simple cis/trans alias must not drop a separate R/S descriptor.
  const cisTransAlias =
    tokens.length === 1 && doubleBonds.length === 1 ? doubleBonds[0].cisTrans : undefined

  return { prefix, doubleBonds, centers, meso, unspecified, cisTransAlias }
}

/** Full cis/trans alias name for a molecule whose main name carries an E/Z
 * prefix: replace the stereo prefix with 顺-/反- (zh) or cis-/trans- (en).
 * E.g. "(2Z)-but-2-ene" -> "cis-but-2-ene"; "(2Z)-2-丁烯" -> "顺-2-丁烯". */
export const buildCisTransAlias = (
  name: string,
  stereoPrefix: string,
  cisTrans: 'cis' | 'trans' | undefined,
  language: Language,
): string | undefined => {
  if (!cisTrans || !stereoPrefix) return undefined
  const word = cisTrans === 'cis' ? (language === 'zh' ? '顺' : 'cis') : language === 'zh' ? '反' : 'trans'
  return `${word}-${name.slice(stereoPrefix.length)}`
}
