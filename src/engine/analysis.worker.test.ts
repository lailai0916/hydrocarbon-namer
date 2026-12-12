import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisRequest } from './analysis.worker';
import { analyzeBasics, analyzeMolecule } from './analysisEngine';

vi.mock('./analysisEngine', async (importOriginal) => ({
  ...await importOriginal<typeof import('./analysisEngine')>(),
  analyzeMolecule: vi.fn(),
}));

async function startWorker() {
  vi.resetModules();
  const scope = {
    postMessage: vi.fn(),
    onmessage: undefined as ((event: {data: AnalysisRequest}) => void) | undefined,
  };
  vi.stubGlobal('self', scope);
  await import('./analysis.worker');
  return scope;
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('naming worker', () => {
  const data: AnalysisRequest = {
    molecule: { atoms: [{ id: 'a', element: 'C', x: 0, y: 0 }], bonds: [] },
    language: 'zh',
  };

  it('publishes the formula and counts before calling the naming engine', async () => {
    const scope = await startWorker();
    const basics = analyzeBasics(data.molecule, data.language);
    const result = { ...basics, name: '甲烷' };
    vi.mocked(analyzeMolecule).mockImplementationOnce(() => {
      expect(scope.postMessage).toHaveBeenCalledExactlyOnceWith({ stage: 'basics', analysis: basics });
      return result;
    });
    scope.onmessage?.({ data });
    expect(scope.postMessage).toHaveBeenNthCalledWith(2, { stage: 'complete', analysis: result });
  });

  it('keeps basic analysis available when naming throws', async () => {
    const scope = await startWorker();
    vi.mocked(analyzeMolecule).mockImplementationOnce(() => { throw new Error('Unable to name'); });
    expect(() => scope.onmessage?.({ data })).not.toThrow();
    expect(scope.postMessage).toHaveBeenNthCalledWith(2, {
      stage: 'complete',
      analysis: expect.objectContaining({ status: 'unsupported', formula: 'CH4', atomCount: 1, bondCount: 0, ringCount: 0 }),
    });
  });
});
