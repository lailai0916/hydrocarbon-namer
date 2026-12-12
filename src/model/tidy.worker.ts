import type { Molecule } from '../types/molecule';
import { tidyMolecule } from './tidyMolecule';

self.onmessage = async ({ data }: MessageEvent<Molecule>) => {
  try {
    const molecule = await tidyMolecule(data);
    self.postMessage({ molecule: molecule === data ? undefined : molecule });
  } catch {
    self.postMessage({});
  }
};
