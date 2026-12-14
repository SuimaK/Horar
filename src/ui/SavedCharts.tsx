import { useRef, useState } from 'preact/hooks';
import { formatCoordinate } from '../core/geo/coords';
import { formatDate, formatOffset, formatTime } from '../core/time/format';
import { exportCharts, exportFileName, importCharts, type SavedChart } from './saved-charts';

interface Props {
  charts: SavedChart[];
  onOpen: (c: SavedChart) => void;
  onDelete: (c: SavedChart) => void;
  onImported: () => void;
}

function savedOn(ms: number): string {
  const d = new Date(ms);
  return formatDate({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() });
}

function cards(n: number): string {
  const m10 = n % 10, m100 = n % 100;
  const w = m10 === 1 && m100 !== 11 ? 'карта' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'карты' : 'карт';
  return `${n} ${w}`;
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Список сохранённых карт под формой ввода, выгрузка и импорт. */
export function SavedCharts({ charts, onOpen, onDelete, onImported }: Props) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const r = importCharts(await file.text());
      const parts = [`Добавлено: ${cards(r.added)}.`];
      if (r.duplicates) parts.push(`Уже были сохранены: ${cards(r.duplicates)}.`);
      if (r.invalid) parts.push(`Не прошли проверку ввода: ${cards(r.invalid)}.`);
      setStatus({ error: false, text: parts.join(' ') });
      onImported();
    } catch (err) {
      setStatus({ error: true, text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <section class="saved" aria-labelledby="saved-title">
      <div class="saved-head">
        <h2 id="saved-title">Сохранённые карты</h2>
        <div class="saved-tools">
          {charts.length > 0 && (
            <button type="button" class="secondary small" onClick={() => download(exportCharts(charts), exportFileName())}>
              Выгрузить в файл
            </button>
          )}
          <button type="button" class="secondary small" onClick={() => fileInput.current?.click()}>Загрузить из файла</button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
        </div>
      </div>
      {status && <p class={`hint ${status.error ? 'error' : 'ok'}`} role="status">{status.text}</p>}
      {charts.length === 0 && <p class="muted saved-empty">Пока нет сохранённых карт. Сохранить карту можно кнопкой «☆ Сохранить» над ней.</p>}
      <ul class="saved-list">
        {charts.map((c) => {
          const m = c.moment;
          const when = `${formatDate(m.local)} ${formatTime(m.local, m.local.second !== 0)} (${formatOffset(m.offsetSeconds)})`;
          const where = m.placeName || `${formatCoordinate(m.latitude, 'lat')} ${formatCoordinate(m.longitude, 'lon')}`;
          const confirming = confirmId === c.id;
          return (
            <li key={c.id} class="saved-item">
              <button type="button" class="saved-open" onClick={() => onOpen(c)}>
                {c.label && <span class="saved-label">{c.label}</span>}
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
                <button type="button" class="secondary small" aria-label={`Удалить карту ${c.label ?? when}`} onClick={() => setConfirmId(c.id)}>Удалить</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
