import { describe, expect, it } from 'vitest';
import { validateChartInput, type ChartInputRaw } from '../src/core/input/chart-input';
import { deleteChart, loadSavedCharts, saveChart, SAVED_CHARTS_KEY } from '../src/ui/saved-charts';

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
});
