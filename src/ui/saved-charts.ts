/**
 * Сохранённые карты: хранятся только на этом устройстве (localStorage).
 * Карта хранится как введённые данные (для правки) и нормализованный момент
 * (чтобы открыть её ровно такой, какой она была построена).
 */
import { validateChartInput, type ChartInputRaw, type ChartMoment } from '../core/input/chart-input';

export interface SavedChart {
  id: string;
  /** Когда сохранена, мс Unix. */
  savedAt: number;
  raw: ChartInputRaw;
  moment: ChartMoment;
  /** Подпись, которую пользователь дал карте. */
  label?: string;
}

export const MAX_LABEL_LENGTH = 120;

export function cleanLabel(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
  return t || undefined;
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
    (c.label === undefined || typeof c.label === 'string') &&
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
export function saveChart(
  raw: ChartInputRaw,
  moment: ChartMoment,
  store: Store | null = defaultStore(),
  now = Date.now(),
  label?: string,
): SavedChart | null {
  const list = loadSavedCharts(store);
  const existing = findSaved(list, moment);
  if (existing) return existing;
  const entry: SavedChart = { id: newId(), savedAt: now, raw: { ...raw }, moment };
  const l = cleanLabel(label);
  if (l) entry.label = l;
  return write([entry, ...list], store) ? entry : null;
}

/** Меняет подпись карты (пустая строка убирает подпись). */
export function setLabel(id: string, label: string, store: Store | null = defaultStore()): boolean {
  const list = loadSavedCharts(store).map((c) => {
    if (c.id !== id) return c;
    const { label: _old, ...rest } = c;
    const l = cleanLabel(label);
    return l ? { ...rest, label: l } : rest;
  });
  return write(list, store);
}

// ---------- Выгрузка и импорт ----------

const FILE_FORMAT = 'horar-charts';
const FILE_VERSION = 1;

/** Файл выгрузки: только введённые данные, момент пересчитывается при импорте. */
export function exportCharts(list: SavedChart[], now = Date.now()): string {
  return JSON.stringify(
    {
      format: FILE_FORMAT,
      version: FILE_VERSION,
      exportedAt: new Date(now).toISOString(),
      charts: list.map((c) => ({ raw: c.raw, label: c.label, savedAt: new Date(c.savedAt).toISOString() })),
    },
    null,
    2,
  );
}

export function exportFileName(now = Date.now()): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `horar-karty-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export interface ImportResult {
  added: number;
  /** Уже были сохранены. */
  duplicates: number;
  /** Не прошли проверку ввода. */
  invalid: number;
}

const RAW_STRING_KEYS = ['date', 'time', 'latitude', 'longitude', 'placeName', 'placeTimeZone', 'manualOffset'] as const;

function readRaw(v: unknown): ChartInputRaw | null {
  const o = v as Record<string, unknown>;
  if (!o || typeof o !== 'object') return null;
  const raw: Record<string, unknown> = { timeZoneMode: o.timeZoneMode === 'offset' ? 'offset' : 'auto' };
  for (const k of RAW_STRING_KEYS) {
    if (typeof o[k] === 'string') raw[k] = o[k];
    else if (k === 'date' || k === 'time' || k === 'latitude' || k === 'longitude') return null;
  }
  if (o.ambiguousChoice === 'earlier' || o.ambiguousChoice === 'later') raw.ambiguousChoice = o.ambiguousChoice;
  return raw as unknown as ChartInputRaw;
}

/**
 * Добавляет карты из файла выгрузки к сохранённым. Каждая карта заново
 * проходит проверку ввода. Бросает Error, если файл не того формата.
 */
export function importCharts(text: string, store: Store | null = defaultStore(), now = Date.now()): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Файл не читается: это не выгрузка карт «Хорар».');
  }
  const d = data as { format?: unknown; charts?: unknown };
  if (d?.format !== FILE_FORMAT || !Array.isArray(d.charts)) throw new Error('Файл не читается: это не выгрузка карт «Хорар».');

  const list = loadSavedCharts(store);
  const result: ImportResult = { added: 0, duplicates: 0, invalid: 0 };
  const added: SavedChart[] = [];
  for (const item of d.charts as Record<string, unknown>[]) {
    const raw = readRaw(item?.raw);
    const v = raw ? validateChartInput(raw) : null;
    if (!raw || !v?.ok) {
      result.invalid++;
      continue;
    }
    if (findSaved(list, v.moment) || findSaved(added, v.moment)) {
      result.duplicates++;
      continue;
    }
    const t = typeof item.savedAt === 'string' ? Date.parse(item.savedAt) : NaN;
    const entry: SavedChart = { id: newId(), savedAt: Number.isFinite(t) ? t : now, raw, moment: v.moment };
    const l = cleanLabel(item.label);
    if (l) entry.label = l;
    added.push(entry);
  }
  if (added.length && !write([...added, ...list], store)) throw new Error('Не удалось сохранить: хранилище браузера недоступно или переполнено.');
  result.added = added.length;
  return result;
}

// ---------- Ссылка на карту ----------

const SHARE_PARAMS: [keyof ChartInputRaw | 'label', string][] = [
  ['date', 'd'],
  ['time', 't'],
  ['latitude', 'lat'],
  ['longitude', 'lon'],
  ['placeName', 'p'],
  ['placeTimeZone', 'tz'],
  ['manualOffset', 'off'],
  ['ambiguousChoice', 'amb'],
  ['label', 'l'],
];

/** Ссылка, по которой приложение откроет ту же карту. */
export function shareUrl(raw: ChartInputRaw, label: string | undefined, base: string): string {
  const url = new URL(base);
  url.search = '';
  url.hash = '';
  const values: Record<string, string | undefined> = { ...raw, label: cleanLabel(label) };
  if (raw.timeZoneMode !== 'offset') delete values.manualOffset;
  for (const [key, param] of SHARE_PARAMS) {
    const v = values[key];
    if (typeof v === 'string' && v) url.searchParams.set(param, v);
  }
  return url.toString();
}

/** Разбор ссылки на карту; null, если в адресе её нет. */
export function parseShareUrl(search: string): { raw: ChartInputRaw; label?: string } | null {
  const q = new URLSearchParams(search);
  if (!q.has('d') || !q.has('t') || !q.has('lat') || !q.has('lon')) return null;
  const o: Record<string, string> = {};
  for (const [key, param] of SHARE_PARAMS) {
    const v = q.get(param);
    if (v !== null) o[key] = v;
  }
  const { label, ...rest } = o;
  const raw = readRaw({ ...rest, timeZoneMode: rest.manualOffset ? 'offset' : 'auto' });
  return raw ? { raw, label: cleanLabel(label) } : null;
}

export function deleteChart(id: string, store: Store | null = defaultStore()): boolean {
  return write(loadSavedCharts(store).filter((c) => c.id !== id), store);
}
