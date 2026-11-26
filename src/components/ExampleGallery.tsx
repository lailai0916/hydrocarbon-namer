import { EXAMPLES, type ExampleMolecule } from '../model/examples';
import { useI18n } from '../i18n';

interface ExampleGalleryProps {
  onLoad: (example: ExampleMolecule) => void;
  activeExampleId: string | null;
}

export function ExampleGallery({
  onLoad,
  activeExampleId,
}: ExampleGalleryProps) {
  const { t, language } = useI18n();
  const validation = EXAMPLES.filter((e) => e.group === 'validation');
  const edge = EXAMPLES.filter((e) => e.group === 'edge');

  const renderGroup = (title: string, items: ExampleMolecule[]) => (
    <section>
      <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
        {title}
      </h3>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((example) => {
          const active = activeExampleId === example.id;
          const name = language === 'zh' ? example.zh : example.en;
          const note = language === 'zh' ? example.noteZh : example.noteEn;
          return (
            <button
              key={example.id}
              type="button"
              onClick={() => onLoad(example)}
              title={t('gallery.load')}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800'
              }`}
            >
              <span className="block font-mono text-xs opacity-70">
                {example.formula}
              </span>
              <span className="mt-0.5 block text-sm font-semibold">{name}</span>
              {note ? (
                <span className="mt-0.5 block text-xs opacity-70">{note}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white/90 px-5 py-4 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
        {t('gallery.title')}
      </h2>
      <div className="mt-3 space-y-4">
        {renderGroup(t('gallery.validation'), validation)}
        {renderGroup(t('gallery.edge'), edge)}
      </div>
    </section>
  );
}
