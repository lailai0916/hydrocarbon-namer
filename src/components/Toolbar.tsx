import type { ToolMode } from '../types/molecule';
import {
  FUNCTIONAL_GROUP_TEMPLATES,
  RING_TEMPLATES,
  type MoleculeTemplate,
} from '../model/templates';
import { useI18n, type TranslationKey } from '../i18n';

interface ToolbarProps {
  activeTool: ToolMode;
  onToolChange: (tool: ToolMode) => void;
  activeTemplate: MoleculeTemplate | null;
  onTemplateChange: (template: MoleculeTemplate | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

interface ToolButtonConfig {
  tool: ToolMode;
  label: TranslationKey;
  short: string;
}

const ATOM_BUTTONS: ToolButtonConfig[] = [
  { tool: 'add-carbon', label: 'tool.addCarbon', short: 'C' },
  { tool: 'add-oxygen', label: 'tool.addOxygen', short: 'O' },
  { tool: 'add-nitrogen', label: 'tool.addNitrogen', short: 'N' },
  { tool: 'add-sulfur', label: 'tool.addSulfur', short: 'S' },
  { tool: 'add-fluorine', label: 'tool.addFluorine', short: 'F' },
  { tool: 'add-chlorine', label: 'tool.addChlorine', short: 'Cl' },
  { tool: 'add-bromine', label: 'tool.addBromine', short: 'Br' },
  { tool: 'add-iodine', label: 'tool.addIodine', short: 'I' },
];

const BOND_BUTTONS: ToolButtonConfig[] = [
  { tool: 'select', label: 'tool.select', short: 'V' },
  { tool: 'bond-1', label: 'tool.singleBond', short: '1' },
  { tool: 'bond-2', label: 'tool.doubleBond', short: '2' },
  { tool: 'bond-3', label: 'tool.tripleBond', short: '3' },
  { tool: 'bond-wedge', label: 'tool.bondWedge', short: 'W' },
  { tool: 'bond-hash', label: 'tool.bondHash', short: 'H' },
  { tool: 'delete', label: 'tool.delete', short: '⌫' },
];

const baseButtonClass =
  'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-sm font-medium transition';
const activeButtonClass =
  'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950';
const idleButtonClass =
  'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600 dark:hover:bg-zinc-800';

const groupLabelClass =
  'w-14 shrink-0 text-xs font-semibold text-zinc-500 dark:text-zinc-400';

export function Toolbar({
  activeTool,
  onToolChange,
  activeTemplate,
  onTemplateChange,
  onUndo,
  onRedo,
  onClear,
  canUndo,
  canRedo,
}: ToolbarProps) {
  const { t } = useI18n();

  const renderToolButton = (button: ToolButtonConfig) => {
    const active = button.tool === activeTool && !activeTemplate;
    return (
      <button
        key={button.tool}
        type="button"
        className={`${baseButtonClass} ${active ? activeButtonClass : idleButtonClass}`}
        onClick={() => {
          onTemplateChange(null);
          onToolChange(button.tool);
        }}
        title={t(button.label)}
      >
        <span>{t(button.label)}</span>
        <span
          className={`rounded px-1 py-0.5 text-[11px] ${active ? 'bg-white/20 text-white dark:bg-black/10 dark:text-zinc-950' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'}`}
        >
          {button.short}
        </span>
      </button>
    );
  };

  const renderTemplateButton = (template: MoleculeTemplate) => {
    const active = activeTemplate?.id === template.id;
    return (
      <button
        key={template.id}
        type="button"
        className={`${baseButtonClass} ${active ? activeButtonClass : idleButtonClass}`}
        onClick={() => onTemplateChange(active ? null : template)}
        title={t(template.labelKey as TranslationKey)}
      >
        {t(template.labelKey as TranslationKey)}
      </button>
    );
  };

  return (
    <header className="rounded-2xl border border-zinc-200 bg-white/90 px-4 py-3 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90">
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={groupLabelClass}>{t('tool.atoms')}</span>
          {ATOM_BUTTONS.map(renderToolButton)}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={groupLabelClass}>{t('tool.groups')}</span>
          {FUNCTIONAL_GROUP_TEMPLATES.map(renderTemplateButton)}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={groupLabelClass}>{t('tool.rings')}</span>
          {RING_TEMPLATES.map(renderTemplateButton)}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={groupLabelClass}>{t('tool.bonds')}</span>
          {BOND_BUTTONS.map(renderToolButton)}

          <div className="mx-1 h-7 w-px bg-zinc-200 dark:bg-zinc-700" />

          <button
            type="button"
            className={`${baseButtonClass} ${canUndo ? idleButtonClass : 'cursor-not-allowed border-zinc-100 bg-zinc-50 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-600'}`}
            onClick={onUndo}
            disabled={!canUndo}
          >
            {t('action.undo')}
          </button>

          <button
            type="button"
            className={`${baseButtonClass} ${canRedo ? idleButtonClass : 'cursor-not-allowed border-zinc-100 bg-zinc-50 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-600'}`}
            onClick={onRedo}
            disabled={!canRedo}
          >
            {t('action.redo')}
          </button>

          <button
            type="button"
            className={`${baseButtonClass} border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950`}
            onClick={onClear}
          >
            {t('action.clear')}
          </button>
        </div>
      </div>
    </header>
  );
}
