import { describe, expect, it } from 'vitest';
import { TEMPLATE_IDS, supportedTemplates, templatesFileSchema } from '../src/index.js';
import { loadTemplates } from '../src/fixtures.js';

describe('android-tv/contract/templates.json (C6)', () => {
  const templates = loadTemplates();

  const queueLayouts = [
    'featured_side',
    'featured_top',
    'queues_board',
    'queues_only',
    'single_queue',
  ];
  const videoLayouts = ['featured_video', 'queues_video', 'video_strip'];

  it('lists only templates the app draws: the queue layouts from 1013, the video layouts from 1014', () => {
    expect(templates.map((t) => t.id).sort()).toEqual([...queueLayouts, ...videoLayouts].sort());
    for (const t of templates) {
      expect(TEMPLATE_IDS).toContain(t.id);
      expect(t.zones).toEqual(['queues']);
      expect(t.minVersionCode).toBe(videoLayouts.includes(t.id) ? 1014 : 1013);
    }
  });

  it('leaves the media templates out until the app draws them', () => {
    const listed = templates.map((t) => t.id as string);
    for (const id of ['queues_media', 'fullscreen_media', 'media_ticker_clock']) {
      expect(TEMPLATE_IDS).toContain(id);
      expect(listed).not.toContain(id);
    }
  });

  it('filters by appVersionCode', () => {
    expect(supportedTemplates(templates, 1012)).toEqual([]);
    expect(supportedTemplates(templates, 1013).map((t) => t.id)).toEqual(
      templates.map((t) => t.id).filter((id) => queueLayouts.includes(id)),
    );
    expect(supportedTemplates(templates, 1014)).toEqual(templates);
  });

  it('rejects duplicates, unknown ids and unknown zones', () => {
    expect(templatesFileSchema.safeParse([...templates, templates[0]]).success).toBe(false);
    expect(
      templatesFileSchema.safeParse([{ id: 'weather', minVersionCode: 1, zones: ['media'] }])
        .success,
    ).toBe(false);
    expect(
      templatesFileSchema.safeParse([{ id: 'queues_only', minVersionCode: 1, zones: ['map'] }])
        .success,
    ).toBe(false);
  });
});
