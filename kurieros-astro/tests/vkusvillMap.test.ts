import { describe, expect, it } from 'vitest';
import { groupPoints, type MapPoint } from '../src/scripts/vkusvillMapCommon';
import { normalizeLocation } from '../src/utils/vkusvillSearch';
import { byCity, landmark, street } from '../src/utils/vkusvillLocations';

describe('ВкусВилл • выбор места старта', () => {
  it('finds one Moscow address using a street name, district or nearby station', () => {
    const rows = byCity.get('Москва')!.map(p => ({
      id: p.id, text: normalizeLocation(street(p) + ' ' + landmark(p)),
    }));
    for (const term of ['ал. Берёзовая д. 17 к. 1', 'Березовая аллея дом 17 корпус 1', 'березовая ботанический сад', 'Останкинский Березовая']) {
      const words = normalizeLocation(term).split(' ');
      expect(rows.filter(p => words.every(w => p.text.includes(w))).map(p => p.id)).toEqual(['7978']);
    }
  });
  it('supports abbreviated and spelled-out addresses', () => {
    for (const [source, query] of [
      ['ул. Ленина, д. 8/1', 'улица Ленина дом 8/1'],
      ['пр-т Мира', 'проспект Мира'],
      ['б-р Симферопольский', 'бульвар Симферопольский'],
      ['д.Тарычево, д. 7В/2', 'деревня Тарычево дом 7В/2'],
    ]) expect(normalizeLocation(source)).toBe(normalizeLocation(query));
    for (const rows of byCity.values()) for (const row of rows) {
      expect(street(row)).not.toMatch(/^Только для курьеров/i);
    }
  });
  it('clusters nearby pins and never loses a selection when zooming or filtering', () => {
    const rows: MapPoint[] = [
      ['a', 1, 1, 'near', '/a/'], ['b', 1, 44, 'near', '/b/'], ['c', 1, 100, 'far', '/c/'],
    ];
    const project = ([, y, x]: MapPoint) => ({x, y});
    expect(groupPoints(rows, project, false).map(g => g.points.length)).toEqual([2,1]);
    expect(groupPoints(rows, project, true).map(g => g.points[0])).toEqual(rows);
    expect(groupPoints(rows.slice(1), project, false).flatMap(g => g.points)).toEqual(rows.slice(1));
    expect(groupPoints([], project, false)).toEqual([]);
  });
});
