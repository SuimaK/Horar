import { describe, expect, it } from 'vitest';
import { findAspects } from '../src/core/astro/aspects';
import type { ChartObject } from '../src/core/astro/chart';
import { solarPhase, houseClass } from '../src/core/astro/condition';

const obj = (id: ChartObject['id'], lon: number, speed: number): ChartObject => ({ id, lon, speed, house: 1, retrograde: speed < 0 });

describe('аспекты', () => {
  it('пример ТЗ 4.2: Марс трин Юпитер, сходящийся, орбис 2°14′ при допустимом 8°15′', () => {
    const [a] = findAspects([obj('mars', 265, 0.7), obj('jupiter', 147.2333, -0.05)]);
    expect(a).toMatchObject({ a: 'mars', b: 'jupiter', type: 'trine', phase: 'applying', allowed: 8.25, outOfSign: false });
    expect(a.orb * 60).toBeCloseTo(134, 0);
  });

  it('орбис пары — сумма полуорбисов: Солнце—Луна 13,5°, Меркурий—Венера 7°', () => {
    expect(findAspects([obj('sun', 0, 1), obj('moon', 13.4, 13)])).toHaveLength(1);
    expect(findAspects([obj('sun', 0, 1), obj('moon', 13.6, 13)])).toHaveLength(0);
    expect(findAspects([obj('mercury', 0, 1), obj('venus', 96.9, 1.2)])[0].type).toBe('square');
    expect(findAspects([obj('mercury', 0, 1), obj('venus', 97.1, 1.2)])).toHaveLength(0);
  });

  it('фаза по скоростям обеих планет, с ретроградностью', () => {
    // Луна позади Сатурна и быстрее — сходится; впереди — расходится.
    expect(findAspects([obj('moon', 100, 13), obj('saturn', 103, 0.03)])[0].phase).toBe('applying');
    expect(findAspects([obj('moon', 106, 13), obj('saturn', 103, 0.03)])[0].phase).toBe('separating');
    // Ретроградный Меркурий движется навстречу Венере, стоящей позади.
    expect(findAspects([obj('venus', 50, 1.2), obj('mercury', 52, -1)])[0].phase).toBe('applying');
    // Оппозиция через 0° Овна.
    expect(findAspects([obj('sun', 358, 1), obj('mars', 180, 0.5)])[0]).toMatchObject({ type: 'opposition', phase: 'applying' });
    const [o] = findAspects([obj('sun', 2, 1), obj('mars', 180, 0.5)]);
    expect(o).toMatchObject({ type: 'opposition', phase: 'separating' });
  });

  it('точный аспект и аспект вне знака', () => {
    expect(findAspects([obj('sun', 10, 1), obj('jupiter', 70.01, 0.1)])[0].phase).toBe('exact');
    expect(findAspects([obj('mars', 29, 0.6), obj('jupiter', 151, 0.1)])[0]).toMatchObject({ type: 'trine', outOfSign: true });
  });

  it('сходящиеся первыми, внутри — по точности', () => {
    const list = findAspects([obj('moon', 100, 13), obj('saturn', 103, 0.03), obj('venus', 160, 1.2), obj('mars', 104, 0.6)]);
    const phases = list.map((x) => x.phase);
    expect(phases.indexOf('separating')).toBeGreaterThan(phases.lastIndexOf('applying'));
  });
});

describe('состояние планеты', () => {
  it('угловые, последующие, падающие дома', () => {
    expect([1, 4, 7, 10].map(houseClass)).toEqual(['angular', 'angular', 'angular', 'angular']);
    expect([2, 5, 8, 11].map(houseClass)).toEqual(['succedent', 'succedent', 'succedent', 'succedent']);
    expect([3, 6, 9, 12].map(houseClass)).toEqual(['cadent', 'cadent', 'cadent', 'cadent']);
  });
  it('казими, сожжение, под лучами', () => {
    const sun = obj('sun', 100, 1);
    expect(solarPhase(obj('venus', 100.2, 1), sun)).toBe('cazimi');
    expect(solarPhase(obj('venus', 108, 1), sun)).toBe('combust');
    expect(solarPhase(obj('venus', 115, 1), sun)).toBe('under_beams');
    expect(solarPhase(obj('venus', 118, 1), sun)).toBeNull();
  });
});
