import type { AnalyticsEventName, AnalyticsPayload } from './analyticsAdapter';

// Article recommendations and the application dialog must still work when
// the browser blocks the tracking module itself, even before init runs.
export function trackOptionalEvent(name: AnalyticsEventName, payload: AnalyticsPayload) {
  void import('./analyticsAdapter')
    .then(({ trackEvent }) => trackEvent(name, payload))
    .catch(() => { /* An unavailable tracker must not interrupt the user. */ });
}
