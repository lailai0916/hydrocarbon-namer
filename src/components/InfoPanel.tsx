import type { MoleculeAnalysis } from '../engine/analysisEngine';
import { useI18n, type TranslationKey } from '../i18n';

interface InfoPanelProps {
  analysis: MoleculeAnalysis;
  pending: boolean;
  atomCount: number;
  bondCount: number;
}

const statusStyleMap: Record<MoleculeAnalysis['status'], string> = {
  empty:
    'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  illegal:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300',
  unsupported:
    'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
};

const cardClass =
  'rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900';

/** Display name for a principal functional group kind. */
const GROUP_DISPLAY: Record<string, { zh: string; en: string }> = {
  'carboxylic-acid': { zh: '羧酸（-COOH）', en: 'Carboxylic acid (-COOH)' },
  'sulfonic-acid': { zh: '磺酸（-SO3H）', en: 'Sulfonic acid (-SO3H)' },
  anhydride: { zh: '酸酐', en: 'Acid anhydride' },
  ester: { zh: '酯（-COOR）', en: 'Ester (-COOR)' },
  'acyl-halide': { zh: '酰卤（-COX）', en: 'Acyl halide (-COX)' },
  amide: { zh: '酰胺（-CONH2）', en: 'Amide (-CONH2)' },
  nitrile: { zh: '腈（-CN）', en: 'Nitrile (-CN)' },
  aldehyde: { zh: '醛（-CHO）', en: 'Aldehyde (-CHO)' },
  ketone: { zh: '酮（>C=O）', en: 'Ketone (>C=O)' },
  phenol: { zh: '酚（Ar-OH）', en: 'Phenol (Ar-OH)' },
  alcohol: { zh: '醇（-OH）', en: 'Alcohol (-OH)' },
  amine: { zh: '胺（-NH2）', en: 'Amine (-NH2)' },
  ether: { zh: '醚（-O-）', en: 'Ether (-O-)' },
  thiol: { zh: '硫醇（-SH）', en: 'Thiol (-SH)' },
  thioether: { zh: '硫醚（-S-）', en: 'Thioether (-S-)' },
  nitro: { zh: '硝基（-NO2）', en: 'Nitro (-NO2)' },
  nitroso: { zh: '亚硝基（-NO）', en: 'Nitroso (-NO)' },
  halo: { zh: '卤素', en: 'Halogen' },
  alkene: { zh: '烯烃（C=C）', en: 'Alkene (C=C)' },
  alkyne: { zh: '炔烃（C≡C）', en: 'Alkyne (C≡C)' },
};

const PARENT_KEY: Record<string, TranslationKey> = {
  chain: 'panel.parent.chain',
  ring: 'panel.parent.ring',
  benzene: 'panel.parent.benzene',
  fused: 'panel.parent.fused',
  spiro: 'panel.parent.spiro',
  bridged: 'panel.parent.bridged',
  heterocycle: 'panel.parent.heterocycle',
  retained: 'panel.parent.retained',
  phane: 'panel.parent.phane',
};

export function InfoPanel({
  analysis,
  pending,
  atomCount,
  bondCount,
}: InfoPanelProps) {
  const { t, language } = useI18n();
  const isOk = analysis.status === 'ok' && !pending;
  const group = analysis.principalGroup
    ? GROUP_DISPLAY[analysis.principalGroup]
    : undefined;
  const parentKey = analysis.parentKind
    ? PARENT_KEY[analysis.parentKind]
    : undefined;
  const stereoParts: string[] = [];
  if (analysis.stereochemistry) stereoParts.push(analysis.stereochemistry);
  if (analysis.cisTransAlias) stereoParts.push(analysis.cisTransAlias);
  if (analysis.meso) stereoParts.push(t('panel.meso'));

  return (
    <aside
      aria-busy={pending}
      className="h-full overflow-auto rounded-2xl border border-zinc-200 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90"
    >
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          {t('panel.naming')}
        </h2>

        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-sm font-medium ${statusStyleMap[analysis.status]}`}
        >
          {analysis.statusText}
        </div>

        <section className={cardClass}>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">
                {t('panel.currentName')}
              </dt>
              <dd className="mt-1 break-all text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {analysis.name}
              </dd>
            </div>

            {analysis.retainedName ? (
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t(analysis.parentKind === 'phane' ? 'panel.commonName' : 'panel.retainedName')}
                </dt>
                <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
                  {analysis.retainedName}
                </dd>
              </div>
            ) : null}

            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">
                {t('panel.formula')}
              </dt>
              <dd className="mt-1 font-mono text-base text-zinc-900 dark:text-zinc-100">
                {analysis.formula}
              </dd>
            </div>

            <div className="border-t border-zinc-200 pt-2 dark:border-zinc-800">
              <dt className="sr-only">{t('panel.statistics')}</dt>
              <dd>
                <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-zinc-600 dark:text-zinc-400">
                  <li>{t('panel.atoms', { count: atomCount })}</li>
                  <li>{t('panel.bonds', { count: bondCount })}</li>
                  <li>{t('panel.rings', { count: analysis.formula === '-' && pending ? '…' : analysis.ringCount })}</li>
                </ul>
              </dd>
            </div>

            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">
                {t('panel.type')}
              </dt>
              <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
                {analysis.type}
              </dd>
            </div>

            {isOk ? (
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t('panel.principalGroup')}
                </dt>
                <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
                  {group
                    ? language === 'zh'
                      ? group.zh
                      : group.en
                    : t('panel.noPrincipalGroup')}
                </dd>
              </div>
            ) : null}

            {isOk && parentKey ? (
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t('panel.parentKind')}
                </dt>
                <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
                  {t(parentKey)}
                </dd>
              </div>
            ) : null}

            {isOk && stereoParts.length > 0 ? (
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t('panel.stereochemistry')}
                </dt>
                <dd className="mt-1 text-zinc-900 dark:text-zinc-100">
                  {stereoParts.join(' · ')}
                </dd>
              </div>
            ) : null}
          </dl>
        </section>

        {isOk && analysis.ruleTrace.length > 0 ? (
          <section className={cardClass}>
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              {t('panel.ruleTrace')}
            </h3>
            <ul className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
              {analysis.ruleTrace.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {isOk && analysis.highSchoolVariant ? (
          <section
            className={`${cardClass} border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30`}
          >
            <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
              {t('panel.highSchoolVariant')}
            </h3>
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
              {analysis.highSchoolVariant}
            </p>
          </section>
        ) : null}

        {analysis.namingAnalysis.length > 0 ? (
          <section className={cardClass}>
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              {t('panel.analysis')}
            </h3>
            <ul className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
              {analysis.namingAnalysis.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {analysis.details.length > 0 ? (
          <section className={`${cardClass} border-dashed`}>
            <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              {t('panel.details')}
            </h3>
            <ul className="mt-2 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
              {analysis.details.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </aside>
  );
}
