import { useRef, useState } from 'preact/hooks';
import { exportArchive, importArchive, momentFromRecord, type SavedChart } from '../core/archive/archive';
import { formatDate, formatTime } from '../core/time/format';

interface Props {
  charts: SavedChart[];
  onChange: (list: SavedChart[]) => void;
  onOpen: (c: SavedChart) => void;
  onClose: () => void;
}

export const momentLine = (c: SavedChart) => {
  const m = momentFromRecord(c);
  return `${formatDate(m.local)} ${formatTime(m.local)}`;
};

/** Сохранить файл: на телефоне — через меню «Поделиться», иначе — загрузкой. */
async function saveFile(name: string, text: string) {
  const file = new File([text], name, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
    try {
      await nav.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ArchiveView({ charts, onChange, onOpen, onClose }: Props) {
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sorted = [...charts].sort((a, b) => b.savedAt - a.savedAt);

  const doExport = () => {
    const day = new Date().toISOString().slice(0, 10);
    void saveFile(`horar-archive-${day}.json`, exportArchive(charts));
  };

  const doImport = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    const r = importArchive(await f.text(), charts);
    if (!r.ok) {
      setMessage({ text: r.message, error: true });
      return;
    }
    onChange(r.charts);
    const parts = [`Добавлено карт: ${r.added}`];
    if (r.skipped) parts.push(`уже были в архиве: ${r.skipped}`);
    if (r.invalid) parts.push(`с ошибками, пропущено: ${r.invalid}`);
    setMessage({ text: parts.join(', ') + '.' });
  };

  const remove = (id: string) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    onChange(charts.filter((c) => c.id !== id));
    setConfirmId(null);
  };

  return (
    <section class="chart archive" aria-labelledby="archive-title">
      <div class="chart-head">
        <h2 id="archive-title">Архив карт</h2>
        <button type="button" class="secondary small" onClick={onClose}>Назад</button>
      </div>
      <p class="muted archive-note">Карты хранятся только на этом устройстве. Чтобы перенести их или сохранить копию, выгрузите архив в файл.</p>
      <div class="archive-actions">
        <button type="button" class="secondary" onClick={doExport} disabled={!charts.length}>Выгрузить архив</button>
        <button type="button" class="secondary" onClick={() => fileInput.current?.click()}>Загрузить из файла</button>
        <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={doImport} />
      </div>
      {message && <p class={`hint ${message.error ? 'error' : ''}`} role="status">{message.text}</p>}
      {sorted.length === 0 ? (
        <p class="muted">Сохранённых карт пока нет. Постройте карту и нажмите «Сохранить».</p>
      ) : (
        <ul class="rows" aria-label="Сохранённые карты">
          {sorted.map((c) => (
            <li key={c.id} class="row-item archive-item">
              <button type="button" class="archive-open" onClick={() => onOpen(c)}>
                <span class="row-name">{c.name}</span>
                <span class="row-meta">
                  <span class="mono">{momentLine(c)}</span>
                  {c.placeName && c.placeName !== c.name && <span>{c.placeName}</span>}
                </span>
              </button>
              <button type="button" class={`secondary small ${confirmId === c.id ? 'danger' : ''}`} onClick={() => remove(c.id)} onBlur={() => setConfirmId(null)}>
                {confirmId === c.id ? 'Точно удалить?' : 'Удалить'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
