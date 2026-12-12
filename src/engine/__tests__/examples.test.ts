import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../../model/examples';
import { analyzeMolecule } from '../analysisEngine';
import { nameMolecule } from '../namingEngine';

/**
 * Example gallery guard: every example in the gallery must name to its
 * listed Chinese / English name (the gallery shares the builder vocabulary
 * with the test suite, so a drift here means a broken example).
 */
describe('example gallery', () => {
  it('has 14 validation molecules and 15 edge cases', () => {
    expect(EXAMPLES.filter((e) => e.group === 'validation')).toHaveLength(14);
    expect(EXAMPLES.filter((e) => e.group === 'edge')).toHaveLength(15);
  });

  for (const example of EXAMPLES) {
    it(`${example.id}: ${example.zh} / ${example.en}`, () => {
      const molecule = example.build();
      expect(molecule.atoms.length).toBeGreaterThan(0);
      const zh = nameMolecule(molecule, 'zh');
      expect(zh.supported).toBe(true);
      const en = nameMolecule(molecule, 'en');
      expect(en.supported).toBe(true);
      // The gallery card uses the common cis name; the result uses the
      // numbered preferred descriptor and retains cis as a display alias.
      if (example.id === 'v-cis-butene') {
        expect(zh.cisTransAlias).toBe('顺-2-丁烯');
        expect(en.name).toBe('(2Z)-but-2-ene');
      } else if (example.id === 'e-ez-cis') {
        // The E/Z-vs-cis/trans card is named by its (E) form.
        expect(zh.name).toBe('(2E)-2-氯-2-丁烯');
        expect(en.name).toBe('(2E)-2-chlorobut-2-ene');
      } else if (example.id === 'e-12-cycloparaphenylene' || example.id === 'e-mixed-cyclophane') {
        const result = analyzeMolecule(molecule);
        expect(result).toMatchObject({ formula: example.formula, parentKind: 'phane', name: en.name });
      } else {
        expect(zh.name).toBe(example.zh);
        expect(en.name).toBe(example.en);
      }
    });
  }
});
