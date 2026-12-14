/**
 * Картинка карты для «Поделиться»: подпись, момент и место, основные данные,
 * круг карты (как он показан на экране) и список аспектов. PNG через canvas.
 */

const WIDTH = 1080;
const PAD = 56;
const INNER = WIDTH - PAD * 2;

/** Свойства, которые переносятся из CSS в атрибуты копии SVG. */
const SVG_PROPS = [
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'fill-opacity', 'stroke-opacity',
  'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'visibility', 'display',
];

/** Копия SVG со стилями, вписанными в атрибуты (CSS страницы в картинку не попадает). */
export function inlineSvg(svg: SVGSVGElement, width: number, height: number): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const dst = [clone, ...Array.from(clone.querySelectorAll('*'))];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const out = dst[i] as SVGElement;
    const style = SVG_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
    out.setAttribute('style', style);
    out.removeAttribute('class');
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  return new XMLSerializer().serializeToString(clone);
}

function loadImage(svgText: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось нарисовать круг карты.'));
    };
    img.src = url;
  });
}

/** Разбивка текста на строки по ширине. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > width) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

export interface ShareContent {
  label?: string;
  checkLine: string;
  place?: string;
  facts: [string, string][];
  aspects: { name: string; meta: string }[];
  disclaimer: string;
}

/** Данные для картинки с экрана карты. */
export function readChartSection(section: HTMLElement): { svg: SVGSVGElement | null; facts: [string, string][]; aspects: { name: string; meta: string }[] } {
  const svg = section.querySelector<SVGSVGElement>('.wheel-box svg.wheel');
  const facts = Array.from(section.querySelectorAll('.chart-header > div')).map(
    (d) => [d.querySelector('dt')?.textContent ?? '', d.querySelector('dd')?.textContent ?? ''] as [string, string],
  ).filter(([k]) => k !== 'Эфемериды');
  const aspects = Array.from(section.querySelectorAll('ul[aria-label="Аспекты"] > li')).map((li) => {
    const nameEl = li.querySelector('.row-name')?.cloneNode(true) as HTMLElement | undefined;
    nameEl?.querySelectorAll('.glyph').forEach((g) => g.remove());
    const name = (nameEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const meta = Array.from(li.querySelectorAll('.row-meta > span')).map((s) => s.textContent?.trim()).filter(Boolean).join(' · ');
    return { name, meta };
  });
  return { svg, facts, aspects };
}

export async function renderChartImage(svg: SVGSVGElement, c: ShareContent): Promise<Blob> {
  const page = getComputedStyle(document.documentElement);
  const color = (v: string, d: string) => page.getPropertyValue(v).trim() || d;
  const bg = color('--surface', '#ffffff');
  const text = color('--text', '#1c1d1f');
  const muted = color('--muted', '#5d6066');
  const border = color('--border', '#c9ccd1');
  const sans = color('--sans', 'system-ui, sans-serif');
  const mono = color('--mono', 'monospace');

  const vb = svg.viewBox.baseVal;
  const wheelH = vb && vb.width ? Math.round((INNER * vb.height) / vb.width) : INNER;
  const wheel = await loadImage(inlineSvg(svg, INNER, wheelH));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Браузер не умеет рисовать картинки.');

  // Сначала раскладка (нужна высота), потом рисование.
  type Op = { font: string; color: string; text: string; x: number; y: number; align?: CanvasTextAlign };
  const ops: Op[] = [];
  let y = PAD;
  const block = (font: string, col: string, s: string, lineH: number, gapAfter: number) => {
    ctx.font = font;
    for (const l of wrap(ctx, s, INNER)) {
      y += lineH;
      ops.push({ font, color: col, text: l, x: PAD, y });
    }
    y += gapAfter;
  };
  if (c.label) block(`700 46px ${sans}`, text, c.label, 56, 12);
  block(`500 30px ${mono}`, text, c.checkLine, 40, 4);
  if (c.place) block(`30px ${sans}`, muted, c.place, 40, 0);
  y += 16;
  for (const [k, v] of c.facts) {
    y += 40;
    ops.push({ font: `28px ${sans}`, color: muted, text: k, x: PAD, y });
    ops.push({ font: `28px ${mono}`, color: text, text: v, x: PAD + 260, y });
  }
  y += 24;
  const wheelY = y;
  y += wheelH + 24;
  if (c.aspects.length) {
    block(`700 32px ${sans}`, text, 'Аспекты', 42, 4);
    for (const a of c.aspects) {
      block(`28px ${sans}`, text, a.name, 38, 0);
      block(`24px ${sans}`, muted, a.meta, 32, 10);
    }
  }
  y += 16;
  const lineY = y;
  y += 12;
  block(`600 26px ${sans}`, text, 'Хорар — карта неба на момент и место', 36, 0);
  block(`24px ${sans}`, muted, c.disclaimer, 32, 0);
  y += PAD;

  const scale = 1;
  canvas.width = WIDTH * scale;
  canvas.height = Math.ceil(y * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, y);
  ctx.drawImage(wheel, PAD, wheelY, INNER, wheelH);
  ctx.fillStyle = border;
  ctx.fillRect(PAD, lineY, INNER, 2);
  ctx.textBaseline = 'alphabetic';
  for (const op of ops) {
    ctx.font = op.font;
    ctx.fillStyle = op.color;
    ctx.textAlign = op.align ?? 'left';
    ctx.fillText(op.text, op.x, op.y);
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Не удалось сохранить картинку.'))), 'image/png'),
  );
}

export function imageFileName(local: { year: number; month: number; day: number; hour: number; minute: number }): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `horar-${local.year}-${p(local.month)}-${p(local.day)}-${p(local.hour)}${p(local.minute)}.png`;
}

/** Системное меню «Поделиться» с файлом; если его нет — скачивание. */
export async function shareOrDownload(blob: Blob, name: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'blocked'> {
  const file = new File([blob], name, { type: blob.type });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Safari требует нажатия прямо перед вызовом: картинка готова, нужно нажать ещё раз.
      if (e instanceof DOMException && e.name === 'NotAllowedError') return 'blocked';
      // иначе — скачивание
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}
