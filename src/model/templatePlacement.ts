import {
  STAMP_BOND,
  templateAtomPositions,
  type MoleculeTemplate,
} from './templates';

interface Point {
  x: number;
  y: number;
}

/** Default placement direction when stamping directly onto an atom. */
export const templateAttachmentAim = (target: Point): Point => ({
  x: target.x + STAMP_BOND,
  y: target.y,
});

/** The same fragment coordinates are used to draw the preview and commit. */
export const templatePlacement = (
  template: MoleculeTemplate,
  point: Point,
  target?: Point
) => {
  if (!target) return templateAtomPositions(template, point.x, point.y);

  const dx = point.x - target.x;
  const dy = point.y - target.y;
  const distance = Math.hypot(dx, dy);
  const placedAnchor = {
    x: target.x + STAMP_BOND * (distance > 1 ? dx / distance : 1),
    y: target.y + STAMP_BOND * (distance > 1 ? dy / distance : 0),
  };
  const anchor = template.atoms[template.anchor];
  return templateAtomPositions(
    template,
    placedAnchor.x - anchor.dx,
    placedAnchor.y - anchor.dy
  );
};
