import { useEffect, useState } from 'preact/hooks';
import { computeChart, dignitiesForSect, type Chart, type ChartObject, type ChartSettings } from '../core/astro/chart';
import type { Dignities } from '../core/astro/dignities';
import { HouseGridError, HOUSE_SYSTEMS } from '../core/astro/houses';
import { jdFromUnixMs } from '../core/astro/math';
import {
  dignityLabel, dms, formatSpeed, formatZodiacal, objectName, objectSymbol, roman, zodiacal,
} from '../core/format/astro';
import type { ChartMoment } from '../core/input/chart-input';
import { checkLine } from '../core/input/check-line';
import { ELEMENT_NAMES, MODALITY_NAMES, ORBS, SIGNS, TERMS, signOf, type ClassicalPlanet } from '../method';
import { findAspects, type Aspect } from '../core/astro/aspects';
import { planetCondition } from '../core/astro/condition';
import { Wheel } from './Wheel';
import { browserStore } from './ephemeris';

interface Props {
  moment: ChartMoment;
  settings: ChartSettings;
  onSettings: (s: ChartSettings) => void;
  onEdit: () => void;
}

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; chart: Chart };

export function ChartView({ moment, settings, onSettings, onEdit }: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [showSeparating, setShowSeparating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const jd = jdFromUnixMs(moment.utcMs);
    browserStore()
      .then(async (store) => {
        await store.ensure(jd);
        const chart = computeChart(moment, settings, store);
        if (!cancelled) setState({ kind: 'ok', chart });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const message =
          e instanceof HouseGridError
            ? e.message
            : `Не удалось загрузить таблицы эфемерид. Проверьте подключение и повторите. (${e instanceof Error ? e.message : String(e)})`;
        setState({ kind: 'error', message });
      });
    return () => {
      cancelled = true;
    };
  }, [moment, settings]);

  return (
    <section class="chart" aria-labelledby="chart-title">
      <div class="chart-head">
        <h2 id="chart-title">Карта</h2>
        <button type="button" class="secondary small" onClick={onEdit}>Изменить ввод</button>
      </div>
      <p class="check-line">{checkLine(moment)}</p>
      {moment.placeName && <p class="muted place">{moment.placeName}</p>}

      {state.kind === 'loading' && <p class="muted">Загрузка таблиц эфемерид…</p>}
      {state.kind === 'error' && <p class="hint error" role="alert">{state.message}</p>}
      {state.kind === 'ok' && (
        <>
          <ChartHeader chart={state.chart} moment={moment} />
          <ChartBody chart={state.chart} showSeparating={showSeparating} onToggle={() => setShowSeparating((v) => !v)} />
        </>
      )}

      <SettingsPanel settings={settings} onChange={onSettings} />
    </section>
  );
}

function sectLabel(chart: Chart): string {
  if (chart.sect.sect === null) return `секта не определена: центр Солнца в ${dms(Math.abs(chart.sect.sunAltitude), false)} от горизонта`;
  return chart.sect.sect === 'day' ? 'дневная карта' : 'ночная карта';
}

function ChartHeader({ chart, moment }: { chart: Chart; moment: ChartMoment }) {
  const system = HOUSE_SYSTEMS.find((h) => h.id === chart.settings.houseSystem)!.name;
  return (
    <dl class="chart-header">
      <div><dt>Часовой пояс</dt><dd>{moment.timeZone ?? 'смещение задано вручную'}</dd></div>
      <div><dt>Асцендент</dt><dd>{formatZodiacal(chart.angles.asc)}</dd></div>
      <div><dt>MC</dt><dd>{formatZodiacal(chart.angles.mc)}</dd></div>
      <div><dt>Дома</dt><dd>{system}</dd></div>
      <div><dt>Секта</dt><dd title="Высота центра Солнца над горизонтом без рефракции; в пределах ±0°30′ секта не определяется.">{sectLabel(chart)}</dd></div>
      <div><dt>Эфемериды</dt><dd title={`ΔT = ${chart.deltaTSeconds.toFixed(1)} с; наклон эклиптики ${dms(chart.obliquity)}`}>{chart.versions.ephemeris}</dd></div>
    </dl>
  );
}

function dignityText(o: ChartObject, chart: Chart) {
  if (!o.dignities) return null;
  const list = (d: Dignities) => d.items.map(dignityLabel).join(', ');
  const d = dignitiesForSect(o, chart.sect.sect);
  if (d) return list(d);
  return `днём: ${list(o.dignities.day)}; ночью: ${list(o.dignities.night)}`;
}

function ChartBody({ chart, showSeparating, onToggle }: { chart: Chart; showSeparating: boolean; onToggle: () => void }) {
  const all = findAspects(chart.objects);
  const aspects = showSeparating ? all : all.filter((a) => a.phase !== 'separating');
  const separatingCount = all.filter((a) => a.phase === 'separating').length;
  return (
    <>
      <Wheel chart={chart} aspects={aspects} />
      <button type="button" class="secondary toggle" aria-pressed={showSeparating} onClick={onToggle}>
        {showSeparating ? 'Скрыть расходящиеся аспекты' : `Показать расходящиеся аспекты (${separatingCount})`}
      </button>

      <h3>Аспекты</h3>
      <AspectList aspects={aspects} />

      <h3>Планеты</h3>
      <PlanetsTable chart={chart} />

      <h3>Стихии и кресты</h3>
      <Balance chart={chart} />

      <details class="houses-details">
        <summary>Дома</summary>
        <HousesTable chart={chart} />
      </details>
    </>
  );
}

const PHASE: Record<string, string> = { applying: 'сходящийся', separating: 'расходящийся', exact: 'точный' };

function AspectList({ aspects }: { aspects: Aspect[] }) {
  if (!aspects.length) return <p class="muted">Аспектов в пределах орбисов нет.</p>;
  return (
    <ul class="rows" aria-label="Аспекты">
      {aspects.map((a) => {
        const info = ORBS.aspects.find((x) => x.id === a.type)!;
        return (
          <li key={`${a.a}-${a.b}-${a.type}`} class={`row-item ${a.phase === 'separating' ? 'is-sep' : ''}`}>
            <div class="row-main">
              <span class="row-name">
                <span aria-hidden="true" class="glyph">{objectSymbol(a.a)}</span> {objectName(a.a)}{' '}
                <span class={`asp-sym asp-${a.type}`} aria-hidden="true">{info.symbol}</span> {info.name}{' '}
                <span aria-hidden="true" class="glyph">{objectSymbol(a.b)}</span> {objectName(a.b)}
              </span>
            </div>
            <div class="row-meta">
              <span>{PHASE[a.phase]}{a.outOfSign ? ', вне знака' : ''}</span>
              <span class="mono">орбис {dms(a.orb, false)} из {dms(a.allowed, false)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const HOUSE_CLASS: Record<string, string> = { angular: 'угловой', succedent: 'последующий', cadent: 'падающий' };
const SOLAR: Record<string, string> = { cazimi: 'казими (в сердце Солнца)', combust: 'сожжение', under_beams: 'под лучами Солнца' };

function PlanetsTable({ chart }: { chart: Chart }) {
  return (
    <div>
      <ul class="rows" aria-label="Планеты и точки">
        {chart.objects.map((o) => {
          const z = zodiacal(o.lon);
          const sign = signOf(o.lon);
          const dig = dignityText(o, chart);
          const cond = o.dignities ? planetCondition(o.id as ClassicalPlanet, chart.objects) : null;
          return (
            <li key={o.id} class="row-item">
              <div class="row-main">
                <span class="row-name"><span aria-hidden="true" class="glyph">{objectSymbol(o.id)}</span> {objectName(o.id)}</span>
                <span class="row-value">{z.degree} <span aria-hidden="true">{z.symbol}</span> {z.sign}</span>
              </div>
              <div class="row-meta">
                <span>
                  {ELEMENT_NAMES[sign.element]}, {MODALITY_NAMES[sign.modality]} знак · {roman(o.house)} дом
                  {cond ? ` (${HOUSE_CLASS[cond.houseClass]})` : ''}
                  {o.nearCusp ? `, у куспида ${roman(o.nearCusp)}` : ''}
                </span>
              </div>
              {o.speed !== undefined && !o.id.includes('node') && (
                <div class="row-meta">
                  <span class="mono">{o.retrograde ? 'ретроградный' : 'прямой'}, {formatSpeed(o.speed)} в сутки</span>
                </div>
              )}
              {dig && (
                <div class="row-meta">
                  <span>{dig}{cond?.solar ? `; ${SOLAR[cond.solar]}` : ''}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p class="hint muted">
        Термы: {TERMS[chart.settings.terms].name}. Триплицитет: управитель по секте карты, водный — Марс (по Лилли). Орбисы — сумма полуорбисов по Лилли.
      </p>
    </div>
  );
}

function Balance({ chart }: { chart: Chart }) {
  const planets = chart.objects.filter((o) => o.dignities);
  const by = (key: 'element' | 'modality', value: string) => planets.filter((o) => signOf(o.lon)[key] === value);
  const row = (label: string, list: typeof planets) => (
    <li key={label} class="balance-row">
      <span class="balance-label">{label}</span>
      <span class="mono balance-count">{list.length}</span>
      <span class="muted">{list.map((o) => objectName(o.id)).join(', ') || '—'}</span>
    </li>
  );
  return (
    <ul class="balance">
      {(['fire', 'earth', 'air', 'water'] as const).map((e) => row(ELEMENT_NAMES[e], by('element', e)))}
      {(['cardinal', 'fixed', 'mutable'] as const).map((m) => row(MODALITY_NAMES[m], by('modality', m)))}
      <li class="hint muted">Считаются семь планет. Асцендент — {signOf(chart.angles.asc).name.toLowerCase()} ({ELEMENT_NAMES[signOf(chart.angles.asc).element]}).</li>
    </ul>
  );
}

function HousesTable({ chart }: { chart: Chart }) {
  const name = (id: string) => SIGNS.find((s) => s.sign === id)!.name;
  return (
    <ul class="rows" aria-label="Дома карты">
      {chart.houses.map((h) => {
        const z = zodiacal(h.cusp);
        return (
          <li key={h.number} class="row-item">
            <div class="row-main">
              <span class="row-name">{roman(h.number)} дом</span>
              <span class="row-value">{z.degree} <span aria-hidden="true">{z.symbol}</span> {z.sign}</span>
            </div>
            <div class="row-meta">
              <span>управитель — {objectName(h.ruler)}, в {roman(h.rulerHouse)} доме</span>
            </div>
            <div class="row-meta">
              <span>в доме: {h.objects.map(objectName).join(', ') || 'нет объектов'}</span>
              {h.intercepted.length > 0 && <span>перехвачен: {h.intercepted.map(name).join(', ')}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function SettingsPanel({ settings, onChange }: { settings: ChartSettings; onChange: (s: ChartSettings) => void }) {
  const set = (patch: Partial<ChartSettings>) => onChange({ ...settings, ...patch });
  return (
    <details class="settings">
      <summary>Настройки расчёта</summary>
      <label class="field">
        <span class="label">Система домов</span>
        <select value={settings.houseSystem} onChange={(e) => set({ houseSystem: (e.target as HTMLSelectElement).value as ChartSettings['houseSystem'] })}>
          {HOUSE_SYSTEMS.map((h) => <option key={h.id} value={h.id}>{h.name}{h.id === 'regiomontanus' ? ' (по умолчанию)' : ''}</option>)}
        </select>
      </label>
      <label class="field">
        <span class="label">Узлы</span>
        <select value={settings.nodes} onChange={(e) => set({ nodes: (e.target as HTMLSelectElement).value as ChartSettings['nodes'] })}>
          <option value="mean">средние (по умолчанию)</option>
          <option value="true">истинные</option>
        </select>
      </label>
      <label class="field">
        <span class="label">Термы</span>
        <select value={settings.terms} onChange={(e) => set({ terms: (e.target as HTMLSelectElement).value as ChartSettings['terms'] })}>
          <option value="ptolemaic">птолемеевы по Лилли (по умолчанию)</option>
          <option value="egyptian">египетские</option>
        </select>
      </label>
      <label class="check">
        <input type="checkbox" checked={settings.outerPlanets} onChange={(e) => set({ outerPlanets: (e.target as HTMLInputElement).checked })} />
        Уран, Нептун, Плутон (только положение)
      </label>
      <label class="check">
        <input type="checkbox" checked={settings.fortuneNightReversal} onChange={(e) => set({ fortuneNightReversal: (e.target as HTMLInputElement).checked })} />
        Ночная инверсия Парса Фортуны (Асц + Солнце − Луна)
      </label>
    </details>
  );
}
