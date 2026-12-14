import { useState } from 'preact/hooks';
import { formatCoordinate } from '../core/geo/coords';
import { formatDate, formatOffset, formatTime } from '../core/time/format';
import type { SavedChart } from './saved-charts';

interface Props {
  charts: SavedChart[];
  onOpen: (c: SavedChart) => void;
  onDelete: (c: SavedChart) => void;
}

function savedOn(ms: number): string {
  const d = new Date(ms);
  return formatDate({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() });
}

/** Список сохранённых карт под формой ввода. */
export function SavedCharts({ charts, onOpen, onDelete }: Props) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (!charts.length) return null;

  return (
    <section class="saved" aria-labelledby="saved-title">
      <h2 id="saved-title">Сохранённые карты</h2>
      <ul class="saved-list">
        {charts.map((c) => {
          const m = c.moment;
          const when = `${formatDate(m.local)} ${formatTime(m.local, m.local.second !== 0)} (${formatOffset(m.offsetSeconds)})`;
          const where = m.placeName || `${formatCoordinate(m.latitude, 'lat')} ${formatCoordinate(m.longitude, 'lon')}`;
          const confirming = confirmId === c.id;
          return (
            <li key={c.id} class="saved-item">
              <button type="button" class="saved-open" onClick={() => onOpen(c)}>
                <span class="saved-when">{when}</span>
                <span class="saved-where">{where}</span>
                <span class="saved-meta">сохранена {savedOn(c.savedAt)}</span>
              </button>
              {confirming ? (
                <span class="saved-confirm">
                  <button type="button" class="secondary small danger" onClick={() => { setConfirmId(null); onDelete(c); }}>Удалить</button>
                  <button type="button" class="secondary small" onClick={() => setConfirmId(null)}>Отмена</button>
                </span>
              ) : (
                <button type="button" class="secondary small" aria-label={`Удалить карту ${when}`} onClick={() => setConfirmId(c.id)}>Удалить</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
