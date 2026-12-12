import { useId, useRef } from 'react';
import { EXAMPLES, type ExampleMolecule } from '../model/examples';
import { useI18n } from '../i18n';

interface ExampleGalleryProps {
  onLoad: (example: ExampleMolecule) => void;
  activeExampleId: string | null;
}

const regularExamples = EXAMPLES.filter(
  (example) => example.group === 'validation'
);
const testExamples = EXAMPLES.filter((example) => example.group === 'edge');

export function ExampleGallery({
  onLoad,
  activeExampleId,
}: ExampleGalleryProps) {
  const { t, language } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  function renderExamples(items: ExampleMolecule[]) {
    return (
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((example) => {
          const active = activeExampleId === example.id;
          const name = language === 'zh' ? example.zh : example.en;
          const note = language === 'zh' ? example.noteZh : example.noteEn;
          return (
            <li key={example.id} className="min-w-0">
              <button
                type="button"
                onClick={() => {
                  onLoad(example);
                  dialog.current?.close();
                }}
                title={t('gallery.load')}
                aria-pressed={active}
                className={`h-full w-full rounded-lg border px-3 py-2 text-left text-sm transition ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="block font-mono text-[11px] opacity-70">
                  {example.formula}
                </span>
                <span className="block [overflow-wrap:anywhere] font-medium">
                  {name}
                </span>
                {note ? (
                  <span className="mt-0.5 block text-xs opacity-70">
                    {note}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="inline-flex h-8 shrink-0 items-center rounded-md border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        {t('gallery.title')}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="fixed inset-0 m-auto max-h-[85dvh] w-[min(42rem,calc(100vw-1.5rem))] overflow-auto overscroll-contain rounded-2xl border border-zinc-200 bg-white px-4 pb-4 text-zinc-900 shadow-xl backdrop:bg-black/35 sm:px-5 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
      >
        <header className="sticky top-0 z-10 mb-3 flex items-center justify-between gap-2 border-b border-zinc-200 bg-white py-3 dark:border-zinc-700 dark:bg-zinc-900">
          <h2 className="font-semibold" id={titleId}>
            {t('gallery.title')}
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label={t('action.close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <section>
          <h3 className="mb-2 text-sm font-semibold">
            {t('gallery.validation')}
          </h3>
          {renderExamples(regularExamples)}
        </section>
        <details className="mt-4 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
          <summary className="cursor-pointer text-sm font-semibold">
            {t('gallery.edge')}
          </summary>
          <div className="mt-3">{renderExamples(testExamples)}</div>
        </details>
      </dialog>
    </>
  );
}
