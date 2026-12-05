import type { Aspect } from '../core/astro/aspects';
import type { Chart } from '../core/astro/chart';
import { norm360 } from '../core/astro/math';
import { objectName, objectSymbol, roman, SIGN_SYMBOLS } from '../core/format/astro';
import { ORBS, SIGNS } from '../method';
import { PLUTO_PATH } from './Glyph';

const SIZE = 440;
const C = SIZE / 2;
const R_LABEL = 166; // подписи куспидов
const R_OUT = 158; // внешний край кольца знаков
const R_SIGN = 134; // внутренний край кольца знаков
const R_PLANET = 114;
const R_DEG = 97;
const R_HOUSE = 82; // кольцо номеров домов
const R_ASPECT = 64;
const MIN_GAP = 9; // градусов между значками планет

interface Props {
  chart: Chart;
  aspects: Aspect[];
  /** Планета, чьи аспекты показаны; null — все. */
  selected?: string | null;
  onSelect?: (id: string) => void;
}

const TENSE = new Set(['square', 'opposition']);
const aspectKind = (type: string) => (type === 'conjunction' ? 'conj' : TENSE.has(type) ? 'tense' : 'harm');
const ANGLE_NAMES = ['ASC', '', '', 'IC', '', '', 'DSC', '', '', 'MC', '', ''];

const degMin = (lon: number) => {
  const x = norm360(lon) % 30;
  let d = Math.floor(x);
  let m = Math.round((x - d) * 60);
  if (m === 60) {
    d += 1;
    m = 0;
  }
  return `${d}°${String(m).padStart(2, '0')}′`;
};

/** Традиционный круг: Асцендент слева, долгота растёт против часовой стрелки. */
export function Wheel({ chart, aspects, selected = null, onSelect }: Props) {
  const asc = chart.angles.asc;
  const ang = (lon: number) => ((180 + lon - asc) * Math.PI) / 180;
  const pt = (lon: number, r: number) => {
    const t = ang(lon);
    return [C + r * Math.cos(t), C - r * Math.sin(t)] as const;
  };
  const line = (lon: number, r1: number, r2: number, cls: string, key?: string | number) => {
    const [x1, y1] = pt(lon, r1);
    const [x2, y2] = pt(lon, r2);
    return <line key={key} x1={x1} y1={y1} x2={x2} y2={y2} class={cls} />;
  };
  /** Сектор кольца между долготами a и b. */
  const sector = (a: number, b: number, r1: number, r2: number) => {
    const [x1, y1] = pt(a, r2);
    const [x2, y2] = pt(b, r2);
    const [x3, y3] = pt(b, r1);
    const [x4, y4] = pt(a, r1);
    return `M${x1} ${y1} A${r2} ${r2} 0 0 0 ${x2} ${y2} L${x3} ${y3} A${r1} ${r1} 0 0 1 ${x4} ${y4} Z`;
  };

  // Раздвигаем значки планет, чтобы не накладывались.
  const shown = chart.objects;
  const sorted = [...shown].sort((a, b) => a.lon - b.lon);
  const place = new Map<string, number>(sorted.map((o) => [o.id, o.lon]));
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i].id;
      const b = sorted[(i + 1) % sorted.length].id;
      const gap = norm360(place.get(b)! - place.get(a)!);
      if (sorted.length > 1 && gap < MIN_GAP - 0.01) {
        const push = (MIN_GAP - gap) / 2;
        place.set(a, place.get(a)! - push);
        place.set(b, place.get(b)! + push);
        moved = true;
      }
    }
    if (!moved) break;
  }

  const lonOf = (id: string) => chart.objects.find((o) => o.id === id)!.lon;
  const conjoined = new Set<string>(aspects.filter((a) => a.type === 'conjunction').flatMap((a) => [a.a, a.b]));

  return (
    <svg class="wheel" viewBox={`-24 -4 ${SIZE + 48} ${SIZE + 8}`} role="img" aria-label={`Круг карты, Асцендент ${degMin(asc)} ${SIGNS[Math.floor(asc / 30)].name}`}>
      <circle cx={C} cy={C} r={R_OUT} class="wheel-bg" />
      {/* кольцо знаков */}
      {SIGNS.map((s, i) => {
        const [x, y] = pt(i * 30 + 15, (R_OUT + R_SIGN) / 2);
        return (
          <g key={s.sign}>
            <path d={sector(i * 30, i * 30 + 30, R_SIGN, R_OUT)} class={`sign-band bg-${s.element}`} />
            {line(i * 30, R_SIGN, R_OUT, 'sign-sep')}
            <text x={x} y={y} class={`sign el-${s.element}`} text-anchor="middle" dominant-baseline="central">
              {SIGN_SYMBOLS[i]}
              <title>{s.name}</title>
            </text>
          </g>
        );
      })}
      {/* градусная шкала */}
      {Array.from({ length: 360 }, (_, d) => (d % 30 === 0 ? null : line(d, R_SIGN, R_SIGN - (d % 10 === 0 ? 6 : d % 5 === 0 ? 4 : 2), 'deg-tick', d)))}
      <circle cx={C} cy={C} r={R_OUT} class="ring" />
      <circle cx={C} cy={C} r={R_SIGN} class="ring" />
      <circle cx={C} cy={C} r={R_HOUSE} class="ring faint" />
      <circle cx={C} cy={C} r={R_ASPECT} class="ring" />

      {/* куспиды и номера домов */}
      {chart.cusps.map((c, i) => {
        const angle = i % 3 === 0;
        const next = chart.cusps[(i + 1) % 12];
        const mid = c + norm360(next - c) / 2;
        const [x, y] = pt(mid, (R_HOUSE + R_ASPECT) / 2);
        return (
          <g key={i}>
            {angle ? line(c, R_ASPECT, R_OUT + 4, 'cusp angle') : line(c, R_ASPECT, R_SIGN, 'cusp')}
            <text x={x} y={y} class="house-num" text-anchor="middle" dominant-baseline="central">{roman(i + 1)}</text>
          </g>
        );
      })}
      {/* подписи куспидов */}
      {chart.cusps.map((c, i) => {
        const [x, y] = pt(c, R_LABEL);
        const cos = Math.cos(ang(c));
        const anchor = cos > 0.35 ? 'start' : cos < -0.35 ? 'end' : 'middle';
        const s = Math.floor(norm360(c) / 30);
        const sin = Math.sin(ang(c));
        const dy = anchor === 'middle' ? (sin > 0 ? -2 : 8) : 3;
        return (
          <text key={i} x={x} y={y + dy} class={`cusp-label ${i % 3 === 0 ? 'angle' : ''}`} text-anchor={anchor}>
            {ANGLE_NAMES[i] ? <tspan class="angle-name">{ANGLE_NAMES[i]} </tspan> : null}
            {degMin(c)}
            <tspan class={`el-${SIGNS[s].element}`}>{SIGN_SYMBOLS[s]}</tspan>
          </text>
        );
      })}

      {/* аспекты (соединения показаны кружками у планет) */}
      {aspects
        .filter((a) => a.type !== 'conjunction')
        .map((a) => {
          const [x1, y1] = pt(lonOf(a.a), R_ASPECT);
          const [x2, y2] = pt(lonOf(a.b), R_ASPECT);
          const name = ORBS.aspects.find((x) => x.id === a.type)!.name;
          return (
            <line key={`${a.a}-${a.b}-${a.type}`} x1={x1} y1={y1} x2={x2} y2={y2} class={`asp k-${aspectKind(a.type)} ${a.phase === 'separating' ? 'sep' : ''}`}>
              <title>{`${objectName(a.a)} ${name} ${objectName(a.b)}`}</title>
            </line>
          );
        })}
      {aspects.length > 0 &&
        [...new Set(aspects.filter((a) => a.type !== 'conjunction').flatMap((a) => [a.a, a.b]))].map((id) => {
          const [x, y] = pt(lonOf(id), R_ASPECT);
          return <circle key={id} cx={x} cy={y} r={1.8} class="asp-dot" />;
        })}

      {/* планеты */}
      {shown.map((o) => {
        const p = place.get(o.id)!;
        const [x, y] = pt(p, R_PLANET);
        const [dx, dy] = pt(p, R_DEG);
        const minor = o.id.includes('node') || o.id === 'fortune';
        const linked = selected && (o.id === selected || aspects.some((a) => a.a === o.id || a.b === o.id));
        return (
          <g
            key={o.id}
            class={`planet-g ${selected === o.id ? 'is-selected' : ''} ${selected && !linked ? 'is-dim' : ''}`}
            onClick={onSelect ? () => onSelect(o.id) : undefined}
            role={onSelect ? 'button' : undefined}
            aria-pressed={onSelect ? selected === o.id : undefined}
            aria-label={onSelect ? `${objectName(o.id)}: показать аспекты` : undefined}
          >
            <circle cx={x} cy={y} r={13} class="hit" />
            {selected === o.id && <circle cx={x} cy={y} r={13} class="sel-ring" />}
            {line(o.lon, R_SIGN, R_SIGN - 9, 'planet-tick')}
            {line(o.lon, R_ASPECT, R_ASPECT + 4, 'planet-tick')}
            {conjoined.has(o.id) && <circle cx={x} cy={y} r={11} class="conj-ring" />}
            {o.id === 'pluto' ? (
              <g class="planet-path" transform={`translate(${x - 8} ${y - 8.5}) scale(0.68)`}>
                <circle cx="12" cy="5.6" r="2.6" />
                <path d={PLUTO_PATH} />
                <title>{objectName(o.id)}</title>
              </g>
            ) : (
              <text x={x} y={y} class={`planet ${minor ? 'minor' : ''}`} text-anchor="middle" dominant-baseline="central">
                {objectSymbol(o.id)}
                <title>{objectName(o.id)}</title>
              </text>
            )}
            {o.retrograde && !o.id.includes('node') ? (
              <text x={x + 8} y={y - 5} class="retro">R</text>
            ) : null}
            <text x={dx} y={dy} class="planet-deg" text-anchor="middle" dominant-baseline="central">
              {Math.floor(norm360(o.lon) % 30)}°
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Подпись к кругу: цвета стихий и аспектов. */
export function WheelLegend() {
  return (
    <div class="wheel-legend">
      <span><i class="dot d-fire" />Огонь</span>
      <span><i class="dot d-earth" />Земля</span>
      <span><i class="dot d-air" />Воздух</span>
      <span><i class="dot d-water" />Вода</span>
      <span class="br" />
      <span><i class="dash k-conj" />соединения</span>
      <span><i class="dash k-tense" />напряжённые</span>
      <span><i class="dash k-harm" />гармоничные</span>
      <span><i class="dash k-harm sep" />расходящиеся</span>
    </div>
  );
}
