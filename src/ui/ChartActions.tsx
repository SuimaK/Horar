import { useState } from 'preact/hooks';
import { shareHash, type SavedChart } from '../core/archive/archive';
import type { ChartMoment } from '../core/input/chart-input';

interface Props {
  moment: ChartMoment;
  saved: SavedChart | null;
  onSave: (name: string) => boolean;
}

export function shareUrl(moment: ChartMoment, name?: string): string {
  const { origin, pathname, search } = window.location;
  return origin + pathname + search + shareHash({ ...moment, name });
}

/** Сохранить в архив и поделиться ссылкой. */
export function ChartActions({ moment, saved, onSave }: Props) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const save = (e: Event) => {
    e.preventDefault();
    if (onSave(name)) {
      setNaming(false);
      setNote(null);
    } else setNote('Не удалось сохранить: хранилище браузера недоступно или заполнено.');
  };

  const share = async () => {
    const url = shareUrl(moment, saved?.name);
    const title = saved?.name ?? moment.placeName ?? 'Карта';
    if (navigator.share) {
      try {
        await navigator.share({ title: `Хорар: ${title}`, url });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote('Ссылка скопирована.');
    } catch {
      window.prompt('Ссылка на карту:', url);
    }
  };

  return (
    <div class="chart-actions">
      {saved ? (
        <span class="saved-badge">✓ Сохранено: {saved.name}</span>
      ) : naming ? (
        <form class="save-form" onSubmit={save}>
          <input
            type="text"
            value={name}
            placeholder={moment.placeName || 'Название'}
            maxLength={120}
            aria-label="Название карты"
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
          />
          <button type="submit" class="primary small">Сохранить</button>
          <button type="button" class="secondary small" onClick={() => setNaming(false)}>Отмена</button>
        </form>
      ) : (
        <button type="button" class="primary small" onClick={() => setNaming(true)}>Сохранить</button>
      )}
      {!naming && <button type="button" class="secondary small" onClick={share}>Поделиться</button>}
      {note && <p class="hint muted" role="status">{note}</p>}
    </div>
  );
}
