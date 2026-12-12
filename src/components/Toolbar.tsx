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
  onTidy: () => void;
  canTidy: boolean;
  canClear: boolean;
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

const buttonClass =
  'relative inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-500 disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800';
const selectClass =
  'h-8 min-w-0 max-w-full rounded-md border border-zinc-200 bg-white px-1.5 text-xs font-medium text-zinc-700 focus-visible:outline-2 focus-visible:outline-blue-500 sm:px-2 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200';
const activeClass =
  '!bg-slate-900 !text-white dark:!bg-zinc-100 dark:!text-zinc-950';
const dividerClass =
  'hidden h-5 w-px shrink-0 bg-zinc-200 sm:block dark:bg-zinc-700';

const icons: Partial<Record<ToolMode, string>> = {
  select: '↖',
  'bond-1': '−',
  'bond-2': '=',
  'bond-3': '≡',
};
const primaryButtons = BOND_BUTTONS.filter((button) => button.tool in icons);
const secondaryButtons = BOND_BUTTONS.filter(
  (button) => !(button.tool in icons)
);

export function Toolbar({
  activeTool,
  onToolChange,
  activeTemplate,
  onTemplateChange,
  onUndo,
  onRedo,
  onClear,
  onTidy,
  canTidy,
  canClear,
  canUndo,
  canRedo,
}: ToolbarProps) {
  const { t } = useI18n();
  const secondary = !activeTemplate
    ? secondaryButtons.find((button) => button.tool === activeTool)
    : undefined;

  const renderTemplateSelect = (
    label: TranslationKey,
    templates: readonly MoleculeTemplate[]
  ) => (
    <select
      className={selectClass}
      aria-label={t(label)}
      value={
        templates.find((template) => template.id === activeTemplate?.id)?.id ??
        ''
      }
      onChange={(event) =>
        onTemplateChange(
          templates.find((template) => template.id === event.target.value) ??
            null
        )
      }
    >
      <option value="">{t(label)}</option>
      {templates.map((template) => (
        <option key={template.id} value={template.id}>
          {t(template.labelKey as TranslationKey)}
        </option>
      ))}
    </select>
  );

  return (
    <div
      className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-sm sm:gap-2 sm:px-2.5 dark:border-zinc-800 dark:bg-zinc-900"
      data-editor-toolbar
    >
      <div className="flex items-center gap-0.5">
        {primaryButtons.map((button) => {
          const active = button.tool === activeTool && !activeTemplate;
          return (
            <button
              key={button.tool}
              type="button"
              className={`${buttonClass} min-w-7 px-1.5 text-base sm:min-w-8 ${active ? activeClass : ''}`}
              onClick={() => onToolChange(button.tool)}
              aria-label={t(button.label)}
              aria-pressed={active}
              title={`${t(button.label)} (${button.short})`}
            >
              <span aria-hidden="true">{icons[button.tool]}</span>
            </button>
          );
        })}
      </div>

      <span className={dividerClass} aria-hidden="true" />

      <div className="editor-tool-choices order-last grid w-full grid-cols-4 items-center gap-1 sm:order-none sm:flex sm:w-auto sm:min-w-0 sm:flex-wrap">
        <select
          className={selectClass}
          aria-label={t('tool.atoms')}
          value={
            !activeTemplate &&
            ATOM_BUTTONS.some((button) => button.tool === activeTool)
              ? activeTool
              : ''
          }
          onChange={(event) => {
            const button = ATOM_BUTTONS.find(
              (item) => item.tool === event.target.value
            );
            if (button) onToolChange(button.tool);
            else onToolChange('select');
          }}
        >
          <option value="">{t('tool.atoms')}</option>
          {ATOM_BUTTONS.map((button) => (
            <option key={button.tool} value={button.tool}>
              {button.short}
            </option>
          ))}
        </select>
        {renderTemplateSelect('tool.groups', FUNCTIONAL_GROUP_TEMPLATES)}
        {renderTemplateSelect('tool.rings', RING_TEMPLATES)}
        <select
          className={selectClass}
          aria-label={t('tool.more')}
          value={secondary?.tool ?? ''}
          onChange={(event) => {
            const button = secondaryButtons.find(
              (item) => item.tool === event.target.value
            );
            onToolChange(button?.tool ?? 'select');
          }}
        >
          <option value="">{t('tool.more')}</option>
          {secondaryButtons.map((button) => (
            <option key={button.tool} value={button.tool}>
              {t(button.label)}
            </option>
          ))}
        </select>
      </div>

      <div className="ml-auto flex items-center gap-0.5">
        <button
          type="button"
          className={buttonClass}
          onClick={onTidy}
          disabled={!canTidy}
        >
          <span aria-hidden="true" className="hidden sm:inline">
            ◇
          </span>
          {t('action.tidy')}
        </button>
        {(
          [
            ['action.undo', '↶', onUndo, !canUndo],
            ['action.redo', '↷', onRedo, !canRedo],
            ['action.clear', '×', onClear, !canClear],
          ] as const
        ).map(([key, icon, action, disabled]) => (
          <button
            key={key}
            type="button"
            className={`${buttonClass} min-w-7 px-1.5 text-base sm:min-w-8`}
            onClick={action}
            disabled={disabled}
            aria-label={t(key)}
            title={t(key)}
          >
            <span aria-hidden="true">{icon}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
