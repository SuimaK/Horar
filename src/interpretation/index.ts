/**
 * Описание планеты: знак, дом, существенная и акцидентальная сила.
 * Тексты — фиксированные шаблоны в JSON (ТЗ 4: свободный текст не генерируется).
 * Баллы не считаются: сила определяется категориями по правилам ниже.
 */
import type { ClassicalPlanet, SignId } from '../method';
import { SIGNS, signIndex } from '../method';
import type { Chart } from '../core/astro/chart';
import { dignitiesForSect } from '../core/astro/chart';
import type { DignityKind } from '../core/astro/dignities';
import { houseClass, solarPhase, type HouseClass, type SolarPhase } from '../core/astro/condition';
import { diff180 } from '../core/astro/math';
import { speedClass, type TimeFacts } from '../core/astro/timefacts';
import conditions from './conditions.json';
import inHouses from './planets-in-houses.json';
import inSigns from './planets-in-signs.json';
import houses from './houses.json';
import signs from './signs.json';
import things from './things.json';

export const INTERPRETATION_TABLES = { conditions, houses, inHouses, inSigns, signs, things };

export type Level = 'strong' | 'moderate' | 'weak';
export type Motion = 'direct' | 'retrograde' | 'station_retrograde' | 'station_direct';

/** Рассчитанные факты о планете, из которых собирается описание. */
export interface PlanetFacts {
  planet: ClassicalPlanet;
  sign: SignId;
  house: number;
  /** Существенные достоинства и слабости в точке (при неопределённой секте — общие для обеих). */
  dignities: DignityKind[];
  motion: Motion;
  speed: 'slow' | 'average' | 'fast' | null;
  solar: SolarPhase;
  /** true — восточная (восходит раньше Солнца); null — у светил. */
  oriental: boolean | null;
  /** Узлы в пределах 5°. */
  nodes: ('north_node' | 'south_node')[];
  /** Только у Луны. */
  moonWaxing?: boolean;
}

export interface PlanetDescription {
  sign: string;
  house: string;
  essential: string[];
  accidental: string[];
  essentialLevel: Level;
  accidentalLevel: Level;
  summary: string[];
}

const MINOR: DignityKind[] = ['triplicity', 'term', 'face'];

/** Существенная сила: обитель/экзальтация — сильна; изгнание/падение/перегрин без них — слаба; иначе средняя. */
export function essentialLevel(d: DignityKind[]): Level {
  if (d.includes('domicile') || d.includes('exaltation')) return 'strong';
  if (d.includes('detriment') || d.includes('fall') || d.includes('peregrine')) return 'weak';
  return 'moderate';
}

/**
 * Акцидентальная сила (без баллов): казими — сильна, сожжение — слаба;
 * угловой дом — сильна (средняя при ретроградности или станции перед попятным);
 * последующий — средняя (слаба при ретроградности); падающий — слаба.
 */
export function accidentalLevel(f: Pick<PlanetFacts, 'house' | 'motion' | 'solar'>): Level {
  if (f.solar === 'cazimi') return 'strong';
  if (f.solar === 'combust') return 'weak';
  const back = f.motion === 'retrograde' || f.motion === 'station_retrograde';
  const hc: HouseClass = houseClass(f.house);
  if (hc === 'angular') return back ? 'moderate' : 'strong';
  if (hc === 'succedent') return back ? 'weak' : 'moderate';
  return 'weak';
}

const push = (out: string[], s: string | undefined) => {
  if (s) out.push(s);
};

export function describePlanet(f: PlanetFacts): PlanetDescription {
  const c = conditions;
  const essential: string[] = [];
  const d = f.dignities;
  const minor = MINOR.filter((k) => d.includes(k));
  for (const k of minor) push(essential, c.essential[k as 'triplicity' | 'term' | 'face']);
  if (d.includes('peregrine')) push(essential, c.essential.peregrine);
  if (minor.length && d.includes('detriment')) push(essential, c.essential.detriment_with_minor);
  else if (minor.length && d.includes('fall')) push(essential, c.essential.fall_with_minor);

  const accidental: string[] = [];
  push(accidental, c.house[houseClass(f.house)]);
  push(accidental, c.motion[f.motion]);
  if (f.speed) push(accidental, c.speed[f.speed]);
  if (f.solar) push(accidental, c.solar[f.solar]);
  if (f.oriental !== null) {
    const pref = c.orientalityPreference;
    if (f.oriental) push(accidental, pref.oriental.includes(f.planet) ? c.orientality.oriental_good : c.orientality.oriental_weak);
    else push(accidental, pref.occidental.includes(f.planet) ? c.orientality.occidental_good : c.orientality.occidental_weak);
  }
  if (f.planet === 'moon' && f.moonWaxing !== undefined) push(accidental, f.moonWaxing ? c.moon.waxing : c.moon.waning);
  for (const n of f.nodes) push(accidental, c.nodes[n]);

  const el = essentialLevel(d);
  const al = accidentalLevel(f);
  return {
    sign: inSigns.rows[f.planet][f.sign],
    house: inHouses.rows[f.planet][String(f.house) as keyof (typeof inHouses.rows)['sun']],
    essential,
    accidental,
    essentialLevel: el,
    accidentalLevel: al,
    summary: [c.essentialSummary[el], c.overall[`${el}_${al}` as keyof typeof c.overall]],
  };
}

/** Факты о планете из рассчитанной карты. */
export function planetFacts(planet: ClassicalPlanet, chart: Chart, facts: TimeFacts | null): PlanetFacts {
  const o = chart.objects.find((x) => x.id === planet)!;
  const sun = chart.objects.find((x) => x.id === 'sun')!;
  let dignities: DignityKind[];
  const ds = dignitiesForSect(o, chart.sect.sect);
  if (ds) dignities = ds.items.map((i) => i.kind);
  else {
    // Секта не определена и варианты различаются: триплицитет может быть днём или ночью —
    // берём объединение, а «перегрин» снимаем, если хоть в одном варианте есть достоинство.
    const all = new Set([...o.dignities!.day.items, ...o.dignities!.night.items].map((i) => i.kind));
    if ([...all].some((k) => !['detriment', 'fall', 'peregrine'].includes(k))) all.delete('peregrine');
    dignities = [...all];
  }
  const st = facts?.stations[planet];
  const motion: Motion = st?.stationary && st.nearest
    ? st.nearest.kind === 'retrograde' ? 'station_retrograde' : 'station_direct'
    : o.retrograde ? 'retrograde' : 'direct';
  const nodes = chart.objects
    .filter((x) => (x.id === 'north_node' || x.id === 'south_node') && Math.abs(diff180(o.lon - x.lon)) <= 5)
    .map((x) => x.id as 'north_node' | 'south_node');
  return {
    planet,
    sign: SIGNS[signIndex(o.lon)].sign,
    house: o.house,
    dignities,
    motion,
    speed: o.speed !== undefined ? speedClass(planet, o.speed)?.cls ?? null : null,
    solar: solarPhase(o, sun),
    oriental: planet === 'sun' || planet === 'moon' ? null : diff180(o.lon - sun.lon) < 0,
    nodes,
    moonWaxing: planet === 'moon' && facts ? facts.moon.waxing : undefined,
  };
}

/** Планета как вещь: предмет, свойства, место (для карт о пропавших вещах). */
export interface ThingDescription {
  object: string;
  qualities: string;
  /** Форма и размер по знаку. */
  form: string;
  /** Место по планете, знаку, стихии, кресту и дому. */
  place: string[];
  height: string;
  distance: string;
  direction: string;
  state: string;
  notes: string[];
}

export function describeAsThing(f: PlanetFacts): ThingDescription {
  const t = things;
  const s = SIGNS.find((x) => x.sign === f.sign)!;
  const notes: string[] = [];
  if (f.motion === 'retrograde' || f.motion === 'station_retrograde') notes.push(t.notes.retrograde);
  if (f.solar === 'combust') notes.push(t.notes.combust);
  if (f.solar === 'cazimi') notes.push(t.notes.cazimi);
  return {
    object: t.planets[f.planet].object,
    qualities: t.planets[f.planet].qualities,
    form: signs.rows[f.sign].form,
    place: [
      t.planets[f.planet].place,
      signs.rows[f.sign].places,
      t.elementQualities[s.element],
      t.modalities[s.modality as keyof typeof t.modalities],
      houses.rows[String(f.house) as keyof typeof houses.rows].places,
    ],
    height: f.house >= 7 ? t.height.above : t.height.below,
    distance: t.distance[houseClass(f.house)],
    direction: `Направление по знаку: ${signs.rows[f.sign].direction}. ${signs.directionsNote}`,
    state: t.state[essentialLevel(f.dignities)],
    notes,
  };
}

/** Знак сам по себе (справочник). */
export const signDescription = (sign: SignId) => signs.rows[sign];
/** Дом сам по себе (справочник). */
export const houseDescription = (house: number) => houses.rows[String(house) as keyof typeof houses.rows];
