import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisRequest } from './analysis.worker';
import { analyzeMolecule } from './analysisEngine';

vi.mock('./analysisEngine', () => ({ analyzeMolecule: vi.fn() }));

async function startWorker() {
  vi.resetModules();
  const scope = {
    postMessage: vi.fn(),
    onmessage: undefined as
      ((event: { data: AnalysisRequest }) => void) | undefined,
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
    molecule: { atoms: [], bonds: [] },
    language: 'zh',
  };

  it('returns a normal analysis to the editor', async () => {
    const scope = await startWorker();
    const result = {
      status: 'empty' as const,
      statusText: '空白',
      formula: '-',
      name: '-',
      type: '-',
      details: [],
      namingAnalysis: [],
      ruleTrace: [],
    };
    vi.mocked(analyzeMolecule).mockReturnValueOnce(result);
    scope.onmessage?.({ data });
    expect(analyzeMolecule).toHaveBeenCalledWith(data.molecule, data.language);
    expect(scope.postMessage).toHaveBeenCalledWith(result);
  });

  it('reports an analysis failure without throwing into the editor', async () => {
    const scope = await startWorker();
    vi.mocked(analyzeMolecule).mockImplementationOnce(() => {
      throw new Error('Unable to analyze');
    });
    expect(() => scope.onmessage?.({ data })).not.toThrow();
    expect(scope.postMessage).toHaveBeenCalledWith(null);
  });
});
