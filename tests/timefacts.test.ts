import { beforeAll, describe, expect, it } from 'vitest';
import { bodyPosition } from '../src/core/astro/positions';
import { moonFacts, planetaryHour, speedClass, stationsNear } from '../src/core/astro/timefacts';
import { nodeStore } from '../src/core/astro/ephemeris/node-fetcher';

const store = nodeStore();
beforeAll(() => store.ensure(store.range[0], store.range[1] - 1));

// 19.11.2026 20:35 UTC, Москва. Эталоны — Swiss Ephemeris (pyswisseph).
const JD = 2461364.357638889;
const MOSCOW = { lat: 55.7558, lon: 37.6173 };
const MIN = 1 / 1440;

describe('станции (ТЗ 3.6)', () => {
  it('ближайшая станция совпадает со Swiss Ephemeris до минуты', () => {
    expect(Math.abs(stationsNear(store, 'mercury', JD).nearest!.jd - 2461358.162416)).toBeLessThan(MIN);
    expect(Math.abs(stationsNear(store, 'mars', JD).nearest!.jd - 2461416.041175)).toBeLessThan(MIN);
    expect(Math.abs(stationsNear(store, 'saturn', JD).nearest!.jd - 2461385.479942)).toBeLessThan(MIN);
  });

  it('стационарность — в пределах ±1 суток от станции', () => {
    expect(stationsNear(store, 'mercury', 2461358.162416 + 0.9).stationary).toBe(true);
    expect(stationsNear(store, 'mercury', 2461358.162416 + 1.1).stationary).toBe(false);
  });

  it('вид станции по смене знака скорости', () => {
    const s = stationsNear(store, 'mercury', JD).nearest!;
    const before = bodyPosition(store, 'mercury', s.jd - 1).speed;
    expect(s.kind).toBe(before > 0 ? 'retrograde' : 'direct');
  });
});

describe('скорость относительно средней', () => {
  it('пороги 0,8 и 1,2', () => {
    expect(speedClass('moon', 13.1767 * 0.79)!.cls).toBe('slow');
    expect(speedClass('moon', 13.1767)!.cls).toBe('average');
    expect(speedClass('moon', 13.1767 * 1.21)!.cls).toBe('fast');
    expect(speedClass('north_node', 0.05)).toBeNull();
  });
});

describe('Луна (ТЗ 3.7)', () => {
  let m: ReturnType<typeof moonFacts>;
  beforeAll(() => {
    m = moonFacts(store, JD);
  });

  it('вход и выход из знака — на границах знака', () => {
    const lonAt = (t: number) => bodyPosition(store, 'moon', t).lon;
    const sign = Math.floor(lonAt(JD) / 30);
    expect(Math.floor(lonAt(m.signIngress + MIN) / 30)).toBe(sign);
    expect(Math.floor(lonAt(m.signEgress - MIN) / 30)).toBe(sign);
    expect(Math.floor(lonAt(m.signEgress + MIN) / 30)).toBe((sign + 1) % 12);
  });

  it('аспекты идут по времени, последний до момента карты, следующий после', () => {
    for (let i = 1; i < m.events.length; i++) expect(m.events[i].jd).toBeGreaterThanOrEqual(m.events[i - 1].jd);
    if (m.last) expect(m.last.jd).toBeLessThanOrEqual(JD);
    if (m.next) expect(m.next.jd).toBeGreaterThan(JD);
    expect(m.voidOfCourse === null).toBe(m.next !== null);
  });

  it('в момент аспекта угол точен', () => {
    const e = m.events[0];
    const d = bodyPosition(store, 'moon', e.jd).lon - bodyPosition(store, e.planet, e.jd).lon;
    const angles = { conjunction: 0, sextile: 60, square: 90, trine: 120, opposition: 180 };
    const off = Math.min(...[angles[e.type], 360 - angles[e.type]].map((a) => Math.abs((((d - a) % 360) + 540) % 360 - 180)));
    expect(off).toBeLessThan(1 / 3600);
  });

  it('фаза и освещённость согласованы', () => {
    expect(m.waxing).toBe(m.phaseAngle < 180);
    expect(m.illumination).toBeGreaterThanOrEqual(0);
    expect(m.illumination).toBeLessThanOrEqual(1);
  });
});

describe('планетный час', () => {
  let h: NonNullable<ReturnType<typeof planetaryHour>>;
  beforeAll(() => {
    h = planetaryHour(store, JD, MOSCOW.lat, MOSCOW.lon)!;
  });
  it('закат и восход совпадают со Swiss Ephemeris до минуты', () => {
    expect(Math.abs(h.sunset - 2461364.053441)).toBeLessThan(MIN);
    expect(Math.abs(h.hourEnd - h.hourStart - (2461364.718197 - 2461364.053441) / 12)).toBeLessThan(MIN / 12);
  });
  it('четверг, ночь: день Юпитера, 18-й час — Венера', () => {
    expect(h).toMatchObject({ isDay: false, dayRuler: 'jupiter', hour: 18, hourRuler: 'venus' });
  });
});
