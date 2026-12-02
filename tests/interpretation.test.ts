import { beforeAll, describe, expect, it } from 'vitest';
import { computeChart, DEFAULT_SETTINGS } from '../src/core/astro/chart';
import { nodeStore } from '../src/core/astro/ephemeris/node-fetcher';
import { computeTimeFacts } from '../src/core/astro/timefacts';
import { SIGNS, type ClassicalPlanet } from '../src/method';
import {
  accidentalLevel, describeAsThing, describePlanet, essentialLevel, INTERPRETATION_TABLES, planetFacts, type PlanetDescription,
} from '../src/interpretation';

const PLANETS: ClassicalPlanet[] = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];
const { inSigns, inHouses, conditions, things, signs, houses } = INTERPRETATION_TABLES;

/** Все строки таблицы, рекурсивно. */
const strings = (x: unknown): string[] =>
  typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === 'object' ? Object.values(x).flatMap(strings) : [];

// ТЗ 4.3: стоп-слова и обращение ко второму лицу. Границы слова — по кириллице.
const STOP = ['судьб', 'предсказ', 'прогноз', 'ответ', 'удач', 'неудач', 'благоприят', 'неблагоприят', 'опасн', 'суждено', 'совет', 'стоит'];
const STOP_WORDS = ['да', 'нет', 'вы', 'вас', 'вам', 'вами', 'ваш', 'ваша', 'ваше', 'ваши', 'вашего', 'вашей', 'вашу', 'ваших'];
const L = '[а-яё]';
const stopRe = new RegExp(`(?<!${L})(${STOP.join('|')})`, 'iu');
const wordRe = new RegExp(`(?<!${L})(${STOP_WORDS.join('|')})(?!${L})`, 'iu');
const toneProblem = (s: string) => s.match(stopRe)?.[0] ?? s.match(wordRe)?.[0] ?? null;

describe('тексты описаний', () => {
  it('есть для всех 7 планет в 12 знаках и 12 домах', () => {
    for (const p of PLANETS) {
      for (const s of SIGNS) expect(inSigns.rows[p][s.sign], `${p} ${s.sign}`).toMatch(/^.{80,}$/su);
      for (let h = 1; h <= 12; h++) expect((inHouses.rows[p] as Record<string, string>)[h], `${p} ${h}`).toMatch(/^.{80,}$/su);
    }
  });

  it('тон по ТЗ 4.3: без стоп-слов и обращения к читателю', () => {
    for (const s of strings([inSigns.rows, inHouses.rows, conditions, things, signs, houses])) expect(toneProblem(s), s).toBeNull();
  });

  it('обитель, экзальтация, изгнание и падение в тексте совпадают с таблицей знаков', () => {
    const mark = { domicile: /обител/u, exaltation: /экзальтаци/u, detriment: /изгнани/u, fall: /падени/u };
    for (const s of SIGNS) {
      for (const p of PLANETS) {
        const t = inSigns.rows[p][s.sign];
        const has = {
          domicile: s.domicile === p, exaltation: s.exaltation?.planet === p, detriment: s.detriment === p, fall: s.fall === p,
        };
        for (const [k, re] of Object.entries(mark)) expect(re.test(t), `${p} в ${s.name}: ${k}`).toBe(has[k as keyof typeof has]);
      }
    }
  });

  it('радости планет по Лилли упомянуты только в своих домах', () => {
    const joys: Record<ClassicalPlanet, number> = { mercury: 1, moon: 3, venus: 5, mars: 6, sun: 9, jupiter: 11, saturn: 12 };
    for (const p of PLANETS) {
      for (let h = 1; h <= 12; h++) {
        expect(/в своей радости/u.test((inHouses.rows[p] as Record<string, string>)[h]), `${p} в ${h}`).toBe(joys[p] === h);
      }
    }
  });
});

describe('знаки и дома сами по себе', () => {
  it('у каждого знака и дома заполнены все поля', () => {
    const SF = ['summary', 'nature', 'kind', 'form', 'body', 'colour', 'places', 'direction'];
    for (const s of SIGNS) for (const k of SF) expect((signs.rows[s.sign] as Record<string, string>)[k], `${s.sign}.${k}`).toMatch(/\S/u);
    const HF = ['summary', 'people', 'matters', 'things', 'places', 'body', 'colour', 'natural'];
    for (let h = 1; h <= 12; h++) for (const k of HF) expect((houses.rows as Record<string, Record<string, string>>)[h][k], `${h}.${k}`).toMatch(/\S/u);
  });

  it('природа знака совпадает с таблицей метода', () => {
    const EL = { fire: 'Огненный', earth: 'Земной', air: 'Воздушный', water: 'Водный' };
    const MOD: Record<string, string> = { cardinal: 'кардинальный', fixed: 'фиксированный', mutable: 'мутабельный' };
    for (const s of SIGNS) {
      const n = signs.rows[s.sign].nature;
      expect(n.startsWith(EL[s.element]), s.sign).toBe(true);
      expect(n).toContain(MOD[s.modality]);
    }
  });
});

describe('вещи и места', () => {
  it('собирает описание вещи', () => {
    const th = describeAsThing({
      planet: 'saturn', sign: 'capricorn', house: 4, dignities: ['domicile'], motion: 'retrograde',
      speed: 'slow', solar: null, oriental: true, nodes: [],
    });
    expect(th.qualities).toContain('Холодное и сухое');
    expect(th.place).toEqual([
      things.planets.saturn.place, signs.rows.capricorn.places, things.elementQualities.earth, things.modalities.cardinal, houses.rows['4'].places,
    ]);
    expect(th.form).toBe(signs.rows.capricorn.form);
    expect(th.height).toBe(things.height.below);
    expect(th.distance).toBe(things.distance.angular);
    expect(th.direction).toContain('юг');
    expect(th.state).toBe(things.state.strong);
    expect(th.notes).toEqual([things.notes.retrograde]);
  });
});

describe('сила планеты без баллов', () => {
  it('существенная', () => {
    expect(essentialLevel(['domicile', 'term'])).toBe('strong');
    expect(essentialLevel(['exaltation', 'detriment'])).toBe('strong');
    expect(essentialLevel(['triplicity'])).toBe('moderate');
    expect(essentialLevel(['term', 'detriment'])).toBe('weak');
    expect(essentialLevel(['peregrine'])).toBe('weak');
  });

  it('акцидентальная', () => {
    expect(accidentalLevel({ house: 10, motion: 'direct', solar: null })).toBe('strong');
    expect(accidentalLevel({ house: 10, motion: 'retrograde', solar: null })).toBe('moderate');
    expect(accidentalLevel({ house: 2, motion: 'direct', solar: null })).toBe('moderate');
    expect(accidentalLevel({ house: 2, motion: 'retrograde', solar: null })).toBe('weak');
    expect(accidentalLevel({ house: 12, motion: 'direct', solar: null })).toBe('weak');
    expect(accidentalLevel({ house: 12, motion: 'retrograde', solar: 'cazimi' })).toBe('strong');
    expect(accidentalLevel({ house: 1, motion: 'direct', solar: 'combust' })).toBe('weak');
  });

  it('собирает описание из фактов', () => {
    const d = describePlanet({
      planet: 'mars', sign: 'cancer', house: 12, dignities: ['triplicity', 'fall'], motion: 'retrograde',
      speed: 'slow', solar: 'under_beams', oriental: false, nodes: ['south_node'],
    });
    expect(d.sign).toContain('падении');
    expect(d.house).toContain('XII');
    expect(d.essential).toEqual([conditions.essential.triplicity, conditions.essential.fall_with_minor]);
    expect(d.accidental).toEqual([
      conditions.house.cadent, conditions.motion.retrograde, conditions.speed.slow,
      conditions.solar.under_beams, conditions.orientality.occidental_weak, conditions.nodes.south_node,
    ]);
    expect(d.summary).toEqual([conditions.essentialSummary.weak, conditions.overall.weak_weak]);
  });
});

describe('описания по реальным картам', () => {
  const store = nodeStore();
  beforeAll(() => store.ensure(store.range[0], store.range[1] - 1));

  it('300 случайных карт: всё собирается, тон соблюдён', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const t0 = Date.parse('1950-01-01T00:00:00Z');
    const t1 = Date.parse('2150-01-01T00:00:00Z');
    for (let i = 0; i < 300; i++) {
      const place = { utcMs: t0 + rnd() * (t1 - t0), latitude: -60 + rnd() * 120, longitude: -180 + rnd() * 360 };
      const chart = computeChart(place, DEFAULT_SETTINGS, store);
      const facts = i % 10 === 0 ? computeTimeFacts(chart, store) : null;
      for (const p of PLANETS) {
        const d: PlanetDescription = describePlanet(planetFacts(p, chart, facts));
        const th = describeAsThing(planetFacts(p, chart, facts));
        const all = [d.sign, d.house, ...d.essential, ...d.accidental, ...d.summary, ...strings(th)];
        expect(all.every((s) => typeof s === 'string' && s.length > 0)).toBe(true);
        for (const s of all) expect(toneProblem(s), s).toBeNull();
      }
    }
  });
});
