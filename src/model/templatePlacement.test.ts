import { describe, expect, it } from 'vitest';
import { stampTemplate } from './moleculeModel';
import { templateAttachmentAim, templatePlacement } from './templatePlacement';
import { findTemplate, STAMP_BOND } from './templates';
import type { Molecule } from '../types/molecule';

describe('template placement', () => {
  it('stamps a free ring exactly over the centered preview', () => {
    const benzene = findTemplate('benzene')!;
    const center = { x: 492.5, y: 305.25 };
    const preview = templatePlacement(benzene, center);
    expect(preview[0]).toEqual({ element: 'C', x: 492.5, y: 247.25 });
    const stamped = stampTemplate(
      { atoms: [], bonds: [] },
      benzene,
      center.x,
      center.y
    );
    expect(
      stamped.atoms.map(({ x, y, element }) => ({ x, y, element }))
    ).toEqual(preview);
    expect(stamped.bonds).toHaveLength(6);
  });

  it.each(['benzene', 'cooh'])(
    'snaps preview and placement for attached %s to the shared anchor',
    (id) => {
      const template = findTemplate(id)!;
      const molecule: Molecule = {
        atoms: [{ id: 'target', element: 'C', x: 244, y: 337 }],
        bonds: [],
      };
      const target = molecule.atoms[0];
      const point = templateAttachmentAim(target);
      const preview = templatePlacement(template, point, target);
      const stamped = stampTemplate(
        molecule,
        template,
        point.x,
        point.y,
        target.id
      );
      expect(
        stamped.atoms.slice(1).map(({ x, y, element }) => ({ x, y, element }))
      ).toEqual(preview);
      expect(preview[template.anchor]).toMatchObject({
        x: target.x + STAMP_BOND,
        y: target.y,
      });
      expect(stamped.bonds.at(-1)).toMatchObject({
        a: target.id,
        b: stamped.atoms[1 + template.anchor].id,
        order: 1,
      });
    }
  );
});
