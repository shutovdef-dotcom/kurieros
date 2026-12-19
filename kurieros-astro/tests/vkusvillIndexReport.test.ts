import { it, expect } from 'vitest';
import { googlePageState, yandexSearchableUrls } from '../src/utils/vkusvillIndexReport';

const url = 'https://kurerok.ru/companies/vkusvill/';

it('counts only a matching Google canonical with a valid index verdict', () => {
  expect(googlePageState(url, { verdict: 'PASS', googleCanonical: url })).toBe('indexed');
  expect(googlePageState(url, { verdict: 'PASS', googleCanonical: url + 'other/' })).toBe('different_canonical');
  expect(googlePageState(url, { verdict: 'PASS' })).toBe('unknown');
  expect(googlePageState(url, { verdict: 'NEUTRAL' })).toBe('not_confirmed');
  expect(googlePageState(url)).toBe('unknown');
});

it('ignores downloaded, ambiguous and unrelated Webmaster rows', () => {
  const input = [
    '"URL";"Status"', `"${url}";"SEARCHABLE"`, `${url}\tSEARCHABLE`,
    `${url}a/;DOWNLOADED_2XX`, `${url}b/;NOT_SEARCHABLE`, `${url}c/;${url}d/;SEARCHABLE`,
    'https://example.org/;SEARCHABLE',
  ];
  expect([...yandexSearchableUrls(input.join('\r\n'))]).toEqual([url]);
  expect(() => yandexSearchableUrls('unavailable')).toThrow();
});
