import { useEffect, useState } from 'preact/hooks';
import { computeChart, dignitiesForSect, type Chart, type ChartObject, type ChartSettings } from '../core/astro/chart';
import type { Dignities } from '../core/astro/dignities';
import { HouseGridError, HOUSE_SYSTEMS } from '../core/astro/houses';
import { jdFromUnixMs } from '../core/astro/math';
import {
  dignityLabel, dms, formatSpeed, formatZodiacal, objectName, roman, zodiacal,
} from '../core/format/astro';
import type { ChartMoment } from '../core/input/chart-input';
import { checkLine } from '../core/input/check-line';
import { ELEMENT_NAMES, MODALITY_NAMES, ORBS, SIGNS, TERMS, signOf, type ClassicalPlanet } from '../method';
import { findAspects, type Aspect } from '../core/astro/aspects';
import { planetCondition } from '../core/astro/condition';
import { computeTimeFacts, speedClass, timeFactsRange, type TimeFacts } from '../core/astro/timefacts';
import { diff180, unixMsFromJd } from '../core/astro/math';
import { naiveMsToWall, wallTimeAt } from '../core/time/zoned';
import { formatDate, formatTime } from '../core/time/format';
import { Wheel, WheelLegend } from './Wheel';
import { Glyph } from './Glyph';
import { useEffect as useEffect2, useRef, useState as useState2 } from 'preact/hooks';
import { describeAsThing, describePlanet, houseDescription, planetFacts, signDescription } from '../interpretation';
import { browserStore } from './ephemeris';
import { MAX_LABEL_LENGTH } from './saved-charts';
import { imageFileName, readChartSection, renderChartImage, shareOrDownload } from './share-image';
import { DISCLAIMER } from './disclaimer';

interface Props {
  moment: ChartMoment;
  settings: ChartSettings;
  onSettings: (s: ChartSettings) => void;
  onEdit: () => void;
  /** Карта уже есть среди сохранённых. */
  saved: boolean;
  saveError: boolean;
  onToggleSaved: () => void;
  label: string;
  onLabel: (text: string) => void;
  onHome: () => void;
}

type ShareState =
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'ready'; blob: Blob; name: string; title: string }
  | { kind: 'done'; text: string }
  | { kind: 'error'; text: string };

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; chart: Chart; facts: TimeFacts | null };

export function ChartView({ moment, settings, onSettings, onEdit, saved, saveError, onToggleSaved, label, onLabel, onHome }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const [share, setShare] = useState<ShareState>({ kind: 'idle' });
  useEffect(() => setShare({ kind: 'idle' }), [moment]);

  const finishShare = (r: Awaited<ReturnType<typeof shareOrDownload>>, blob: Blob, name: string, title: string) => {
    if (r === 'blocked') setShare({ kind: 'ready', blob, name, title });
    else if (r === 'downloaded') setShare({ kind: 'done', text: `Картинка карты скачана: ${name}.` });
    else setShare({ kind: 'idle' });
  };
  const shareImage = async () => {
    const section = sectionRef.current;
    const data = section && readChartSection(section);
    if (!data?.svg) return;
    setShare({ kind: 'busy' });
    try {
      const clean = label.replace(/\s+/g, ' ').trim();
      const blob = await renderChartImage(data.svg, {
        label: clean || undefined,
        checkLine: checkLine(moment),
        place: moment.placeName,
        facts: data.facts,
        aspects: data.aspects,
        disclaimer: DISCLAIMER,
      });
      const name = imageFileName(moment.local);
      const title = clean || 'Карта неба — Хорар';
      finishShare(await shareOrDownload(blob, name, title), blob, name, title);
    } catch (e) {
      setShare({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  };
  const sendReady = async () => {
    if (share.kind !== 'ready') return;
    const { blob, name, title } = share;
    finishShare(await shareOrDownload(blob, name, title), blob, name, title);
  };

  const [state, setState] = useState<State>({ kind: 'loading' });
  const [showSeparating, setShowSeparating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const jd = jdFromUnixMs(moment.utcMs);
    browserStore()
      .then(async (store) => {
        await store.ensure(jd);
        const chart = computeChart(moment, settings, store);
        // Станции, Луна до выхода из знака, часы — нужны соседние годы таблиц.
        let facts: TimeFacts | null = null;
        try {
          const [lo, hi] = store.range;
          const [a, b] = timeFactsRange(jd);
          await store.ensure(Math.max(lo, a), Math.min(hi - 1e-6, b));
          facts = computeTimeFacts(chart, store);
        } catch {
          facts = null;
        }
        if (!cancelled) setState({ kind: 'ok', chart, facts });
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
    <section class="chart" aria-labelledby="chart-title" ref={sectionRef}>
      <button type="button" class="link back-link" onClick={onHome}>← На главную</button>
      <div class="chart-head">
        <h2 id="chart-title">Карта</h2>
        <div class="chart-actions">
          <button
            type="button"
            class={`secondary small save-toggle${saved ? ' is-saved' : ''}`}
            aria-pressed={saved}
            title={saved ? 'Убрать из сохранённых' : 'Сохранить карту на этом устройстве'}
            onClick={onToggleSaved}
          >
            {saved ? '★ Сохранена' : '☆ Сохранить'}
          </button>
          <button type="button" class="secondary small" onClick={shareImage} disabled={state.kind !== 'ok' || share.kind === 'busy'}>
            {share.kind === 'busy' ? 'Готовлю…' : 'Поделиться'}
          </button>
          <button type="button" class="secondary small" onClick={onEdit}>Изменить ввод</button>
        </div>
      </div>
      <label class="field chart-label">
        <span class="label">Подпись{saved ? '' : ' (сохранится вместе с картой)'}</span>
        <input
          id="chart-label"
          type="text"
          maxLength={MAX_LABEL_LENGTH}
          placeholder="Короткая подпись для списка"
          value={label}
          onInput={(e) => onLabel((e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      {share.kind === 'ready' && (
        <p class="hint share-hint" role="status">
          Картинка готова. <button type="button" class="secondary small" onClick={sendReady}>Отправить картинку</button>
        </p>
      )}
      {share.kind === 'done' && <p class="hint share-hint" role="status">{share.text}</p>}
      {share.kind === 'error' && <p class="hint error" role="alert">{share.text}</p>}
      {saveError && <p class="hint error" role="alert">Не удалось сохранить карту: хранилище браузера недоступно или переполнено.</p>}
      <p class="check-line">{checkLine(moment)}</p>
      {moment.placeName && <p class="muted place">{moment.placeName}</p>}

      {state.kind === 'loading' && <p class="muted">Загрузка таблиц эфемерид…</p>}
      {state.kind === 'error' && <p class="hint error" role="alert">{state.message}</p>}
      {state.kind === 'ok' && (
        <>
          <ChartHeader chart={state.chart} moment={moment} />
          <ChartBody chart={state.chart} facts={state.facts} moment={moment} showSeparating={showSeparating} onToggle={() => setShowSeparating((v) => !v)} />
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

function ChartBody({ chart, facts, moment, showSeparating, onToggle }: { chart: Chart; facts: TimeFacts | null; moment: ChartMoment; showSeparating: boolean; onToggle: () => void }) {
  const local = localFormatter(moment);
  const all = findAspects(chart.objects);
  const shownAll = showSeparating ? all : all.filter((a) => a.phase !== 'separating');
  const separatingCount = all.filter((a) => a.phase === 'separating').length;
  const [selected, setSelected] = useState2<string | null>(null);
  const [full, setFull] = useState2(false);
  const aspects = selected ? shownAll.filter((a) => a.a === selected || a.b === selected) : shownAll;
  const select = (id: string) => setSelected((cur) => (cur === id ? null : id));
  const wheel = <Wheel chart={chart} aspects={aspects} selected={selected} onSelect={select} />;
  return (
    <>
      <div class="wheel-box">
        {wheel}
        <button type="button" class="wheel-expand" aria-label="Увеличить карту" title="Увеличить карту" onClick={() => setFull(true)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
      <p class="wheel-hint muted">
        {selected ? (
          <>
            Аспекты: {objectName(selected)}.{' '}
            <button type="button" class="link" onClick={() => setSelected(null)}>Показать все</button>
          </>
        ) : (
          'Нажмите на планету, чтобы оставить только её аспекты.'
        )}
      </p>
      <WheelLegend />
      <button type="button" class="secondary toggle" aria-pressed={showSeparating} onClick={onToggle}>
        {showSeparating ? 'Скрыть расходящиеся аспекты' : `Показать расходящиеся аспекты (${separatingCount})`}
      </button>
      {full && <FullWheel onClose={() => setFull(false)} selected={selected} onReset={() => setSelected(null)}>{wheel}</FullWheel>}

      <h3>Аспекты{selected ? ` — ${objectName(selected)}` : ''}</h3>
      <AspectList aspects={aspects} />

      <h3>Планеты</h3>
      <PlanetsTable chart={chart} facts={facts} local={local} />

      <h3>Луна</h3>
      <MoonSection chart={chart} facts={facts} local={local} />

      <h3>День и час</h3>
      <DayHour chart={chart} facts={facts} local={local} />

      <h3>Стихии и кресты</h3>
      <Balance chart={chart} />

      <details class="houses-details">
        <summary>Дома</summary>
        <HousesTable chart={chart} />
      </details>

      <details class="houses-details">
        <summary>Знаки</summary>
        <SignsReference />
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
                <span aria-hidden="true" class="glyph"><Glyph id={a.a} /></span> {objectName(a.a)}{' '}
                <span class={`asp-sym asp-${a.type}`} aria-hidden="true">{info.symbol}</span> {info.name}{' '}
                <span aria-hidden="true" class="glyph"><Glyph id={a.b} /></span> {objectName(a.b)}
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

function PlanetsTable({ chart, facts, local }: { chart: Chart; facts: TimeFacts | null; local: LocalFmt }) {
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
                <span class="row-name"><span aria-hidden="true" class="glyph"><Glyph id={o.id} /></span> {objectName(o.id)}</span>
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
                  <span>{motionText(o, facts, local)}</span>
                </div>
              )}
              {o.dignities && extraFacts(o, chart).length > 0 && (
                <div class="row-meta">
                  <span>{extraFacts(o, chart).join('; ')}</span>
                </div>
              )}
              {dig && (
                <div class="row-meta">
                  <span>{dig}{cond?.solar ? `; ${SOLAR[cond.solar]}` : ''}</span>
                </div>
              )}
              {o.dignities && <PlanetDescriptionBlock planet={o.id as ClassicalPlanet} chart={chart} facts={facts} />}
            </li>
          );
        })}
      </ul>
      <p class="hint muted">
        Скорость сравнивается со средней суточной: медленная — меньше 0,8 средней, быстрая — больше 1,2 (соглашение проекта). Станция — в пределах суток от момента разворота.
        {' '}Термы: {TERMS[chart.settings.terms].name}. Триплицитет: управитель по секте карты, водный — Марс (по Лилли). Орбисы — сумма полуорбисов по Лилли.
      </p>
    </div>
  );
}

const LEVEL: Record<string, string> = { strong: 'сильна', moderate: 'средняя', weak: 'слаба' };

function PlanetDescriptionBlock({ planet, chart, facts }: { planet: ClassicalPlanet; chart: Chart; facts: TimeFacts | null }) {
  const f = planetFacts(planet, chart, facts);
  const d = describePlanet(f);
  const t = describeAsThing(f);
  return (
    <details class="desc">
      <summary>Описание</summary>
      <div class="desc-body">
        <p>{d.sign}</p>
        <p>{d.house}</p>
        {d.essential.map((x) => <p key={x}>{x}</p>)}
        <h4>Состояние</h4>
        {d.accidental.map((x) => <p key={x}>{x}</p>)}
        <h4>Сила: по существу — {LEVEL[d.essentialLevel]}, по положению — {LEVEL[d.accidentalLevel]}</h4>
        {d.summary.map((x) => <p key={x}>{x}</p>)}
        <details class="desc desc-inner">
          <summary>Как вещь и место</summary>
          <div class="desc-body">
            <p>{t.object} {t.qualities}</p>
            <p>{t.form}</p>
            <ul>{t.place.map((x) => <li key={x}>{x}</li>)}</ul>
            <p>{t.height} {t.distance}</p>
            <p>{t.direction}</p>
            <p>{t.state}</p>
            {t.notes.map((x) => <p key={x}>{x}</p>)}
          </div>
        </details>
      </div>
    </details>
  );
}

function HouseDescriptionBlock({ house }: { house: number }) {
  const h = houseDescription(house);
  return (
    <details class="desc">
      <summary>Описание дома</summary>
      <div class="desc-body">
        <p>{h.summary}</p>
        <dl class="desc-list">
          <dt>Люди</dt><dd>{h.people}</dd>
          <dt>Дела</dt><dd>{h.matters}</dd>
          <dt>Вещи</dt><dd>{h.things}</dd>
          <dt>Места</dt><dd>{h.places}</dd>
          <dt>Тело</dt><dd>{h.body}</dd>
          <dt>Цвет</dt><dd>{h.colour}</dd>
          <dt>Соответствия</dt><dd>{h.natural}</dd>
        </dl>
      </div>
    </details>
  );
}

function SignsReference() {
  return (
    <ul class="rows" aria-label="Знаки">
      {SIGNS.map((s) => {
        const d = signDescription(s.sign);
        return (
          <li key={s.sign} class="row-item">
            <details class="desc">
              <summary>{s.name}</summary>
              <div class="desc-body">
                <p>{d.summary}</p>
                <dl class="desc-list">
                  <dt>Природа</dt><dd>{d.nature}</dd>
                  <dt>Род знака</dt><dd>{d.kind}</dd>
                  <dt>Форма и размер</dt><dd>{d.form}</dd>
                  <dt>Тело</dt><dd>{d.body}</dd>
                  <dt>Цвет</dt><dd>{d.colour}</dd>
                  <dt>Места</dt><dd>{d.places}</dd>
                  <dt>Направление</dt><dd>{d.direction[0].toUpperCase() + d.direction.slice(1)}</dd>
                </dl>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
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
            <HouseDescriptionBlock house={h.number} />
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

type LocalFmt = (jd: number, withYear?: boolean) => string;

/** Местное время карты для моментов в днях JD (по поясу места или ручному смещению). */
function localFormatter(moment: ChartMoment): LocalFmt {
  return (jd, withYear = false) => {
    const ms = unixMsFromJd(jd);
    const w = moment.timeZone ? wallTimeAt(ms, moment.timeZone) : naiveMsToWall(ms + moment.offsetSeconds * 1000);
    const d = formatDate(w);
    return `${withYear ? d : d.slice(0, 5)} ${formatTime({ ...w, second: 0 }, false)}`;
  };
}

const SPEED_CLASS: Record<string, string> = { slow: 'медленная', average: 'средняя', fast: 'быстрая' };

function motionText(o: ChartObject, facts: TimeFacts | null, local: LocalFmt): string {
  const st = facts?.stations[o.id as ClassicalPlanet];
  const motion = st?.stationary ? 'стационарный' : o.retrograde ? 'ретроградный' : 'прямой';
  const parts = [`${motion}, ${formatSpeed(o.speed!)} в сутки`];
  const sc = speedClass(o.id, o.speed!);
  if (sc) parts.push(`скорость ${SPEED_CLASS[sc.cls]} (${sc.ratio.toFixed(2).replace('.', ',')} средней)`);
  if (st?.nearest) {
    const when = st.nearest.jd < facts!.jd ? 'была' : 'будет';
    parts.push(`ближайшая станция ${st.nearest.kind === 'retrograde' ? 'перед попятным' : 'перед прямым'} движением ${when} ${local(st.nearest.jd, true)}`);
  }
  return parts.join('; ');
}

/** Восточность/западность и соединение с узлами (ТЗ 3.6). */
function extraFacts(o: ChartObject, chart: Chart): string[] {
  const out: string[] = [];
  const sun = chart.objects.find((x) => x.id === 'sun')!;
  if (o.id !== 'sun' && o.id !== 'moon') {
    out.push(diff180(o.lon - sun.lon) < 0 ? 'восточная (восходит до Солнца)' : 'западная (восходит после Солнца)');
  }
  for (const n of chart.objects.filter((x) => x.id.includes('node'))) {
    const d = Math.abs(diff180(o.lon - n.lon));
    if (d <= 5) out.push(`в соединении с узлом: ${objectName(n.id)}, ${dms(d, false)}`);
  }
  return out;
}

const ASPECT_NAME = (id: string) => ORBS.aspects.find((x) => x.id === id)!.name;

function MoonSection({ chart, facts, local }: { chart: Chart; facts: TimeFacts | null; local: LocalFmt }) {
  if (!facts) return <p class="muted">Не удалось рассчитать движение Луны.</p>;
  const m = facts.moon;
  const moon = chart.objects.find((o) => o.id === 'moon')!;
  const sign = signOf(moon.lon);
  const pct = Math.round(m.illumination * 100);
  return (
    <div class="facts">
      <p>
        {m.waxing ? 'Растущая' : 'Убывающая'} Луна, угол фазы {dms(m.phaseAngle, false)}, освещено {pct}% диска.
        {m.viaCombusta && ' Луна в «сожжённом пути» (15° Весов — 15° Скорпиона).'}
      </p>
      <p>
        Знак: {sign.name}, Луна в нём с {local(m.signIngress)} до {local(m.signEgress)}.
      </p>
      <p>
        Последний аспект в знаке: {m.last ? `${ASPECT_NAME(m.last.type)} — ${objectName(m.last.planet)}, ${local(m.last.jd)}` : 'в этом знаке ещё не было'}.
        {' '}Следующий: {m.next ? `${ASPECT_NAME(m.next.type)} — ${objectName(m.next.planet)}, ${local(m.next.jd)}` : 'нет до выхода из знака'}.
      </p>
      {m.voidOfCourse && (
        <p class="note-strong">
          Луна без курса: с {local(m.voidOfCourse.from)} до {local(m.voidOfCourse.to)} нет точных птолемеевых аспектов с семью планетами.
        </p>
      )}
      {m.events.length > 0 && (
        <ol class="moon-seq">
          {m.events.map((e) => (
            <li key={`${e.jd}`} class={e.jd <= chart.jdUt ? 'past' : ''}>
              <span class="mono">{local(e.jd)}</span>
              <span>
                <span class={`asp-sym asp-${e.type}`} aria-hidden="true">{ORBS.aspects.find((x) => x.id === e.type)!.symbol}</span> {ASPECT_NAME(e.type)} —{' '}
                <span class="glyph" aria-hidden="true"><Glyph id={e.planet} /></span> {objectName(e.planet)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const DAY_NAMES: Record<string, string> = {
  sun: 'Солнца', moon: 'Луны', mars: 'Марса', mercury: 'Меркурия', jupiter: 'Юпитера', venus: 'Венеры', saturn: 'Сатурна',
};

function DayHour({ chart, facts, local }: { chart: Chart; facts: TimeFacts | null; local: LocalFmt }) {
  const ascDeg = chart.angles.asc % 30;
  const ascRuler = SIGNS[Math.floor(chart.angles.asc / 30)].domicile;
  const h = facts?.hour;
  return (
    <div class="facts">
      {h ? (
        <>
          <p>
            День {DAY_NAMES[h.dayRuler]}, {h.isDay ? 'дневной' : 'ночной'} час {h.isDay ? h.hour : h.hour - 12} из 12 — час {DAY_NAMES[h.hourRuler]} ({local(h.hourStart)}–{local(h.hourEnd).slice(6)}).
          </p>
          <p class="muted">Восход {local(h.sunrise)}, закат {local(h.sunset)} (верхний край Солнца, рефракция 34′). Порядок халдейский.</p>
          {h.hourRuler === ascRuler && <p class="note-strong">Управитель часа — он же управитель Асцендента ({objectName(ascRuler)}).</p>}
        </>
      ) : (
        <p class="muted">Планетный час не определяется: в этот день Солнце не восходит или не заходит.</p>
      )}
      {ascDeg < 3 && <p>Ранний Асцендент: {dms(ascDeg, false)} знака (меньше 3°).</p>}
      {ascDeg > 27 && <p>Поздний Асцендент: {dms(ascDeg, false)} знака (больше 27°).</p>}
    </div>
  );
}

const ZOOMS = [1, 1.5, 2, 3];

/** Карта на весь экран: масштаб кнопками, прокрутка, щипок — средствами браузера. */
function FullWheel({ children, onClose, selected, onReset }: { children: preact.ComponentChildren; onClose: () => void; selected: string | null; onReset: () => void }) {
  const [zoom, setZoom] = useState2(0);
  const scroller = useRef<HTMLDivElement>(null);
  // После смены масштаба держим центр круга в середине экрана.
  useEffect2(() => {
    const el = scroller.current;
    if (el) el.scrollTo({ left: (el.scrollWidth - el.clientWidth) / 2, top: (el.scrollHeight - el.clientHeight) / 2 });
  }, [zoom]);
  useEffect2(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div class="wheel-full" role="dialog" aria-modal="true" aria-label="Карта крупно">
      <div class="wheel-full-bar">
        <button type="button" class="secondary small" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Уменьшить">−</button>
        <span class="mono">{Math.round(ZOOMS[zoom] * 100)}%</span>
        <button type="button" class="secondary small" onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Увеличить">+</button>
        {selected && <button type="button" class="secondary small" onClick={onReset}>Все аспекты</button>}
        <button type="button" class="secondary small close" onClick={onClose}>Закрыть</button>
      </div>
      <div class="wheel-full-scroll" ref={scroller}>
        <div class="wheel-full-inner" style={{ width: `calc(min(100vw, 100vh - 60px) * ${ZOOMS[zoom]})` }}>{children}</div>
      </div>
    </div>
  );
}
