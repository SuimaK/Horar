/** Состояние планеты как перечень фактов (без баллов): дом, движение, Солнце. */
import type { ClassicalPlanet } from '../../method';
import type { ChartObject } from './chart';
import { diff180 } from './math';

export type HouseClass = 'angular' | 'succedent' | 'cadent';
export type SolarPhase = 'cazimi' | 'combust' | 'under_beams' | null;

export const houseClass = (h: number): HouseClass => (h % 3 === 1 ? 'angular' : h % 3 === 2 ? 'succedent' : 'cadent');

/** ТЗ 3.6: казими до 17′, сожжение до 8°30′, под лучами 8°30′–17°. */
export function solarPhase(o: ChartObject, sun: ChartObject): SolarPhase {
  if (o.id === 'sun') return null;
  const d = Math.abs(diff180(o.lon - sun.lon));
  if (d <= 17 / 60) return 'cazimi';
  if (d <= 8.5) return 'combust';
  if (d <= 17) return 'under_beams';
  return null;
}

export interface Condition {
  houseClass: HouseClass;
  retrograde: boolean;
  solar: SolarPhase;
}

export function planetCondition(id: ClassicalPlanet, objects: ChartObject[]): Condition {
  const o = objects.find((x) => x.id === id)!;
  const sun = objects.find((x) => x.id === 'sun')!;
  return { houseClass: houseClass(o.house), retrograde: !!o.retrograde, solar: solarPhase(o, sun) };
}
