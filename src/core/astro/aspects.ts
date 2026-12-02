/**
 * Птолемеевы аспекты между семью планетами (ТЗ 3.4): орбис пары — сумма
 * полуорбисов по Лилли; фаза — по скоростям обеих планет.
 */
import { ORBS, signIndex, type AspectId, type ClassicalPlanet } from '../../method';
import type { ChartObject } from './chart';
import { diff180 } from './math';

export type AspectPhase = 'applying' | 'separating' | 'exact';

export interface Aspect {
  a: ClassicalPlanet;
  b: ClassicalPlanet;
  type: AspectId;
  angle: number;
  /** Отклонение от точного угла, градусы. */
  orb: number;
  /** Допустимый орбис пары, градусы. */
  allowed: number;
  phase: AspectPhase;
  /** Аспект между знаками, которые сами в этом аспекте не находятся (например, трин 29° Овна — 1° Девы). */
  outOfSign: boolean;
}

/** Точный аспект — орбис меньше 1′. */
export const EXACT_ORB = 1 / 60;

const PLANET_IDS = Object.keys(ORBS.rows) as ClassicalPlanet[];

export function findAspects(objects: ChartObject[]): Aspect[] {
  const planets = PLANET_IDS.map((id) => objects.find((o) => o.id === id)).filter((o): o is ChartObject => !!o);
  const out: Aspect[] = [];
  for (let i = 0; i < planets.length; i++) {
    for (let j = i + 1; j < planets.length; j++) {
      const p = planets[i];
      const q = planets[j];
      const d = diff180(q.lon - p.lon); // от p к q, (−180, 180]
      const sep = Math.abs(d);
      const allowed = ORBS.rows[p.id as ClassicalPlanet] + ORBS.rows[q.id as ClassicalPlanet];
      for (const asp of ORBS.aspects) {
        const delta = sep - asp.angle;
        const orb = Math.abs(delta);
        if (orb > allowed) continue;
        // Скорость изменения угла между планетами и знак изменения орбиса.
        const sepRate = Math.sign(d || 1) * ((q.speed ?? 0) - (p.speed ?? 0));
        const orbRate = Math.sign(delta || 1) * sepRate;
        const phase: AspectPhase = orb < EXACT_ORB ? 'exact' : orbRate < 0 ? 'applying' : 'separating';
        const signDist = Math.abs(diff180((signIndex(q.lon) - signIndex(p.lon)) * 30));
        out.push({
          a: p.id as ClassicalPlanet,
          b: q.id as ClassicalPlanet,
          type: asp.id,
          angle: asp.angle,
          orb,
          allowed,
          phase,
          outOfSign: signDist !== asp.angle,
        });
      }
    }
  }
  // Сходящиеся (и точные) первыми, внутри — по точности.
  const rank = (x: Aspect) => (x.phase === 'separating' ? 1 : 0);
  return out.sort((x, y) => rank(x) - rank(y) || x.orb - y.orb);
}
