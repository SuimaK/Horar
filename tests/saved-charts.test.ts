import { describe, expect, it } from 'vitest';
import { validateChartInput, type ChartInputRaw } from '../src/core/input/chart-input';
import {
  deleteChart, exportCharts, importCharts, loadSavedCharts, parseShareUrl, saveChart, SAVED_CHARTS_KEY, setLabel, shareUrl,
} from '../src/ui/saved-charts';

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

const raw = (time: string): ChartInputRaw => ({
  date: '19.11.2026', time, latitude: '55.7558', longitude: '37.6173',
  placeName: 'Москва', placeTimeZone: 'Europe/Moscow', timeZoneMode: 'auto',
});
const moment = (r: ChartInputRaw) => {
  const v = validateChartInput(r);
  if (!v.ok) throw new Error('invalid');
  return v.moment;
};

describe('сохранённые карты', () => {
  it('сохраняет, читает новые сверху и не дублирует', () => {
    const s = memoryStore();
    const a = raw('10:00'), b = raw('12:30');
    expect(saveChart(a, moment(a), s, 1000)).not.toBeNull();
    expect(saveChart(b, moment(b), s, 2000)).not.toBeNull();
    const again = saveChart(a, moment(a), s, 3000);
    const list = loadSavedCharts(s);
    expect(list.map((c) => c.raw.time)).toEqual(['12:30', '10:00']);
    expect(again?.id).toBe(list[1].id);
    expect(list[1].moment).toEqual(moment(a));
  });

  it('удаляет по id', () => {
    const s = memoryStore();
    const a = raw('10:00');
    const saved = saveChart(a, moment(a), s)!;
    deleteChart(saved.id, s);
    expect(loadSavedCharts(s)).toEqual([]);
  });

  it('пропускает повреждённые данные', () => {
    const s = memoryStore();
    s.setItem(SAVED_CHARTS_KEY, '{oops');
    expect(loadSavedCharts(s)).toEqual([]);
    s.setItem(SAVED_CHARTS_KEY, JSON.stringify([{ id: 1 }, null]));
    expect(loadSavedCharts(s)).toEqual([]);
  });

  it('сообщает, если хранилище переполнено', () => {
    const s = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    const a = raw('10:00');
    expect(saveChart(a, moment(a), s)).toBeNull();
  });

  it('подпись: сохраняется, меняется и убирается', () => {
    const s = memoryStore();
    const a = raw('10:00');
    const c = saveChart(a, moment(a), s, 1000, '  ключи   от дачи ')!;
    expect(c.label).toBe('ключи от дачи');
    setLabel(c.id, 'кошелёк', s);
    expect(loadSavedCharts(s)[0].label).toBe('кошелёк');
    setLabel(c.id, '   ', s);
    expect(loadSavedCharts(s)[0]).not.toHaveProperty('label');
  });

  it('выгрузка и импорт: карты, подписи, дубли и ошибки', () => {
    const src = memoryStore();
    const a = raw('10:00'), b = raw('12:30');
    saveChart(a, moment(a), src, Date.UTC(2026, 10, 1), 'первая');
    saveChart(b, moment(b), src, Date.UTC(2026, 10, 2));
    const file = JSON.parse(exportCharts(loadSavedCharts(src)));
    file.charts.push({ raw: { ...raw('25:00') } }, { nope: true });
    const dst = memoryStore();
    saveChart(b, moment(b), dst);
    const r = importCharts(JSON.stringify(file), dst);
    expect(r).toEqual({ added: 1, duplicates: 1, invalid: 2 });
    const imported = loadSavedCharts(dst).find((c) => c.raw.time === '10:00')!;
    expect(imported.label).toBe('первая');
    expect(imported.savedAt).toBe(Date.UTC(2026, 10, 1));
    expect(imported.moment).toEqual(moment(a));
  });

  it('импорт отклоняет чужой файл', () => {
    expect(() => importCharts('{"charts":[]}', memoryStore())).toThrow(/не выгрузка/);
    expect(() => importCharts('не json', memoryStore())).toThrow(/не выгрузка/);
  });

  it('ссылка на карту открывает тот же момент и подпись', () => {
    const a: ChartInputRaw = { ...raw('01:30'), timeZoneMode: 'offset', manualOffset: '+05:30' };
    const url = shareUrl(a, 'подпись & знаки?', 'https://suimak.github.io/Horar/?x=1#top');
    expect(url.startsWith('https://suimak.github.io/Horar/?')).toBe(true);
    const back = parseShareUrl(new URL(url).search)!;
    expect(back.label).toBe('подпись & знаки?');
    expect(moment(back.raw)).toEqual(moment(a));
    expect(parseShareUrl('?d=1')).toBeNull();
  });
});
