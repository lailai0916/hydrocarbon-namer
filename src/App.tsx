import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExampleGallery } from './components/ExampleGallery';
import { InfoPanel } from './components/InfoPanel';
import { MoleculeCanvas } from './components/MoleculeCanvas';
import { Toolbar } from './components/Toolbar';
import {
  addAtom,
  createEmptyMolecule,
  moveAtom,
  removeAtom,
  removeBond,
  setBondStereo,
  stampTemplate,
  upsertBond,
} from './model/moleculeModel';
import type { ExampleMolecule } from './model/examples';
import type { MoleculeTemplate } from './model/templates';
import { templateAttachmentAim } from './model/templatePlacement';
import type { AtomId, BondOrder, Element, Molecule, ToolMode } from './types/molecule';
import { useHistory } from './hooks/useHistory';
import { useMoleculeAnalysis } from './hooks/useMoleculeAnalysis';
import { createTranslator, I18nContext, useI18n, type Language } from './i18n';
import { usePreferences, type Theme } from './hooks/usePreferences';

const getBondOrderFromTool = (tool: ToolMode): BondOrder | null => {
  if (tool === 'bond-1') {
    return 1;
  }

  if (tool === 'bond-2') {
    return 2;
  }

  if (tool === 'bond-3') {
    return 3;
  }

  return null;
};

/** Element added by an add-* tool. */
const elementOfTool = (tool: ToolMode): Element | null => {
  switch (tool) {
    case 'add-carbon':
      return 'C';
    case 'add-oxygen':
      return 'O';
    case 'add-nitrogen':
      return 'N';
    case 'add-sulfur':
      return 'S';
    case 'add-fluorine':
      return 'F';
    case 'add-chlorine':
      return 'Cl';
    case 'add-bromine':
      return 'Br';
    case 'add-iodine':
      return 'I';
    default:
      return null;
  }
};

/** Stereo set by a wedge/hash tool. */
const stereoOfTool = (tool: ToolMode): 'wedge' | 'hash' | null => {
  if (tool === 'bond-wedge') return 'wedge';
  if (tool === 'bond-hash') return 'hash';
  return null;
};

type PreferenceControlsProps = {
  language: Language;
  onLanguageChange: (language: Language) => void;
  theme: Theme;
  onThemeToggle: () => void;
};

function PreferenceControls({
  language,
  onLanguageChange,
  theme,
  onThemeToggle,
}: PreferenceControlsProps) {
  const { t } = useI18n();
  const buttonClass =
    'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-transparent px-2 text-xs font-semibold text-zinc-700 transition hover:border-zinc-200 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:focus-visible:outline-zinc-100';

  return (
    <div className="flex items-center gap-1 sm:justify-end">
      <button
        type="button"
        className={buttonClass}
        onClick={() => onLanguageChange(language === 'zh' ? 'en' : 'zh')}
        aria-label={t('preference.switchLanguage')}
        title={t('preference.switchLanguage')}
      >
        {language === 'zh' ? '中' : 'EN'}
      </button>
      <button
        type="button"
        className={buttonClass}
        onClick={onThemeToggle}
        aria-label={t('preference.toggleTheme')}
        title={t('preference.toggleTheme')}
      >
        {theme === 'dark' ? (
          <svg
            className="h-[18px] w-[18px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41" />
          </svg>
        ) : (
          <svg
            className="h-[18px] w-[18px] fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.8]"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
          </svg>
        )}
      </button>
    </div>
  );
}

type AppContentProps = PreferenceControlsProps;

function AppContent({
  language,
  onLanguageChange,
  theme,
  onThemeToggle,
}: AppContentProps) {
  const { t } = useI18n();
  const history = useHistory(createEmptyMolecule());
  const molecule = history.present;
  const layoutJob = useRef<(() => void) | null>(null);
  const [layoutPending, setLayoutPending] = useState(false);
  const [layoutNotice, setLayoutNotice] = useState('');
  useEffect(() => () => layoutJob.current?.(), []);

  const [activeTool, setActiveTool] = useState<ToolMode>('select');
  const [activeTemplate, setActiveTemplate] = useState<MoleculeTemplate | null>(
    null
  );
  const [activeExampleId, setActiveExampleId] = useState<string | null>(null);
  const [selectedAtomId, setSelectedAtomId] = useState<AtomId | null>(null);
  const [selectedBondId, setSelectedBondId] = useState<string | null>(null);
  const [pendingBondStartId, setPendingBondStartId] = useState<AtomId | null>(
    null
  );

  const validSelectedAtomId =
    selectedAtomId && molecule.atoms.some((atom) => atom.id === selectedAtomId)
      ? selectedAtomId
      : null;
  const validSelectedBondId =
    selectedBondId && molecule.bonds.some((bond) => bond.id === selectedBondId)
      ? selectedBondId
      : null;
  const validPendingBondStartId =
    pendingBondStartId &&
    molecule.atoms.some((atom) => atom.id === pendingBondStartId)
      ? pendingBondStartId
      : null;

  const { analysis, pending: analysisPending } = useMoleculeAnalysis(
    molecule,
    language
  );

  const clearSelection = useCallback(() => {
    setSelectedAtomId(null);
    setSelectedBondId(null);
    setPendingBondStartId(null);
  }, []);

  const handleToolChange = (tool: ToolMode) => {
    setActiveTool(tool);
    setActiveTemplate(null);

    if (!tool.startsWith('bond')) {
      setPendingBondStartId(null);
    }

    if (tool !== 'select') {
      setSelectedAtomId(null);
      setSelectedBondId(null);
    }
  };

  const handleTemplateChange = (template: MoleculeTemplate | null) => {
    setActiveTemplate(template);
    if (template) {
      setActiveTool('select');
      clearSelection();
    }
  };

  const handleCanvasClick = (point: { x: number; y: number }) => {
    // Template stamping on empty canvas.
    if (activeTemplate) {
      history.commit((current) =>
        stampTemplate(current, activeTemplate, point.x, point.y)
      );
      setActiveExampleId(null);
      return;
    }

    const element = elementOfTool(activeTool);
    if (element) {
      history.commit((current) => addAtom(current, element, point.x, point.y));
      clearSelection();
      setActiveExampleId(null);
      return;
    }

    if (activeTool === 'select') {
      clearSelection();
    }

    if (activeTool.startsWith('bond')) {
      setPendingBondStartId(null);
      setSelectedBondId(null);
    }
  };

  const handleAtomClick = (atomId: AtomId) => {
    // Template stamping attached to an atom.
    if (activeTemplate) {
      const atom = molecule.atoms.find((a) => a.id === atomId);
      if (atom) {
        const { x, y } = templateAttachmentAim(atom);
        history.commit((current) =>
          stampTemplate(current, activeTemplate, x, y, atomId)
        );
        setActiveExampleId(null);
      }
      return;
    }

    if (activeTool === 'select') {
      setSelectedAtomId((previous) => (previous === atomId ? null : atomId));
      setSelectedBondId(null);
      setPendingBondStartId(null);
      return;
    }

    if (activeTool === 'delete') {
      history.commit((current) => removeAtom(current, atomId));
      if (selectedAtomId === atomId) {
        setSelectedAtomId(null);
      }
      setSelectedBondId(null);
      if (pendingBondStartId === atomId) {
        setPendingBondStartId(null);
      }
      setActiveExampleId(null);
      return;
    }

    const stereo = stereoOfTool(activeTool);
    const bondOrder = getBondOrderFromTool(activeTool);
    if (!stereo && !bondOrder) {
      return;
    }

    if (!validPendingBondStartId) {
      setPendingBondStartId(atomId);
      setSelectedAtomId(null);
      setSelectedBondId(null);
      return;
    }

    if (validPendingBondStartId === atomId) {
      setPendingBondStartId(null);
      return;
    }

    if (stereo) {
      history.commit((current) =>
        upsertBond(current, validPendingBondStartId, atomId, 1, stereo)
      );
    } else if (bondOrder) {
      history.commit((current) =>
        upsertBond(current, validPendingBondStartId, atomId, bondOrder)
      );
    }
    setSelectedAtomId(null);
    setSelectedBondId(null);
    setPendingBondStartId(atomId);
    setActiveExampleId(null);
  };

  const handleBondClick = (bondId: string) => {
    if (activeTool === 'select') {
      setSelectedBondId(bondId);
      setSelectedAtomId(null);
      setPendingBondStartId(null);
      return;
    }

    if (activeTool === 'delete') {
      history.commit((current) => removeBond(current, bondId));
      if (validSelectedBondId === bondId) {
        setSelectedBondId(null);
      }
      setActiveExampleId(null);
      return;
    }

    // Wedge/hash on an existing bond toggles it (click again to clear).
    const stereo = stereoOfTool(activeTool);
    if (stereo) {
      const bond = molecule.bonds.find((item) => item.id === bondId);
      if (!bond || bond.order !== 1) return;
      history.commit((current) =>
        setBondStereo(current, bondId, bond.stereo === stereo ? 'none' : stereo)
      );
      setSelectedBondId(bondId);
      setSelectedAtomId(null);
      setPendingBondStartId(null);
      setActiveExampleId(null);
      return;
    }

    const bondOrder = getBondOrderFromTool(activeTool);
    if (!bondOrder) {
      return;
    }

    const bond = molecule.bonds.find((item) => item.id === bondId);
    if (!bond) {
      return;
    }

    history.commit((current) => upsertBond(current, bond.a, bond.b, bondOrder));
    setSelectedBondId(bondId);
    setSelectedAtomId(null);
    setPendingBondStartId(null);
    setActiveExampleId(null);
  };

  const handleAtomDragStart = (atomId: AtomId) => {
    if (activeTool !== 'select' || activeTemplate) {
      return;
    }

    history.checkpoint();
    setSelectedAtomId(atomId);
    setSelectedBondId(null);
    setPendingBondStartId(null);
  };

  const handleAtomDrag = (atomId: AtomId, point: { x: number; y: number }) => {
    if (activeTool !== 'select' || activeTemplate) {
      return;
    }

    history.replace((current) => moveAtom(current, atomId, point.x, point.y));
  };

  const handleAtomDragEnd = (
    atomId: AtomId,
    point: { x: number; y: number }
  ) => {
    if (activeTool !== 'select' || activeTemplate) {
      return;
    }

    history.replace((current) => moveAtom(current, atomId, point.x, point.y));
  };

  const handleClear = () => {
    history.commit(createEmptyMolecule());
    clearSelection();
    setActiveTemplate(null);
    setActiveExampleId(null);
  };

  const handleTidy = () => {
    if (layoutJob.current || molecule.atoms.length < 2) return;
    const snapshot = molecule;
    setLayoutNotice('');
    let worker: Worker;
    try {
      worker = new Worker(new URL('./model/tidy.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      setLayoutNotice(t('layout.unavailable'));
      return;
    }
    setLayoutPending(true);
    const stop = () => {
      window.clearTimeout(timeout);
      worker.terminate();
      layoutJob.current = null;
    };
    const finish = (result?: Molecule) => {
      stop();
      setLayoutPending(false);
      if (!result) {
        setLayoutNotice(t('layout.unavailable'));
        return;
      }
      // Don't overwrite any edits made after the worker received its snapshot.
      history.commit((current) => current === snapshot
        ? { ...snapshot, atoms: result.atoms }
        : current);
    };
    const timeout = window.setTimeout(() => finish(), 8_000);
    layoutJob.current = stop;
    worker.onmessage = ({ data }: MessageEvent<{ molecule?: Molecule }>) => finish(data.molecule);
    worker.onerror = (event) => {
      event.preventDefault();
      finish();
    };
    worker.onmessageerror = () => finish();
    try {
      worker.postMessage(snapshot);
    } catch {
      finish();
    }
  };

  const handleLoadExample = (example: ExampleMolecule) => {
    history.commit(() => example.build());
    setActiveExampleId(example.id);
    setActiveTemplate(null);
    clearSelection();
  };

  // Keyboard shortcuts: V select, C/O/N/S/F atoms, 1/2/3 bonds, W wedge,
  // H hash, Esc cancel template / clear selection, Del delete selection.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        target.closest('input, textarea, select, dialog, [contenteditable]')
      )
        return;

      if (event.key === 'Escape') {
        setActiveTemplate(null);
        clearSelection();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (validSelectedAtomId) {
          history.commit((current) => removeAtom(current, validSelectedAtomId));
          clearSelection();
          setActiveExampleId(null);
        } else if (validSelectedBondId) {
          history.commit((current) => removeBond(current, validSelectedBondId));
          clearSelection();
          setActiveExampleId(null);
        }
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      const toolByKey: Record<string, ToolMode> = {
        v: 'select',
        c: 'add-carbon',
        o: 'add-oxygen',
        n: 'add-nitrogen',
        s: 'add-sulfur',
        f: 'add-fluorine',
        '1': 'bond-1',
        '2': 'bond-2',
        '3': 'bond-3',
        w: 'bond-wedge',
        h: 'bond-hash',
      };
      const tool = toolByKey[key];
      if (tool) {
        handleToolChange(tool);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // handleToolChange is stable enough to omit; history is a ref-like hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validSelectedAtomId, validSelectedBondId, clearSelection]);

  return (
    <div className="editor-screen bg-zinc-50 p-2 text-zinc-900 transition-colors dark:bg-zinc-950 dark:text-zinc-100 sm:p-4">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-[1550px] flex-col gap-2.5">
        <header className="flex min-w-0 shrink-0 items-center justify-between gap-2 px-0.5 sm:px-1.5">
          <h1 className="min-w-0 truncate text-sm font-semibold tracking-tight sm:text-lg" title={t('app.title')}>
            {t('app.title')}
          </h1>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <ExampleGallery onLoad={handleLoadExample} activeExampleId={activeExampleId} />
            <PreferenceControls
              language={language}
              onLanguageChange={onLanguageChange}
              theme={theme}
              onThemeToggle={onThemeToggle}
            />
          </div>
        </header>

        <Toolbar
          activeTool={activeTool}
          onToolChange={handleToolChange}
          activeTemplate={activeTemplate}
          onTemplateChange={handleTemplateChange}
          onUndo={history.undo}
          onRedo={history.redo}
          onClear={handleClear}
          onTidy={handleTidy}
          canTidy={!layoutPending && molecule.atoms.length >= 2}
          canClear={molecule.atoms.length > 0}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
        />

        {layoutNotice ? (
          <p role="status" className="m-0 px-2 text-xs text-amber-700 dark:text-amber-300">{layoutNotice}</p>
        ) : null}

        <main className="editor-workspace grid min-h-0 min-w-0 flex-1 gap-2.5">
          <div className="min-h-0 min-w-0 overflow-hidden rounded-2xl">
            <MoleculeCanvas
              molecule={molecule}
              aromaticRings={analysis.aromaticRings}
              activeTool={activeTool}
              activeTemplate={activeTemplate}
              selectedAtomId={validSelectedAtomId}
              selectedBondId={validSelectedBondId}
              pendingBondStartId={validPendingBondStartId}
              onCanvasClick={handleCanvasClick}
              onAtomClick={handleAtomClick}
              onBondClick={handleBondClick}
              onAtomDragStart={handleAtomDragStart}
              onAtomDrag={handleAtomDrag}
              onAtomDragEnd={handleAtomDragEnd}
            />
          </div>

          <div className="min-h-0 min-w-0 overflow-hidden rounded-2xl">
            <InfoPanel
              analysis={analysis}
              pending={analysisPending}
              atomCount={molecule.atoms.length}
              bondCount={molecule.bonds.length}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

function App() {
  const { language, setLanguage, theme, toggleTheme } = usePreferences();
  const translator = useMemo(() => createTranslator(language), [language]);
  const i18n = useMemo(
    () => ({ language, t: translator }),
    [language, translator]
  );

  useEffect(() => {
    document.title = translator('app.title');
    const description = document.querySelector<HTMLMetaElement>(
      'meta[name="description"]'
    );
    if (description) description.content = translator('app.description');
  }, [translator]);

  return (
    <I18nContext.Provider value={i18n}>
      <AppContent
        language={language}
        onLanguageChange={setLanguage}
        theme={theme}
        onThemeToggle={toggleTheme}
      />
    </I18nContext.Provider>
  );
}

export default App;
