import { useEffect, useState } from 'react';
import type {
  AnalysisRequest,
  AnalysisResponse,
} from '../engine/analysis.worker';
import type { MoleculeAnalysis } from '../engine/analysisEngine';
import type { Language } from '../i18n';
import type { Molecule } from '../types/molecule';

const debounceMs = 120;
const timeoutMs = 5_000;

type CompletedAnalysis = AnalysisRequest & { result: AnalysisResponse };

function placeholder(pending: boolean, language: Language): MoleculeAnalysis {
  return {
    status: pending ? 'empty' : 'unsupported',
    statusText: pending
      ? language === 'zh'
        ? '正在分析…'
        : 'Analyzing…'
      : language === 'zh'
        ? '暂不支持命名当前结构。'
        : 'Naming is not supported for this structure.',
    name: '-',
    formula: '-',
    type: '-',
    details: [],
    namingAnalysis: [],
    ruleTrace: [],
  };
}

export function useMoleculeAnalysis(molecule: Molecule, language: Language) {
  const [completed, setCompleted] = useState<CompletedAnalysis>();

  useEffect(() => {
    let cancelled = false;
    let finished = false;
    let worker: Worker | undefined;
    let timeout: number | undefined;

    const stopWorker = () => {
      window.clearTimeout(timeout);
      worker?.terminate();
    };

    const finish = (result: AnalysisResponse) => {
      if (cancelled || finished) return;
      finished = true;
      stopWorker();
      setCompleted({ molecule, language, result });
    };

    const debounce = window.setTimeout(() => {
      try {
        worker = new Worker(
          new URL('../engine/analysis.worker.ts', import.meta.url),
          {
            type: 'module',
          }
        );
        worker.onmessage = ({ data }: MessageEvent<AnalysisResponse>) =>
          finish(data);
        worker.onerror = (event) => {
          event.preventDefault();
          finish(null);
        };
        worker.onmessageerror = () => finish(null);
        timeout = window.setTimeout(() => finish(null), timeoutMs);
        worker.postMessage({ molecule, language } satisfies AnalysisRequest);
      } catch {
        finish(null);
      }
    }, debounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
      stopWorker();
    };
  }, [molecule, language]);

  const current =
    completed?.molecule === molecule && completed.language === language
      ? completed
      : undefined;
  const pending = current === undefined;
  return {
    pending,
    analysis: current?.result ?? placeholder(pending, language),
  };
}
