import { it, vi, expect } from 'vitest';
import { trackOptionalEvent } from '../src/scripts/optionalMetrics';

it('does not interrupt a recommendation when the tracking script is blocked', async () => {
  vi.doMock('../src/scripts/analyticsAdapter', () => { throw new Error('client blocked request'); });
  expect(() => trackOptionalEvent('guide_offer_click', { city: 'Москва' })).not.toThrow();
  await vi.dynamicImportSettled();
  vi.doUnmock('../src/scripts/analyticsAdapter');
});

it('passes the original event and dimensions to the analytics adapter when available', async () => {
  const trackEvent = vi.fn();
  vi.doMock('../src/scripts/analyticsAdapter', () => ({ trackEvent }));
  const payload = { city: 'Москва', company: 'ВкусВилл' };
  trackOptionalEvent('vkusvill_lead_accepted', payload);
  await vi.dynamicImportSettled();
  expect(trackEvent).toHaveBeenCalledWith('vkusvill_lead_accepted', payload);
  vi.doUnmock('../src/scripts/analyticsAdapter');
});
