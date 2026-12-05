import { analyzeMolecule, type MoleculeAnalysis } from './analysisEngine';
import type { Language } from '../i18n';
import type { Molecule } from '../types/molecule';

export interface AnalysisRequest {
  molecule: Molecule;
  language: Language;
}

export type AnalysisResponse = MoleculeAnalysis | null;

self.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  let result: AnalysisResponse = null;

  try {
    result = analyzeMolecule(data.molecule, data.language);
  } catch {
    // The editor must remain usable even if the analyzer throws.
  }

  self.postMessage(result);
};
