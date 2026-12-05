import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_SETTINGS, type ChartSettings } from '../core/astro/chart';
import type { ChartMoment } from '../core/input/chart-input';
import { BuildForm } from './BuildForm';
import { ChartView } from './ChartView';
import { loadArchive, loadSettings, loadTheme, saveArchive, saveSettings, saveTheme, type Theme } from './storage';
import { momentFromRecord, parseShareHash, recordFromMoment, type SavedChart } from '../core/archive/archive';
import { ArchiveView } from './Archive';
import { ChartActions } from './ChartActions';

/** Карта из ссылки «Поделиться», если открыли по ней. */
function fromLink(): { moment: ChartMoment; name?: string } | null {
  if (typeof location === 'undefined') return null;
  const r = parseShareHash(location.hash);
  return r ? { moment: momentFromRecord(r), name: r.name !== (r.placeName || 'Карта') ? r.name : undefined } : null;
}

const clearHash = () => {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
};

export const DISCLAIMER = 'Описание геометрии карты по правилам традиционной астрологии. Не является прогнозом и рекомендацией.';

export function App() {
  const [link] = useState(fromLink);
  const [moment, setMomentState] = useState<ChartMoment | null>(link?.moment ?? null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [archive, setArchive] = useState<SavedChart[]>(loadArchive);
  const [view, setView] = useState<'main' | 'archive'>('main');
  const setMoment = (m: ChartMoment | null) => {
    setMomentState(m);
    setSavedId(null);
    clearHash();
  };
  const changeArchive = (list: SavedChart[]) => {
    setArchive(list);
    return saveArchive(list);
  };
  const saved = archive.find((c) => c.id === savedId) ?? null;
  const save = (name: string) => {
    if (!moment) return false;
    const r = recordFromMoment(moment, name || link?.name || '');
    if (!changeArchive([...archive, r])) {
      setArchive(archive);
      return false;
    }
    setSavedId(r.id);
    return true;
  };
  const open = (c: SavedChart) => {
    setMoment(momentFromRecord(c));
    setSavedId(c.id);
    setView('main');
    window.scrollTo(0, 0);
  };
  const [settings, setSettings] = useState<ChartSettings>(() => loadSettings(DEFAULT_SETTINGS));

  const [theme, setTheme] = useState<Theme>(loadTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggleTheme = () => {
    const t: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(t);
    saveTheme(t);
  };

  const changeSettings = (s: ChartSettings) => {
    setSettings(s);
    saveSettings(s);
  };

  return (
    <div class="app">
      <header class="app-header">
        <div class="app-title">
          <h1>Хорар</h1>
          <p class="subtitle">Карта неба на момент и место</p>
        </div>
        <div class="header-buttons">
        <button type="button" class="secondary small archive-btn" aria-pressed={view === 'archive'} onClick={() => setView(view === 'archive' ? 'main' : 'archive')}>
          Архив{archive.length ? ` (${archive.length})` : ''}
        </button>
        <button type="button" class="theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>
          {theme === 'dark' ? (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
          )}
        </button>
        </div>
      </header>
      <main>
        {view === 'archive' && <ArchiveView charts={archive} onChange={changeArchive} onOpen={open} onClose={() => setView('main')} />}
        {view === 'main' && moment && (
          <ChartView
            moment={moment}
            settings={settings}
            onSettings={changeSettings}
            onEdit={() => setMoment(null)}
            title={saved?.name ?? link?.name}
            actions={<ChartActions key={`${moment.utcMs}|${moment.latitude}|${moment.longitude}`} moment={moment} saved={saved} onSave={save} />}
          />
        )}
        <div hidden={view !== 'main' || moment !== null}>
          <BuildForm onBuild={setMoment} />
        </div>
      </main>
      <footer class="disclaimer">{DISCLAIMER}</footer>
    </div>
  );
}
