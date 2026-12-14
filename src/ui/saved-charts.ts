/**
 * Сохранённые карты: хранятся только на этом устройстве (localStorage).
 * Карта хранится как введённые данные (для правки) и нормализованный момент
 * (чтобы открыть её ровно такой, какой она была построена).
 */
import type { ChartInputRaw, ChartMoment } from '../core/input/chart-input';

export interface SavedChart {
  id: string;
  /** Когда сохранена, мс Unix. */
  savedAt: number;
  raw: ChartInputRaw;
  moment: ChartMoment;
}

export const SAVED_CHARTS_KEY = 'horar.charts.v1';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isSaved(v: unknown): v is SavedChart {
  const c = v as SavedChart;
  return (
    typeof c?.id === 'string' &&
    typeof c.savedAt === 'number' &&
    typeof c.raw?.date === 'string' &&
    typeof c.raw?.time === 'string' &&
    typeof c.moment?.utcMs === 'number' &&
    typeof c.moment.latitude === 'number' &&
    typeof c.moment.longitude === 'number' &&
    typeof c.moment.offsetSeconds === 'number' &&
    typeof c.moment.local?.year === 'number' &&
    Array.isArray(c.moment.warnings)
  );
}

/** Сохранённые карты, новые сверху. Повреждённые записи пропускаются. */
export function loadSavedCharts(store: Store | null = defaultStore()): SavedChart[] {
  try {
    const raw = store?.getItem(SAVED_CHARTS_KEY);
    if (!raw) return [];
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter(isSaved).sort((a, b) => b.savedAt - a.savedAt) : [];
  } catch {
    return [];
  }
}

/** Записывает список; false, если хранилище недоступно или переполнено. */
function write(list: SavedChart[], store: Store | null): boolean {
  try {
    if (!store) return false;
    store.setItem(SAVED_CHARTS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Та же карта: тот же момент UTC и то же место. */
export function sameChart(a: ChartMoment, b: ChartMoment): boolean {
  return a.utcMs === b.utcMs && Math.abs(a.latitude - b.latitude) < 1e-7 && Math.abs(a.longitude - b.longitude) < 1e-7;
}

export function findSaved(list: SavedChart[], m: ChartMoment): SavedChart | undefined {
  return list.find((c) => sameChart(c.moment, m));
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Сохраняет карту. Если такая уже есть, возвращает её без дубля.
 * null — сохранить не удалось.
 */
export function saveChart(raw: ChartInputRaw, moment: ChartMoment, store: Store | null = defaultStore(), now = Date.now()): SavedChart | null {
  const list = loadSavedCharts(store);
  const existing = findSaved(list, moment);
  if (existing) return existing;
  const entry: SavedChart = { id: newId(), savedAt: now, raw: { ...raw }, moment };
  return write([entry, ...list], store) ? entry : null;
}

export function deleteChart(id: string, store: Store | null = defaultStore()): boolean {
  return write(loadSavedCharts(store).filter((c) => c.id !== id), store);
}
