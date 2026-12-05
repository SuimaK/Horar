/**
 * Архив карт: хранится ввод (момент и место), карта пересчитывается при открытии.
 * Формат файла выгрузки и ссылки «Поделиться».
 */
import { MAX_VALIDATED_LATITUDE } from '../geo/coords';
import type { ChartMoment } from '../input/chart-input';
import { MAX_YEAR, MIN_YEAR } from '../time/parse';
import { isValidTimeZone, naiveMsToWall, wallTimeAt } from '../time/zoned';

export interface SavedChart {
  id: string;
  name: string;
  /** Время сохранения, мс от эпохи. */
  savedAt: number;
  utcMs: number;
  /** Пояс IANA или null при ручном смещении. */
  timeZone: string | null;
  /** Смещение от UTC в секундах (для ручного смещения — заданное). */
  offsetSeconds: number;
  latitude: number;
  longitude: number;
  placeName?: string;
}

export const ARCHIVE_FORMAT = 'horar-archive';
export const ARCHIVE_VERSION = 1;

export interface ArchiveFile {
  format: typeof ARCHIVE_FORMAT;
  version: number;
  exportedAt: string;
  charts: SavedChart[];
}

export function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function recordFromMoment(m: ChartMoment, name: string, now = Date.now()): SavedChart {
  return {
    id: newId(),
    name: name.trim() || m.placeName || 'Карта',
    savedAt: now,
    utcMs: m.utcMs,
    timeZone: m.timeZone,
    offsetSeconds: m.offsetSeconds,
    latitude: m.latitude,
    longitude: m.longitude,
    ...(m.placeName ? { placeName: m.placeName } : {}),
  };
}

/** Момент карты из сохранённых данных: местное время пересчитывается по поясу. */
export function momentFromRecord(r: Pick<SavedChart, 'utcMs' | 'timeZone' | 'offsetSeconds' | 'latitude' | 'longitude' | 'placeName'>): ChartMoment {
  const local = r.timeZone ? wallTimeAt(r.utcMs, r.timeZone) : naiveMsToWall(r.utcMs + r.offsetSeconds * 1000);
  return {
    local,
    utcMs: r.utcMs,
    offsetSeconds: r.timeZone ? Math.round((Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second) - r.utcMs) / 1000) : r.offsetSeconds,
    timeZone: r.timeZone,
    latitude: r.latitude,
    longitude: r.longitude,
    ...(r.placeName ? { placeName: r.placeName } : {}),
    warnings: local.year < 1970 ? ['HISTORICAL_TIME_ZONE_PRE_1970'] : [],
  };
}

const MIN_MS = Date.UTC(MIN_YEAR - 1, 11, 30);
const MAX_MS = Date.UTC(MAX_YEAR + 1, 0, 2);

/** Проверяет и очищает запись из файла или хранилища; null — запись негодная. */
export function sanitizeRecord(v: unknown): SavedChart | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const utcMs = num(o.utcMs);
  const lat = num(o.latitude);
  const lon = num(o.longitude);
  const off = num(o.offsetSeconds) ?? 0;
  if (utcMs === null || utcMs < MIN_MS || utcMs > MAX_MS) return null;
  if (lat === null || Math.abs(lat) > MAX_VALIDATED_LATITUDE || lon === null || Math.abs(lon) > 180) return null;
  if (Math.abs(off) > 18 * 3600) return null;
  const tz = typeof o.timeZone === 'string' && o.timeZone ? o.timeZone : null;
  if (tz !== null && !isValidTimeZone(tz)) return null;
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
  const place = str(o.placeName, 200);
  return {
    id: str(o.id, 64) || newId(),
    name: str(o.name, 120) || place || 'Карта',
    savedAt: num(o.savedAt) ?? Date.now(),
    utcMs,
    timeZone: tz,
    offsetSeconds: off,
    latitude: lat,
    longitude: lon,
    ...(place ? { placeName: place } : {}),
  };
}

export function exportArchive(charts: SavedChart[], now = new Date()): string {
  const file: ArchiveFile = { format: ARCHIVE_FORMAT, version: ARCHIVE_VERSION, exportedAt: now.toISOString(), charts };
  return JSON.stringify(file, null, 2);
}

export type ImportResult = { ok: true; charts: SavedChart[]; added: number; skipped: number; invalid: number } | { ok: false; message: string };

/** Добавляет карты из файла к архиву. Карты с тем же id или тем же моментом и местом не дублируются. */
export function importArchive(text: string, current: SavedChart[]): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: 'Файл не читается: это не JSON.' };
  }
  const list = Array.isArray(data) ? data : (data as ArchiveFile | null)?.format === ARCHIVE_FORMAT ? (data as ArchiveFile).charts : null;
  if (!Array.isArray(list)) return { ok: false, message: 'Это не файл архива «Хорар».' };
  const key = (c: SavedChart) => `${c.utcMs}|${c.latitude.toFixed(4)}|${c.longitude.toFixed(4)}`;
  const ids = new Set(current.map((c) => c.id));
  const keys = new Set(current.map(key));
  const out = [...current];
  let added = 0;
  let skipped = 0;
  let invalid = 0;
  for (const v of list) {
    const r = sanitizeRecord(v);
    if (!r) {
      invalid++;
      continue;
    }
    if (ids.has(r.id) || keys.has(key(r))) {
      skipped++;
      continue;
    }
    ids.add(r.id);
    keys.add(key(r));
    out.push(r);
    added++;
  }
  return { ok: true, charts: out, added, skipped, invalid };
}

/* Ссылка «Поделиться»: всё в части после #, на сервер ничего не уходит. */

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function shareHash(r: Pick<SavedChart, 'utcMs' | 'timeZone' | 'offsetSeconds' | 'latitude' | 'longitude' | 'placeName'> & { name?: string }): string {
  const o: Record<string, unknown> = { t: r.utcMs, a: +r.latitude.toFixed(5), b: +r.longitude.toFixed(5) };
  if (r.timeZone) o.z = r.timeZone;
  else o.o = r.offsetSeconds;
  if (r.placeName) o.p = r.placeName;
  if (r.name && r.name !== r.placeName) o.n = r.name;
  return `#c=${b64url(JSON.stringify(o))}`;
}

/** Разбирает ссылку; null — в ссылке нет карты или она повреждена. */
export function parseShareHash(hash: string): (SavedChart & { fromLink: true }) | null {
  const m = /^#c=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  try {
    const o = JSON.parse(unb64url(m[1]));
    const r = sanitizeRecord({
      id: '',
      name: o.n,
      utcMs: o.t,
      timeZone: o.z ?? null,
      offsetSeconds: o.o ?? 0,
      latitude: o.a,
      longitude: o.b,
      placeName: o.p,
    });
    return r ? { ...r, fromLink: true } : null;
  } catch {
    return null;
  }
}
