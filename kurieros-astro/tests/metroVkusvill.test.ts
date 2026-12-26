import { describe, expect, it } from 'vitest';
import evidence from '../src/data/vkusvill-metro-evidence.json';
import { getMetroStationBySlug, metroStations, partitionMetroOffersForStation } from '../src/utils/metroStations';
import { getMetroVkusvillPoints, matchMetroPoint } from '../src/utils/metroVkusvill';
import { getCityInventory } from '../src/utils/cityListingInventory';
import { pointHref } from '../src/utils/vkusvillLocations';

describe('metro referral point evidence', () => {
  it('only links confirmed addresses, documents the two sources and separates city-level vacancies', () => {
    expect(evidence.programUrl).toBe('https://vkusvill-courier-programs.website.yandexcloud.net/');
    expect(evidence.stationsUrl).toBe('https://api.hh.ru/metro');
    expect(evidence.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const paths = new Set<string>();
    for (const station of metroStations) {
      const rows = getMetroVkusvillPoints(station);
      if (!rows.length) continue;
      paths.add(station.href);
      const { verifiedLocalOffers } = partitionMetroOffersForStation(station, getCityInventory(station.citySlug).couriers);
      expect(verifiedLocalOffers.every(row => row.applyLink !== 'lead-form:vkusvill')).toBe(true);
      expect(new Set(rows.map(row => row.href)).size).toBe(rows.length);
      expect(rows.map(row => row.meters)).toEqual(rows.map(row => row.meters).sort((a, b) => a - b));
      for (const row of rows) {
        expect(row.meters).toBeGreaterThan(0);
        expect(row.meters).toBeLessThanOrEqual(2000);
        expect(row.href).toBe(pointHref(row.point) + '#vv-apply');
        expect(row.isOtherCity).toBe(row.point.city !== station.cityName);
        if (!row.isOtherCity) expect(row.point.metro).toMatchObject({
          name: station.stationName, city: station.cityName, kind: 'метро', meters: row.meters,
        });
      }
    }
    expect(paths.size).toBeGreaterThanOrEqual(5);
    expect(paths.has('/metro/sankt-peterburg/ladozhskaya/')).toBe(true);
  });

  it('distinguishes the two priority station pages and the Lyubertsy alternative', () => {
    const roscha = getMetroStationBySlug('moskva', 'marina-roscha')!;
    const lermont = getMetroStationBySlug('moskva', 'lermontovskiy-prospekt')!;
    expect(getMetroVkusvillPoints(roscha)[0]).toMatchObject({
      point: { id: '7854', city: 'Москва' }, meters: 254, isOtherCity: false,
    });
    expect(getMetroVkusvillPoints(lermont)[0]).toMatchObject({
      point: { id: '5910', city: 'Люберцы' }, meters: 1645, isOtherCity: true,
    });
  });

  it('rejects a stale address, a different station, rail instead of metro and unsourced distances', () => {
    const station = getMetroStationBySlug('moskva', 'marina-roscha')!;
    const { point } = getMetroVkusvillPoints(station)[0];
    const record = evidence.verified.find(row => row.id === point.id)!;
    expect(matchMetroPoint(station, { ...point, address: 'Новый адрес' }, record)).toBeUndefined();
    expect(matchMetroPoint({ ...station, cityName: 'Санкт-Петербург' }, point, record)).toBeUndefined();
    expect(matchMetroPoint(station, { ...point, metro: { ...point.metro!, kind: 'МЦК' } }, record)).toBeUndefined();
    expect(matchMetroPoint(station, point, { ...record, stops: [] })).toBeUndefined();
    expect(matchMetroPoint(station, point, {
      ...record, stops: record.stops.map(stop => ({ ...stop, lat: stop.lat + 0.1 })),
    })).toBeUndefined();
  });
});
