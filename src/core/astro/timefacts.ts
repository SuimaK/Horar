/**
 * Факты, зависящие от движения во времени (ТЗ 3.6–3.7): станции, аспекты Луны
 * до выхода из знака, Луна без курса, планетный день и час.
 */
import { ORBS, PLANET_INFO, type AspectId, type ClassicalPlanet } from '../../method';
import type { Chart } from './chart';
import type { EphemerisStore } from './ephemeris/store';
import { asind, cosd, diff180, norm360, sind } from './math';
import { apparentSiderealDeg, bodyPosition, type Body } from './positions';
import { findRoots } from './search';

/** Окно поиска станций (сутки): покрывает интервалы между станциями Марса. */
export const STATION_WINDOW_DAYS = 800;
/** Диапазон таблиц, нужный для timeFacts. */
export const timeFactsRange = (jd: number): [number, number] => [jd - STATION_WINDOW_DAYS - 1, jd + STATION_WINDOW_DAYS + 1];

export interface Station {
  jd: number;
  /** retrograde — станция перед попятным движением, direct — перед прямым. */
  kind: 'retrograde' | 'direct';
}

export interface StationInfo {
  nearest: Station | null;
  /** Станция в пределах ±1 суток от момента карты. */
  stationary: boolean;
}

const STATION_PLANETS: ClassicalPlanet[] = ['mercury', 'venus', 'mars', 'jupiter', 'saturn'];

export function stationsNear(store: EphemerisStore, planet: ClassicalPlanet, jd: number): StationInfo {
  const [lo, hi] = store.range;
  const t0 = Math.max(lo + 1, jd - STATION_WINDOW_DAYS);
  const t1 = Math.min(hi - 1, jd + STATION_WINDOW_DAYS);
  const speed = (t: number) => bodyPosition(store, planet, t).speed;
  const roots = findRoots(speed, t0, t1, 1);
  let nearest: Station | null = null;
  for (const r of roots) {
    if (!nearest || Math.abs(r - jd) < Math.abs(nearest.jd - jd)) {
      nearest = { jd: r, kind: speed(r - 0.5) > 0 ? 'retrograde' : 'direct' };
    }
  }
  return { nearest, stationary: !!nearest && Math.abs(nearest.jd - jd) <= 1 };
}

export interface MoonAspectEvent {
  jd: number;
  planet: ClassicalPlanet;
  type: AspectId;
}

export interface MoonFacts {
  signIngress: number;
  signEgress: number;
  /** Точные аспекты Луны в текущем знаке, по времени. */
  events: MoonAspectEvent[];
  last: MoonAspectEvent | null;
  next: MoonAspectEvent | null;
  /** Луна без курса: после момента карты до выхода из знака нет точных аспектов. */
  voidOfCourse: { from: number; to: number } | null;
  /** Угол фазы (элонгация Луны от Солнца по долготе), 0–360°. */
  phaseAngle: number;
  waxing: boolean;
  /** Освещённая доля диска, 0–1. */
  illumination: number;
  /** Виа комбуста: 15° Весов — 15° Скорпиона. */
  viaCombusta: boolean;
}

const OTHERS: ClassicalPlanet[] = ['sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];

export function moonFacts(store: EphemerisStore, jd: number): MoonFacts {
  const moonLon = (t: number) => bodyPosition(store, 'moon', t).lon;
  const lon0 = moonLon(jd);
  const start = Math.floor(lon0 / 30) * 30;
  const end = start + 30;
  const cross = (b: number) => (t: number) => diff180(moonLon(t) - b);
  const ingress = findRoots(cross(start), jd - 3.5, jd, 0.25, 90).pop() ?? jd;
  const egress = findRoots(cross(end), jd, jd + 3.5, 0.25, 90)[0] ?? jd;

  const events: MoonAspectEvent[] = [];
  for (const p of OTHERS) {
    for (const asp of ORBS.aspects) {
      const angles = asp.angle === 0 || asp.angle === 180 ? [asp.angle] : [asp.angle, 360 - asp.angle];
      for (const a of angles) {
        const f = (t: number) => diff180(moonLon(t) - bodyPosition(store, p as Body, t).lon - a);
        for (const r of findRoots(f, ingress, egress, 0.1, 90)) events.push({ jd: r, planet: p, type: asp.id });
      }
    }
  }
  events.sort((x, y) => x.jd - y.jd);
  const last = [...events].reverse().find((e) => e.jd <= jd) ?? null;
  const next = events.find((e) => e.jd > jd) ?? null;

  const moon = bodyPosition(store, 'moon', jd);
  const sun = bodyPosition(store, 'sun', jd);
  const phaseAngle = norm360(moon.lon - sun.lon);
  const cosE = cosd(moon.lat) * cosd(moon.lon - sun.lon);
  return {
    signIngress: ingress,
    signEgress: egress,
    events,
    last,
    next,
    voidOfCourse: next ? null : { from: last ? last.jd : ingress, to: egress },
    phaseAngle,
    waxing: phaseAngle < 180,
    illumination: (1 - cosE) / 2,
    viaCombusta: moon.lon >= 195 && moon.lon <= 225,
  };
}

/** Порядок дней недели (0 — воскресенье) и халдейский порядок. */
const WEEKDAY_RULERS: ClassicalPlanet[] = ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn'];
export const CHALDEAN: ClassicalPlanet[] = ['saturn', 'jupiter', 'mars', 'sun', 'venus', 'mercury', 'moon'];

/** Высота верхнего края Солнца с рефракцией на горизонте: −0°50′. */
export const SUNRISE_ALTITUDE = -50 / 60;

export interface PlanetaryHour {
  dayRuler: ClassicalPlanet;
  hourRuler: ClassicalPlanet;
  /** Номер часа: 1–12 дневные, 13–24 ночные. */
  hour: number;
  isDay: boolean;
  hourStart: number;
  hourEnd: number;
  sunrise: number;
  sunset: number;
}

export function sunAltitude(store: EphemerisStore, t: number, lat: number, lon: number): number {
  const s = bodyPosition(store, 'sun', t);
  const lst = apparentSiderealDeg(store, t) + lon;
  return asind(sind(lat) * sind(s.dec) + cosd(lat) * cosd(s.dec) * cosd(lst - s.ra));
}

export function planetaryHour(store: EphemerisStore, jd: number, lat: number, lon: number): PlanetaryHour | null {
  const f = (t: number) => sunAltitude(store, t, lat, lon) - SUNRISE_ALTITUDE;
  const roots = findRoots(f, jd - 1.6, jd + 1.6, 1 / 48);
  const rises = roots.filter((r) => f(r + 0.01) > 0);
  const sets = roots.filter((r) => f(r + 0.01) < 0);
  const prevRise = [...rises].reverse().find((r) => r <= jd);
  const prevSet = [...sets].reverse().find((r) => r <= jd);
  if (prevRise === undefined || prevSet === undefined) return null;
  const isDay = prevRise > prevSet;
  const sunrise = isDay ? prevRise : [...rises].reverse().find((r) => r < prevSet);
  const start = isDay ? prevRise : prevSet;
  const end = isDay ? sets.find((r) => r > jd) : rises.find((r) => r > jd);
  if (sunrise === undefined || end === undefined) return null;
  const sunset = isDay ? end : prevSet;
  const len = (end - start) / 12;
  const n = Math.min(11, Math.floor((jd - start) / len));
  // День недели — по местной дате восхода (местное среднее время).
  const weekday = ((Math.floor(sunrise + lon / 360 + 0.5) + 1) % 7 + 7) % 7;
  const dayRuler = WEEKDAY_RULERS[weekday];
  const hour = (isDay ? 0 : 12) + n + 1;
  const hourRuler = CHALDEAN[(CHALDEAN.indexOf(dayRuler) + hour - 1) % 7];
  return { dayRuler, hourRuler, hour, isDay, hourStart: start + n * len, hourEnd: start + (n + 1) * len, sunrise, sunset };
}

export interface TimeFacts {
  jd: number;
  stations: Partial<Record<ClassicalPlanet, StationInfo>>;
  moon: MoonFacts;
  hour: PlanetaryHour | null;
}

export function computeTimeFacts(chart: Chart, store: EphemerisStore): TimeFacts {
  const stations: Partial<Record<ClassicalPlanet, StationInfo>> = {};
  for (const p of STATION_PLANETS) stations[p] = stationsNear(store, p, chart.jdUt);
  return {
    jd: chart.jdUt,
    stations,
    moon: moonFacts(store, chart.jdUt),
    hour: planetaryHour(store, chart.jdUt, chart.latitude, chart.longitude),
  };
}

/** Отношение скорости к средней (ТЗ 3.6): пороги 0,8 и 1,2 — проектное соглашение. */
export function speedClass(id: string, speed: number): { ratio: number; cls: 'slow' | 'average' | 'fast' } | null {
  const mean = PLANET_INFO.find((p) => p.id === id)?.meanSpeed;
  if (!mean) return null;
  const ratio = Math.abs(speed) / mean;
  return { ratio, cls: ratio < 0.8 ? 'slow' : ratio > 1.2 ? 'fast' : 'average' };
}
