import { describe, expect, it } from 'vitest';
import { getItemsByTopic, getSourceById, knowledgeBaseData, TOPIC_META } from '../src/utils/knowledge';
import { buildSafeAnalyticsPayload } from '../src/scripts/analyticsAdapter';

describe('reviewed guides', () => {
  it('resolves dated evidence, cross-links and deep links', () => {
    const ids = knowledgeBaseData.items.map(row => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    const slugs = Object.values(TOPIC_META).map(meta => meta.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const [topic, meta] of Object.entries(knowledgeBaseData.reviewedTopics)) {
      const items = getItemsByTopic(topic);
      expect(items.length).toBeGreaterThan(1);
      expect(meta.related).not.toContain(topic);
      for (const target of meta.related) expect(TOPIC_META[target]).toBeDefined();
      for (const row of items) {
        expect(row.facts.length).toBeGreaterThan(0);
        if (row.readMore) expect(TOPIC_META[row.readMore]).toBeDefined();
        for (const fact of row.facts) {
          const source = getSourceById(fact.source_id);
          expect(source?.verified_at).toMatch(/^20\d\d-\d\d-\d\d$/);
          expect(source?.url).toMatch(/^https:\/\//);
        }
      }
    }
  });

  it('preserves fines anchors and distinguishes employer and city rules', () => {
    const fines = getItemsByTopic('штрафы');
    expect(fines.map(q => q.id)).toEqual(expect.arrayContaining(['fines-kuper', 'fines-yandex-eda']));
    expect(fines[0].answer_short).toContain('нет штрафов');
    expect(JSON.stringify(fines)).not.toMatch(/40 ₽|10.15 мин/);
    expect(getItemsByTopic('еда-слот').every(item => item.geo_scope.join() === 'msk')).toBe(true);
    expect(TOPIC_META['штрафы'].slug).toBe('shtrafy');
  });

  it('keeps form fields out of both recommendation events and form acceptance', () => {
    const payload = {
      article_path: '/guide/shtrafy/', destination_path: '/v/example/', recommendation_type: 'vkusvill',
      city: 'Москва', phone: 'secret', name: 'secret', inn: 'secret', pointId: 'secret',
    };
    for (const event of ['guide_offer_view', 'guide_offer_click', 'vkusvill_lead_accepted'] as const) {
      const safe = buildSafeAnalyticsPayload(event, payload);
      expect(JSON.stringify(safe)).not.toContain('secret');
      expect(safe.city).toBe('Москва');
      if (event === 'vkusvill_lead_accepted') expect(safe.article_path).toBeUndefined();
      else expect(safe.article_path).toBe('/guide/shtrafy/');
    }
  });
});
