import { useEffect, useState } from 'react';
import type { AnalysisRequest, AnalysisResponse } from '../engine/analysis.worker';
import { analyzeBasics, namingUnavailable, type MoleculeAnalysis } from '../engine/analysisEngine';
import type { Language } from '../i18n';
import type { Molecule } from '../types/molecule';

const debounceMs = 120;
const timeoutMs = 5_000;
type CurrentAnalysis = AnalysisRequest & { result: MoleculeAnalysis; pending: boolean };

export function useMoleculeAnalysis(molecule: Molecule, language: Language) {
  const [latest, setLatest] = useState<CurrentAnalysis>();

  useEffect(() => {
    let cancelled = false;
    let finished = false;
    let worker: Worker | undefined;
    let timeout: number | undefined;
    let basics: MoleculeAnalysis | undefined;

    const stopWorker = () => {
      window.clearTimeout(timeout);
      worker?.terminate();
    };

    const finish = (result: MoleculeAnalysis) => {
      if (cancelled || finished) return;
      finished = true;
      stopWorker();
      setLatest({ molecule, language, result, pending: false });
    };

    const fail = () => {
      if (cancelled || finished) return;
      finish(namingUnavailable(basics ?? analyzeBasics(molecule, language), language));
    };

    const debounce = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('../engine/analysis.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<AnalysisResponse>) => {
          if (cancelled || finished) return;
          if (data.stage === 'complete') {
            finish(data.analysis);
          } else {
            basics = data.analysis;
            // Only naming is subject to the timeout. Never discard the basics.
            timeout = window.setTimeout(() => finish(namingUnavailable(
              data.analysis, language, language === 'zh' ? '命名计算超时。' : 'Naming timed out.',
            )), timeoutMs);
            setLatest({
              molecule, language, pending: true,
              result: data.analysis.status === 'ok' ? {
                ...data.analysis, statusText: language === 'zh' ? '正在命名…' : 'Naming…',
              } : data.analysis,
            });
          }
        };
        worker.onerror = (event) => {
          event.preventDefault();
          fail();
        };
        worker.onmessageerror = fail;
        worker.postMessage({ molecule, language } satisfies AnalysisRequest);
      } catch {
        fail();
      }
    }, debounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
      stopWorker();
    };
  }, [molecule, language]);

  const current = latest?.molecule === molecule && latest.language === language ? latest : undefined;
  return {
    pending: current?.pending ?? true,
    analysis: current?.result ?? {
      status: 'empty' as const,
      statusText: language === 'zh' ? '正在分析…' : 'Analyzing…',
      atomCount: molecule.atoms.length, bondCount: molecule.bonds.length, ringCount: 0,
      name: '-', formula: '-', type: '-', details: [], namingAnalysis: [], ruleTrace: [],
    },
  };
}
