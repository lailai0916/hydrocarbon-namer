import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type {
  AtomId,
  Bond,
  Element,
  Molecule,
  ToolMode,
} from '../types/molecule';
import { stereoBondFrom } from '../model/moleculeModel';
import type { MoleculeTemplate } from '../model/templates';
import {
  templateAttachmentAim,
  templatePlacement,
} from '../model/templatePlacement';
import { useI18n } from '../i18n';

interface Point {
  x: number;
  y: number;
}

interface MoleculeCanvasProps {
  molecule: Molecule;
  activeTool: ToolMode;
  activeTemplate: MoleculeTemplate | null;
  aromaticRings?: readonly (readonly AtomId[])[];
  selectedAtomId: AtomId | null;
  selectedBondId: string | null;
  pendingBondStartId: AtomId | null;
  onCanvasClick: (point: Point) => void;
  onAtomClick: (atomId: AtomId) => void;
  onBondClick: (bondId: string) => void;
  onAtomDragStart: (atomId: AtomId) => void;
  onAtomDrag: (atomId: AtomId, point: Point) => void;
  onAtomDragEnd: (atomId: AtomId, point: Point) => void;
}

interface DragState {
  atomId: AtomId;
  pointerId: number;
  moved: boolean;
  startPoint: Point;
}

const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 760;
const ATOM_RADIUS = 16;
const NO_AROMATIC_RINGS: readonly (readonly AtomId[])[] = [];

/** CSS variable for an element's colour. */
const elementColorVar = (element: Element): string => {
  switch (element) {
    case 'C':
      return 'var(--element-c)';
    case 'O':
      return 'var(--element-o)';
    case 'N':
      return 'var(--element-n)';
    case 'S':
      return 'var(--element-s)';
    case 'F':
      return 'var(--element-f)';
    case 'Cl':
      return 'var(--element-cl)';
    case 'Br':
      return 'var(--element-br)';
    case 'I':
      return 'var(--element-i)';
  }
};

const getParallelOffset = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offset: number
) => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;

  return {
    ox: (-dy / length) * offset,
    oy: (dx / length) * offset,
  };
};

const getBondLines = (
  a: { x: number; y: number },
  b: { x: number; y: number },
  order: Bond['order']
) => {
  const line = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };

  if (order === 1) {
    return [line];
  }

  if (order === 2) {
    const offset = getParallelOffset(a.x, a.y, b.x, b.y, 3.6);
    return [
      {
        x1: a.x + offset.ox,
        y1: a.y + offset.oy,
        x2: b.x + offset.ox,
        y2: b.y + offset.oy,
      },
      {
        x1: a.x - offset.ox,
        y1: a.y - offset.oy,
        x2: b.x - offset.ox,
        y2: b.y - offset.oy,
      },
    ];
  }

  const offset = getParallelOffset(a.x, a.y, b.x, b.y, 5.2);
  return [
    {
      x1: a.x + offset.ox,
      y1: a.y + offset.oy,
      x2: b.x + offset.ox,
      y2: b.y + offset.oy,
    },
    line,
    {
      x1: a.x - offset.ox,
      y1: a.y - offset.oy,
      x2: b.x - offset.ox,
      y2: b.y - offset.oy,
    },
  ];
};

/**
 * Wedge / hash geometry. The narrow end is at the marked centre;
 * the wide end is at its substituent. Returns the polygon
 * points for a wedge, or the dash segments for a hash bond.
 */
const stereoBondGeometry = (
  a: { x: number; y: number },
  b: { x: number; y: number },
  narrowAtA: boolean
) => {
  const from = narrowAtA ? a : b;
  const to = narrowAtA ? b : a;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  // Shorten so the wedge does not cover the atom circles.
  const start = 14;
  const end = len - 14;
  const halfWidth = 6;
  const sx = from.x + ux * start;
  const sy = from.y + uy * start;
  const ex = from.x + ux * end;
  const ey = from.y + uy * end;
  const wedgePoints = `${sx},${sy} ${ex + px * halfWidth},${ey + py * halfWidth} ${ex - px * halfWidth},${ey - py * halfWidth}`;
  // Hash: 5 short cross-bars, growing from the narrow end to the wide end.
  const dashes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const count = 5;
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const cx = from.x + ux * (start + (end - start) * t);
    const cy = from.y + uy * (start + (end - start) * t);
    const w = 1 + t * (halfWidth - 1);
    dashes.push({
      x1: cx + px * w,
      y1: cy + py * w,
      x2: cx - px * w,
      y2: cy - py * w,
    });
  }
  return { wedgePoints, dashes };
};

export function MoleculeCanvas({
  molecule,
  activeTool,
  activeTemplate,
  aromaticRings = NO_AROMATIC_RINGS,
  selectedAtomId,
  selectedBondId,
  pendingBondStartId,
  onCanvasClick,
  onAtomClick,
  onBondClick,
  onAtomDragStart,
  onAtomDrag,
  onAtomDragEnd,
}: MoleculeCanvasProps) {
  const { t } = useI18n();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [hover, setHover] = useState<{
    point: Point;
    targetId: AtomId | null;
  } | null>(null);

  const canvasCursor =
    activeTemplate || activeTool.startsWith('add-')
      ? 'cursor-copy'
      : activeTool.startsWith('bond')
        ? 'cursor-crosshair'
        : activeTool === 'delete'
          ? 'cursor-not-allowed'
          : 'cursor-default';

  const { atomMap, degrees } = useMemo(() => {
    const atomMap = new Map(molecule.atoms.map((atom) => [atom.id, atom]));
    const degrees = new Map<AtomId, number>();
    for (const { a, b } of molecule.bonds) {
      degrees.set(a, (degrees.get(a) ?? 0) + 1);
      degrees.set(b, (degrees.get(b) ?? 0) + 1);
    }
    return { atomMap, degrees };
  }, [molecule]);

  // Draw optional aromatic decorations from the worker's ring perception.
  // The actual recorded bonds remain drawable before naming completes.
  const aromaticCircles = useMemo(
    () =>
      aromaticRings.flatMap((ids) => {
        if (ids.length < 3) return [];
        const points = ids.map((id) => atomMap.get(id));
        const atoms = points.filter(
          (atom): atom is NonNullable<typeof atom> => !!atom
        );
        if (atoms.length !== ids.length) return [];

        const cx = atoms.reduce((sum, atom) => sum + atom.x, 0) / atoms.length;
        const cy = atoms.reduce((sum, atom) => sum + atom.y, 0) / atoms.length;
        const radius =
          atoms.reduce(
            (min, atom) => Math.min(min, Math.hypot(atom.x - cx, atom.y - cy)),
            Infinity
          ) * 0.55;
        return [{ cx, cy, radius }];
      }),
    [aromaticRings, atomMap]
  );

  const target = hover?.targetId ? atomMap.get(hover.targetId) : undefined;
  const ghostPositions =
    activeTemplate && hover
      ? templatePlacement(
          activeTemplate,
          target ? templateAttachmentAim(target) : hover.point,
          target
        )
      : null;

  const toSvgPoint = (
    clientX: number,
    clientY: number,
    allowOutside = false
  ): Point | null => {
    const svg = svgRef.current;
    if (!svg) {
      return null;
    }

    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;

    const matrix = svg.getScreenCTM();
    if (!matrix) {
      return null;
    }

    const transformed = point.matrixTransform(matrix.inverse());
    if (!Number.isFinite(transformed.x) || !Number.isFinite(transformed.y)) {
      return null;
    }

    // A responsive viewBox can leave letterboxing. Don't stamp at a nearby
    // edge when someone taps outside the actual drawing area.
    if (
      !allowOutside &&
      (transformed.x < 0 ||
        transformed.x > VIEW_WIDTH ||
        transformed.y < 0 ||
        transformed.y > VIEW_HEIGHT)
    ) {
      return null;
    }
    return {
      x: Math.min(Math.max(transformed.x, 24), VIEW_WIDTH - 24),
      y: Math.min(Math.max(transformed.y, 24), VIEW_HEIGHT - 24),
    };
  };

  const handleCanvasPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    const point = toSvgPoint(event.clientX, event.clientY);
    if (!point) {
      return;
    }

    onCanvasClick(point);
  };

  const handleCanvasPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!activeTemplate) return;
    const point = toSvgPoint(event.clientX, event.clientY);
    const targetId = (event.target as SVGElement).getAttribute('data-atom-id');
    setHover(point ? { point, targetId } : null);
  };

  const handleAtomPointerDown = (
    event: ReactPointerEvent<SVGCircleElement>,
    atomId: AtomId
  ) => {
    event.stopPropagation();

    if (activeTemplate || activeTool !== 'select') {
      return;
    }

    const startPoint = toSvgPoint(event.clientX, event.clientY);
    if (!startPoint) {
      return;
    }

    dragRef.current = {
      atomId,
      pointerId: event.pointerId,
      moved: false,
      startPoint,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleAtomPointerMove = (
    event: ReactPointerEvent<SVGCircleElement>
  ) => {
    const dragState = dragRef.current;
    if (!dragState) {
      return;
    }

    if (event.pointerId !== dragState.pointerId) {
      return;
    }

    const point = toSvgPoint(event.clientX, event.clientY, true);
    if (!point) {
      return;
    }

    if (!dragState.moved) {
      const distance = Math.hypot(
        point.x - dragState.startPoint.x,
        point.y - dragState.startPoint.y
      );

      if (distance < 4) {
        return;
      }

      dragState.moved = true;
      onAtomDragStart(dragState.atomId);
    }

    onAtomDrag(dragState.atomId, point);
  };

  const handleAtomPointerUp = (
    event: ReactPointerEvent<SVGCircleElement>,
    atomId: AtomId
  ) => {
    event.stopPropagation();

    const dragState = dragRef.current;

    if (
      dragState &&
      dragState.pointerId === event.pointerId &&
      dragState.atomId === atomId
    ) {
      const point = toSvgPoint(event.clientX, event.clientY, true);

      if (dragState.moved) {
        if (point) {
          onAtomDragEnd(atomId, point);
        }
      } else {
        onAtomClick(atomId);
      }

      dragRef.current = null;
      return;
    }

    onAtomClick(atomId);
  };

  const handleAtomPointerCancel = (
    event: ReactPointerEvent<SVGCircleElement>
  ) => {
    const dragState = dragRef.current;
    if (!dragState) {
      return;
    }

    if (dragState.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  const handleBondPointerUp = (
    event: ReactPointerEvent<SVGLineElement>,
    bondId: string
  ) => {
    event.stopPropagation();
    onBondClick(bondId);
  };

  const degreeOf = (atomId: AtomId): number => degrees.get(atomId) ?? 0;

  return (
    <div className="relative h-full min-h-0 min-w-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className={`block h-full w-full touch-none ${canvasCursor}`}
        onPointerUp={handleCanvasPointerUp}
        onPointerMove={handleCanvasPointerMove}
        onPointerLeave={() => setHover(null)}
        role="application"
        aria-label={t('canvas.label')}
      >
        <defs>
          <pattern
            id="grid"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="var(--canvas-grid)"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#grid)" />

        {/* Aromatic circles. */}
        {aromaticCircles.map((c, i) => (
          <circle
            key={`ar-${i}`}
            cx={c.cx}
            cy={c.cy}
            r={c.radius}
            fill="none"
            stroke="var(--canvas-ink)"
            strokeWidth={1.4}
            strokeDasharray="5 3"
            pointerEvents="none"
            opacity={0.55}
          />
        ))}

        {molecule.bonds.map((bond) => {
          const atomA = atomMap.get(bond.a);
          const atomB = atomMap.get(bond.b);
          if (!atomA || !atomB) {
            return null;
          }

          const active = selectedBondId === bond.id;
          const stroke = active ? 'var(--canvas-active)' : 'var(--canvas-ink)';
          const stereo = bond.stereo ?? 'none';

          // Wedge / hash bonds (single bonds only).
          if (bond.order === 1 && stereo !== 'none') {
            const narrowAtA = stereoBondFrom(bond, degreeOf) === bond.a;
            const { wedgePoints, dashes } = stereoBondGeometry(
              atomA,
              atomB,
              narrowAtA
            );
            return (
              <g key={bond.id}>
                {stereo === 'wedge' ? (
                  <polygon points={wedgePoints} fill={stroke} />
                ) : (
                  dashes.map((d, i) => (
                    <line
                      key={i}
                      x1={d.x1}
                      y1={d.y1}
                      x2={d.x2}
                      y2={d.y2}
                      stroke={stroke}
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                  ))
                )}
                <line
                  x1={atomA.x}
                  y1={atomA.y}
                  x2={atomB.x}
                  y2={atomB.y}
                  stroke="transparent"
                  strokeWidth={18}
                  pointerEvents={activeTemplate ? 'none' : undefined}
                  onPointerUp={(event) => handleBondPointerUp(event, bond.id)}
                />
              </g>
            );
          }

          const lines = getBondLines(atomA, atomB, bond.order);

          return (
            <g key={bond.id}>
              {lines.map((line, index) => (
                <line
                  key={`${bond.id}-${index}`}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke={stroke}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              ))}

              <line
                x1={atomA.x}
                y1={atomA.y}
                x2={atomB.x}
                y2={atomB.y}
                stroke="transparent"
                strokeWidth={18}
                pointerEvents={activeTemplate ? 'none' : undefined}
                onPointerUp={(event) => handleBondPointerUp(event, bond.id)}
              />
            </g>
          );
        })}

        {/* Template ghost preview. */}
        {ghostPositions && activeTemplate ? (
          <g
            pointerEvents="none"
            opacity={0.45}
            aria-hidden="true"
            data-template-preview=""
          >
            {activeTemplate.bonds.flatMap((bond, i) =>
              getBondLines(
                ghostPositions[bond.a],
                ghostPositions[bond.b],
                bond.order
              ).map((line, j) => (
                <line
                  key={`ghost-bond-${i}-${j}`}
                  {...line}
                  stroke="var(--canvas-ink)"
                  strokeWidth={2.2}
                  strokeDasharray="5 3"
                />
              ))
            )}
            {target ? (
              <line
                x1={target.x}
                y1={target.y}
                x2={ghostPositions[activeTemplate.anchor].x}
                y2={ghostPositions[activeTemplate.anchor].y}
                stroke="var(--canvas-ink)"
                strokeWidth={2.2}
                strokeDasharray="5 3"
              />
            ) : null}
            {ghostPositions.map((p, i) => (
              <g key={`ghost-${i}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={ATOM_RADIUS}
                  fill="var(--canvas-atom)"
                  stroke={elementColorVar(p.element)}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
                <text
                  x={p.x}
                  y={p.y + 0.5}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill={elementColorVar(p.element)}
                  style={{
                    fontWeight: 700,
                    fontSize: p.element.length > 1 ? 11 : 12,
                    userSelect: 'none',
                    pointerEvents: 'none',
                  }}
                >
                  {p.element}
                </text>
              </g>
            ))}
          </g>
        ) : null}

        {molecule.atoms.map((atom) => {
          const selected = selectedAtomId === atom.id;
          const pending = pendingBondStartId === atom.id;
          const highlighted = selected || pending;
          const ringStroke = pending
            ? 'var(--canvas-pending)'
            : 'var(--canvas-active)';
          const color = elementColorVar(atom.element);
          const isCarbon = atom.element === 'C';

          return (
            <g key={atom.id}>
              {highlighted ? (
                <circle
                  cx={atom.x}
                  cy={atom.y}
                  r={ATOM_RADIUS + 8}
                  pointerEvents="none"
                  fill="none"
                  stroke={ringStroke}
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                />
              ) : null}

              <circle
                cx={atom.x}
                cy={atom.y}
                r={ATOM_RADIUS}
                fill="var(--canvas-atom)"
                stroke={isCarbon ? 'var(--canvas-atom-border)' : color}
                strokeWidth={isCarbon ? 1.5 : 2}
                data-atom-id={atom.id}
                onPointerDown={(event) => handleAtomPointerDown(event, atom.id)}
                onPointerMove={handleAtomPointerMove}
                onPointerUp={(event) => handleAtomPointerUp(event, atom.id)}
                onPointerCancel={handleAtomPointerCancel}
              />
              <text
                x={atom.x}
                y={atom.y + 0.5}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={isCarbon ? 'var(--canvas-ink)' : color}
                style={{
                  fontWeight: 700,
                  fontSize: atom.element.length > 1 ? 11 : 12,
                  userSelect: 'none',
                  pointerEvents: 'none',
                }}
              >
                {atom.element}
              </text>
            </g>
          );
        })}
      </svg>

      {activeTemplate ? (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-zinc-200 bg-white/90 px-3 py-1.5 text-xs text-zinc-600 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-300">
          {t('canvas.stampHint')}
        </div>
      ) : null}
    </div>
  );
}
