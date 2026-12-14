import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_SETTINGS, type ChartSettings } from '../core/astro/chart';
import { validateChartInput, type ChartInputRaw, type ChartMoment } from '../core/input/chart-input';
import { BuildForm } from './BuildForm';
import { ChartView, type ShareStatus } from './ChartView';
import { SavedCharts } from './SavedCharts';
import {
  cleanLabel, deleteChart, findSaved, loadSavedCharts, parseShareUrl, sameChart, saveChart, setLabel, shareUrl, type SavedChart,
} from './saved-charts';
import { loadSettings, loadTheme, saveSettings, saveTheme, type Theme } from './storage';

export const DISCLAIMER = 'Описание геометрии карты по правилам традиционной астрологии. Не является прогнозом и рекомендацией.';

/** Карта из ссылки «Поделиться», если приложение открыто по ней. */
function sharedFromUrl(): { raw: ChartInputRaw; moment: ChartMoment | null; label?: string } | null {
  if (typeof location === 'undefined') return null;
  const shared = parseShareUrl(location.search);
  if (!shared) return null;
  // Адрес очищается, чтобы перезагрузка не открывала карту снова.
  history.replaceState?.(null, '', location.pathname + location.hash);
  const v = validateChartInput(shared.raw);
  return { raw: shared.raw, moment: v.ok ? v.moment : null, label: shared.label };
}

export function App() {
  const [initial] = useState(sharedFromUrl);
  const [moment, setMoment] = useState<ChartMoment | null>(initial?.moment ?? null);
  const [raw, setRaw] = useState<ChartInputRaw | null>(initial?.raw ?? null);
  const [label, setLabelText] = useState(initial?.label ?? '');
  // Ключ формы: меняется, когда в неё надо подставить данные сохранённой карты.
  const [formKey, setFormKey] = useState(0);
  const [saved, setSaved] = useState<SavedChart[]>(() => loadSavedCharts());
  const [saveError, setSaveError] = useState(false);
  const [shareStatus, setShareStatus] = useState<ShareStatus>(null);

  const build = (m: ChartMoment, r: ChartInputRaw) => {
    const same = moment !== null && sameChart(m, moment);
    setMoment(m);
    setRaw(r);
    setSaveError(false);
    setShareStatus(null);
    // Подпись остаётся, если карта та же или уже сохранена с подписью.
    const s = findSaved(saved, m);
    if (s) setLabelText(s.label ?? '');
    else if (!same) setLabelText('');
  };
  const open = (c: SavedChart) => {
    setRaw(c.raw);
    setFormKey((k) => k + 1);
    setMoment(c.moment);
    setLabelText(c.label ?? '');
    setSaveError(false);
    setShareStatus(null);
    window.scrollTo?.(0, 0);
  };
  const current = moment ? findSaved(saved, moment) : undefined;
  const toggleSaved = () => {
    if (!moment || !raw) return;
    if (current) {
      deleteChart(current.id);
      setSaveError(false);
    } else {
      setSaveError(saveChart(raw, moment, undefined, Date.now(), label) === null);
    }
    setSaved(loadSavedCharts());
  };
  const changeLabel = (text: string) => {
    setLabelText(text);
    if (current) {
      setSaveError(!setLabel(current.id, text));
      setSaved(loadSavedCharts());
    }
  };
  const remove = (c: SavedChart) => {
    deleteChart(c.id);
    setSaved(loadSavedCharts());
  };
  const share = async () => {
    if (!raw) return;
    const url = shareUrl(raw, label, location.origin + location.pathname);
    const title = cleanLabel(label) ?? 'Карта неба — Хорар';
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        setShareStatus(null);
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus({ kind: 'copied', url });
    } catch {
      setShareStatus({ kind: 'manual', url });
    }
  };
  const onImported = () => setSaved(loadSavedCharts());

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
        <button type="button" class="theme-toggle" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>
          {theme === 'dark' ? (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /></svg>
          )}
        </button>
      </header>
      <main>
        {moment && (
          <ChartView
            moment={moment}
            settings={settings}
            onSettings={changeSettings}
            onEdit={() => setMoment(null)}
            saved={current !== undefined}
            saveError={saveError}
            onToggleSaved={toggleSaved}
            label={label}
            onLabel={changeLabel}
            onShare={share}
            shareStatus={shareStatus}
          />
        )}
        <div hidden={moment !== null}>
          <BuildForm key={formKey} onBuild={build} initial={raw ?? undefined} />
          <SavedCharts charts={saved} onOpen={open} onDelete={remove} onImported={onImported} />
        </div>
      </main>
      <footer class="disclaimer">{DISCLAIMER}</footer>
    </div>
  );
}
