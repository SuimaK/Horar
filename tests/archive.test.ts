import { describe, expect, it } from 'vitest';
import { exportArchive, importArchive, momentFromRecord, parseShareHash, recordFromMoment, shareHash, type SavedChart } from '../src/core/archive/archive';
import { validateChartInput } from '../src/core/input/chart-input';

const moment = () => {
  const r = validateChartInput({ date: '19.11.2026', time: '23:35', latitude: '55.7558', longitude: '37.6173', placeName: 'Москва, Россия', placeTimeZone: 'Europe/Moscow', timeZoneMode: 'auto' });
  if (!r.ok) throw new Error('bad input');
  return r.moment;
};

describe('архив', () => {
  it('запись восстанавливает тот же момент и местное время', () => {
    const m = moment();
    const back = momentFromRecord(recordFromMoment(m, ''));
    expect(back.utcMs).toBe(m.utcMs);
    expect(back.local).toEqual(m.local);
    expect(back.offsetSeconds).toBe(10800);
    expect(back.placeName).toBe('Москва, Россия');
  });

  it('выгрузка и загрузка: без дублей, негодные записи пропускаются', () => {
    const a = recordFromMoment(moment(), 'Вопрос');
    const text = exportArchive([a]);
    const r1 = importArchive(text, []);
    expect(r1).toMatchObject({ ok: true, added: 1 });
    const r2 = importArchive(text, r1.ok ? r1.charts : []);
    expect(r2).toMatchObject({ ok: true, added: 0, skipped: 1 });
    const bad = JSON.stringify({ format: 'horar-archive', version: 1, charts: [{ utcMs: 'x' }, { ...a, id: 'z', latitude: 80 }] });
    expect(importArchive(bad, [])).toMatchObject({ ok: true, added: 0, invalid: 2 });
    expect(importArchive('{', []).ok).toBe(false);
    expect(importArchive('{"a":1}', []).ok).toBe(false);
  });

  it('неизвестный пояс отклоняется', () => {
    const a: SavedChart = { ...recordFromMoment(moment(), ''), timeZone: 'Mars/Olympus' };
    expect(importArchive(JSON.stringify([a]), [])).toMatchObject({ ok: true, added: 0, invalid: 1 });
  });

  it('ссылка «Поделиться» кодирует и раскодирует карту, кириллица сохраняется', () => {
    const a = recordFromMoment(moment(), 'Где ключи?');
    const h = shareHash(a);
    expect(h).toMatch(/^#c=[A-Za-z0-9_-]+$/);
    const b = parseShareHash(h)!;
    expect(b).toMatchObject({ utcMs: a.utcMs, timeZone: 'Europe/Moscow', placeName: 'Москва, Россия', name: 'Где ключи?' });
    expect(parseShareHash('#c=@@')).toBeNull();
    expect(parseShareHash('')).toBeNull();
  });

  it('ручное смещение переживает ссылку', () => {
    const r = { utcMs: Date.UTC(2026, 0, 1, 12), timeZone: null, offsetSeconds: -18000, latitude: 40.7, longitude: -74, placeName: '' };
    const b = parseShareHash(shareHash(r))!;
    const m = momentFromRecord(b);
    expect(m.local).toMatchObject({ hour: 7, minute: 0 });
    expect(m.offsetSeconds).toBe(-18000);
  });
});
