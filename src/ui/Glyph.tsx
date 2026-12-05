import { objectSymbol } from '../core/format/astro';

/** Плутон: круг над полумесяцем над крестом (знак ♇ в шрифтах выглядит как монограмма PL). */
export const PLUTO_PATH = 'M6 7.5A6 6 0 0 0 18 7.5M12 13.5V22M8 18H16';

/** Значок планеты для текста; Плутон рисуется отдельно. */
export function Glyph({ id }: { id: string }) {
  if (id === 'pluto') {
    return (
      <svg class="glyph-svg" viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
        <circle cx="12" cy="5.6" r="2.6" fill="none" stroke="currentColor" stroke-width="2" />
        <path d={PLUTO_PATH} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    );
  }
  return <>{objectSymbol(id)}</>;
}
