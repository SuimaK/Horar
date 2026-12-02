import type { Aspect } from '../core/astro/aspects';
import type { Chart } from '../core/astro/chart';
import { norm360 } from '../core/astro/math';
import { objectName, objectSymbol, roman, SIGN_SYMBOLS } from '../core/format/astro';
import { ORBS, SIGNS } from '../method';

const SIZE = 360;
const C = SIZE / 2;
const R_OUT = 172;
const R_SIGN = 148;
const R_PLANET = 126;
const R_HOUSE = 104;
const R_ASPECT = 92;

interface Props {
  chart: Chart;
  aspects: Aspect[];
}

/** Традиционный круг: Асцендент слева, долгота растёт против часовой стрелки. */
export function Wheel({ chart, aspects }: Props) {
  const asc = chart.angles.asc;
  const pt = (lon: number, r: number) => {
    const t = ((180 + lon - asc) * Math.PI) / 180;
    return [C + r * Math.cos(t), C - r * Math.sin(t)] as const;
  };
  const line = (lon: number, r1: number, r2: number, cls: string, key?: string) => {
    const [x1, y1] = pt(lon, r1);
    const [x2, y2] = pt(lon, r2);
    return <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} class={cls} />;
  };

  // Планеты: раздвигаем значки, чтобы не наложились (не меньше 9° между соседями).
  const shown = chart.objects;
  const sorted = [...shown].sort((a, b) => a.lon - b.lon);
  const place = new Map<string, number>(sorted.map((o) => [o.id, o.lon]));
  for (let pass = 0; pass < 20; pass++) {
    let moved = false;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i].id;
      const b = sorted[(i + 1) % sorted.length].id;
      const gap = norm360(place.get(b)! - place.get(a)!);
      if (sorted.length > 1 && gap < 9) {
        const push = (9 - gap) / 2;
        place.set(a, place.get(a)! - push);
        place.set(b, place.get(b)! + push);
        moved = true;
      }
    }
    if (!moved) break;
  }

  const lonOf = (id: string) => chart.objects.find((o) => o.id === id)!.lon;

  return (
    <svg class="wheel" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Круг карты, Асцендент ${Math.floor(asc % 30)}° ${SIGNS[Math.floor(asc / 30)].name}`}>
      <circle cx={C} cy={C} r={R_OUT} class="ring" />
      <circle cx={C} cy={C} r={R_SIGN - 22} class="ring" />
      <circle cx={C} cy={C} r={R_HOUSE} class="ring" />
      <circle cx={C} cy={C} r={R_ASPECT} class="ring faint" />
      {/* знаки */}
      {SIGNS.map((s, i) => {
        const [x, y] = pt(i * 30 + 15, R_SIGN - 11);
        return (
          <g key={s.sign}>
            {line(i * 30, R_SIGN - 22, R_OUT, 'tick')}
            <text x={x} y={y} class={`sign el-${s.element}`} text-anchor="middle" dominant-baseline="central">
              {SIGN_SYMBOLS[i]}
              <title>{s.name}</title>
            </text>
          </g>
        );
      })}
      {/* дома */}
      {chart.cusps.map((c, i) => {
        const angular = i % 3 === 0;
        const next = chart.cusps[(i + 1) % 12];
        const mid = c + norm360(next - c) / 2;
        const [x, y] = pt(mid, R_HOUSE - 8);
        return (
          <g key={i}>
            {line(c, angular ? 0 : R_ASPECT, R_SIGN - 22, angular ? 'cusp angle' : 'cusp')}
            <text x={x} y={y} class="house-num" text-anchor="middle" dominant-baseline="central">{roman(i + 1)}</text>
          </g>
        );
      })}
      {/* аспекты */}
      {aspects.map((a) => {
        const [x1, y1] = pt(lonOf(a.a), R_ASPECT);
        const [x2, y2] = pt(lonOf(a.b), R_ASPECT);
        const name = ORBS.aspects.find((x) => x.id === a.type)!.name;
        return (
          <line key={`${a.a}-${a.b}-${a.type}`} x1={x1} y1={y1} x2={x2} y2={y2} class={`asp asp-${a.type} ${a.phase === 'separating' ? 'sep' : ''}`}>
            <title>{`${objectName(a.a)} ${name} ${objectName(a.b)}`}</title>
          </line>
        );
      })}
      {/* планеты */}
      {shown.map((o) => {
        const [x, y] = pt(place.get(o.id)!, R_PLANET);
        return (
          <g key={o.id}>
            {line(o.lon, R_HOUSE, R_HOUSE + 6, 'tick')}
            <text x={x} y={y} class={`planet ${o.id.includes('node') || o.id === 'fortune' ? 'minor' : ''}`} text-anchor="middle" dominant-baseline="central">
              {objectSymbol(o.id)}
              {o.retrograde ? <tspan class="retro" dx="1" dy="5">r</tspan> : null}
              <title>{objectName(o.id)}</title>
            </text>
          </g>
        );
      })}
      {/* Асц и MC */}
      {(() => {
        const [ax, ay] = pt(asc, R_ASPECT - 14);
        const [mx, my] = pt(chart.angles.mc, R_ASPECT - 14);
        return (
          <>
            <text x={ax} y={ay - 7} class="angle-label" text-anchor="middle">Asc</text>
            <text x={mx + 8} y={my} class="angle-label" text-anchor="start" dominant-baseline="central">MC</text>
          </>
        );
      })()}
    </svg>
  );
}
