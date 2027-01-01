import type { TemplateId } from '@qms/contract';
import { type QueueRow, argbToHex, contrastText } from '../data/queues';
import { Glyph } from './Glyph';

function Tile({ q, big }: { q: QueueRow; big?: boolean }) {
  const background = argbToHex(q.backgroundColor);
  return (
    <div
      style={{
        background,
        color: contrastText(background),
        borderRadius: 4,
        padding: 4,
        fontSize: big ? 16 : 9,
        fontWeight: 700,
        display: 'grid',
        placeItems: 'center',
        textAlign: 'center',
        overflow: 'hidden',
        minWidth: 0,
        minHeight: 0,
      }}
    >
      <span>
        <Glyph codePoint={q.icon} /> {q.name}
      </span>
    </div>
  );
}

function Row({ q }: { q: QueueRow }) {
  const background = argbToHex(q.backgroundColor);
  return (
    <div
      style={{
        background,
        color: contrastText(background),
        borderRadius: 3,
        padding: '2px 5px',
        fontSize: 8,
        fontWeight: 700,
        display: 'flex',
        justifyContent: 'space-between',
        gap: 4,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
      }}
    >
      <span>
        <Glyph codePoint={q.icon} /> {q.name}
      </span>
      <span>{q.number}</span>
    </div>
  );
}

const PER_PAGE = {
  queues_only: 24,
  queues_board: 24,
  featured_side: 8,
  featured_top: 6,
  queues_video: 12,
  video_strip: 6,
} as const;

/** Stands for the video area, which the TV fills with the spotlight queue's own video. */
function VideoArea() {
  return (
    <div
      data-testid="layout-preview-video"
      style={{
        background: '#343A40',
        color: '#fff',
        borderRadius: 4,
        display: 'grid',
        placeItems: 'center',
        fontSize: 10,
        fontWeight: 700,
        minWidth: 0,
        minHeight: 0,
      }}
    >
      ▶ Video
    </div>
  );
}

/**
 * A 16:9 sketch of a layout with the account's own queues, in the TVs' order. It shows the first
 * page only: the TV turns pages when there are more queues than a page holds.
 * `spotlight` is the queue the featured layouts put first; `others` are all the rest.
 */
export function LayoutPreview({
  template,
  queues,
  spotlight,
}: {
  template: TemplateId;
  queues: readonly QueueRow[];
  spotlight: QueueRow | undefined;
}) {
  const others = queues.filter((q) => q.id !== spotlight?.id);
  const frame = {
    aspectRatio: '16 / 9',
    background: '#000',
    borderRadius: 6,
    padding: '5%',
    display: 'grid',
    gap: 4,
    width: '100%',
  } as const;

  if (template === 'queues_only' || template === 'queues_board') {
    const shown = queues.slice(0, PER_PAGE[template]);
    if (template === 'queues_board') {
      const cols = shown.length > 6 ? 2 : 1;
      return (
        <div
          data-testid="layout-preview"
          style={{ ...frame, gridTemplateColumns: `repeat(${cols}, 1fr)`, alignContent: 'center' }}
        >
          {shown.map((q) => (
            <Row key={q.id} q={q} />
          ))}
        </div>
      );
    }
    const cols = Math.min(6, Math.ceil(Math.sqrt(shown.length * (16 / 9))));
    return (
      <div
        data-testid="layout-preview"
        style={{ ...frame, gridTemplateColumns: `repeat(${Math.max(cols, 1)}, 1fr)` }}
      >
        {shown.map((q) => (
          <Tile key={q.id} q={q} />
        ))}
      </div>
    );
  }

  if (template === 'queues_video') {
    return (
      <div data-testid="layout-preview" style={{ ...frame, gridTemplateColumns: '1fr 3fr' }}>
        <div style={{ display: 'grid', gap: 3, alignContent: 'center' }}>
          {queues.slice(0, PER_PAGE.queues_video).map((q) => (
            <Row key={q.id} q={q} />
          ))}
        </div>
        <VideoArea />
      </div>
    );
  }
  if (template === 'video_strip') {
    const shown = queues.slice(0, PER_PAGE.video_strip);
    return (
      <div data-testid="layout-preview" style={{ ...frame, gridTemplateRows: '78fr 22fr' }}>
        <VideoArea />
        <div
          style={{
            display: 'grid',
            gap: 3,
            gridTemplateColumns: `repeat(${Math.max(shown.length, 1)}, 1fr)`,
          }}
        >
          {shown.map((q) => (
            <Tile key={q.id} q={q} />
          ))}
        </div>
      </div>
    );
  }

  if (!spotlight) return <div data-testid="layout-preview" style={frame} />;
  if (template === 'featured_video') {
    return (
      <div data-testid="layout-preview" style={{ ...frame, gridTemplateColumns: '36fr 64fr' }}>
        <Tile q={spotlight} big />
        <VideoArea />
      </div>
    );
  }
  if (template === 'single_queue' || others.length === 0) {
    return (
      <div data-testid="layout-preview" style={frame}>
        <Tile q={spotlight} big />
      </div>
    );
  }
  if (template === 'featured_side') {
    return (
      <div data-testid="layout-preview" style={{ ...frame, gridTemplateColumns: '64fr 36fr' }}>
        <Tile q={spotlight} big />
        <div style={{ display: 'grid', gap: 3, alignContent: 'center' }}>
          {others.slice(0, PER_PAGE.featured_side).map((q) => (
            <Row key={q.id} q={q} />
          ))}
        </div>
      </div>
    );
  }
  const below = others.slice(0, PER_PAGE.featured_top);
  return (
    <div data-testid="layout-preview" style={{ ...frame, gridTemplateRows: '64fr 36fr' }}>
      <Tile q={spotlight} big />
      <div style={{ display: 'grid', gap: 3, gridTemplateColumns: `repeat(${below.length}, 1fr)` }}>
        {below.map((q) => (
          <Tile key={q.id} q={q} />
        ))}
      </div>
    </div>
  );
}
