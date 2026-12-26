import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { KUPER_PACKER_APPLY, SAMOKAT_APPLY, YANDEX_EDA_APPLY } from '../src/data/partnerLinks';
import { EDITORIAL_RELEASES, editorialSchema } from '../src/utils/editorial';
import { brandKeys, comparisonPair, journalBrands, linkAttributes } from '../src/utils/journalBrands';
import { linkMentions } from '../src/utils/journalMentions';

describe('Courier journal comparisons', () => {
  it('publishes exactly one sourced comparison for every unordered pair', () => {
    const expected = new Set(brandKeys.flatMap((a, i) =>
      brandKeys.slice(i + 1).map(b => [a,b].sort().join(':'))));
    expect(expected.size).toBe(55);
    for (const {slug} of EDITORIAL_RELEASES) {
      const file = readFileSync('src/content/editorial/' + slug + '.md', 'utf8');
      const data = editorialSchema.parse(parse(file.split('---\n')[1]));
      if (data.category !== 'Сравнение') continue;
      const companies = data.company.split(' и ');
      const pair = comparisonPair(companies);
      expect(pair, slug).not.toBeNull();
      expect(comparisonPair(companies.toReversed())?.sort()).toEqual(pair?.sort());
      expect(expected.delete(pair!.sort().join(':')), slug).toBe(true);
      expect(new Set(data.sources.map(s => s.url)).size, slug).toBeGreaterThanOrEqual(2);
      expect(file.match(/^## /gm)?.length, slug).toBeGreaterThanOrEqual(3);
    }
    expect([...expected]).toEqual([]);
    expect(comparisonPair(['Купер', 'Купер'])).toBeNull();
    expect(comparisonPair(['ВкусВилл'])).toBeNull();
    expect(comparisonPair(['Купер', 'Неизвестный'])).toBeNull();
  });

  it('matches inflections, preserves text and disambiguates similar services', () => {
    const sentence = 'У ВкусВилла, в Яндекс Еде, Лавке и Доставке, у Купера, Самоката, Магнита, Достависты, X5, Ozon fresh и Ozon.';
    const result = linkMentions(sentence, ['Яндекс Доставка']);
    expect(result.replace(/<[^>]+>/g, '')).toEqual(sentence);
    expect([...result.matchAll(/data-journal-brand="([^"]+)"/g)].map(m => m[1]).sort()).toEqual([...brandKeys].sort());
    expect(linkMentions('Доставка по городу.', ['Яндекс Доставка'])).toBe('Доставка по городу.');
    const plain = 'На самокате. Яндекс Про. Еда. Ozon Банка. Магнит Плюс. Доставка по городу.';
    expect(linkMentions(plain)).toBe(plain);
  });

  it('preserves actual sources and interactive controls, with no nested links', () => {
    const original = '<a href="/reference">ВкусВилл</a><button>Ozon</button><code>Купер</code><script>Самокат</script>';
    expect(linkMentions(original)).toBe(original);
    const html = linkMentions('<strong>Купер</strong> &amp; Яндекс Еда');
    expect(linkMentions(html)).toBe(html);
    expect(html).toContain('&amp;');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(linkMentions('<div data-picker-role>Купер</div>')).toContain(KUPER_PACKER_APPLY.replaceAll('&','&amp;'));
    expect(linkMentions('<div data-picker-role>Купер</div>')).not.toContain('aria-haspopup');
  });

  it('uses the correct sponsored routes and active official hiring pages', () => {
    expect(linkAttributes('samokat').href).toBe(SAMOKAT_APPLY);
    expect(linkAttributes('yandex-eda').href).toBe(YANDEX_EDA_APPLY);
    for (const brand of brandKeys) {
      const attrs = linkAttributes(brand);
      expect(attrs['data-brand-name']).toBe(journalBrands[brand].name);
      if (attrs['data-brand-mode'] === 'partner') expect('rel' in attrs ? attrs.rel : '').toContain('sponsored');
      if (attrs['data-brand-mode'] === 'form') expect(attrs.href).toMatch(/^\/companies\/[^/]+\/$/);
      if (attrs['data-brand-mode'] === 'official') expect(attrs.href).toMatch(/^https:\/\/(lavka\.yandex\.ru|dostavka\.yandex\.ru|x5staff\.ru|couriers\.magnit\.ru|dostavista\.ru)\//);
    }
  });

  it('pairs each value with its own heading in narrow layouts', () => {
    const source = '<table><thead><tr><th>Тема</th><th>Купер</th></tr></thead><tbody><tr><td>Город</td><td>Москва</td></tr></tbody></table>';
    const html = linkMentions(source);
    expect(html).toContain('<td><span class="column-label">Тема</span>Город</td>');
    expect(html).toContain('>Купер</a></span>Москва</td>');
  });
});
