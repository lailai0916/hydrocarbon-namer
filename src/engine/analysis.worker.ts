import { analyzeBasics, analyzeMolecule, namingUnavailable, type MoleculeAnalysis } from './analysisEngine';
import type { Language } from '../i18n';
import type { Molecule } from '../types/molecule';

export interface AnalysisRequest {
  molecule: Molecule;
  language: Language;
}

export type AnalysisResponse = {
  stage: 'basics' | 'complete';
  analysis: MoleculeAnalysis;
};

self.onmessage = ({ data }: MessageEvent<AnalysisRequest>) => {
  const basics = analyzeBasics(data.molecule, data.language);
  self.postMessage({ stage: 'basics', analysis: basics } satisfies AnalysisResponse);
  let result: MoleculeAnalysis;
  try {
    result = analyzeMolecule(data.molecule, data.language, basics);
  } catch {
    result = namingUnavailable(basics, data.language);
  }
  self.postMessage({ stage: 'complete', analysis: result } satisfies AnalysisResponse);
};
