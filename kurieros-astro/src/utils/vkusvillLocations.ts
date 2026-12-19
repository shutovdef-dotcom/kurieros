import points from '../data/vkusvill-points.json';
import { slugifyCity } from './cities';

export type Point = typeof points[number];
// Keep existing routes stable when cleaning the label shown to applicants.
const routeAddress = (p: Point) => p.address.slice(p.sourceCity.length).trim().replace(/^Только для курьеров,\s*/i, '');
export const street = (p: Point) => routeAddress(p).replace(/^Только для курьеров\.\s*/i, '');
export const pointSlug = (p: Point) => slugifyCity(routeAddress(p)) + '-' + p.id;
export const pointHref = (p: Point) => '/vkusvill/' + slugifyCity(p.city) + '/' + pointSlug(p) + '/';
export const landmark = (p: Point) => [
  p.district, p.metro && p.metro.kind + ' ' + p.metro.name + ' · ' + p.metro.meters + ' м',
].filter(Boolean).join(' · ');

export const byCity = new Map<string, Point[]>();
for (const point of points) {
  const local = byCity.get(point.city) ?? [];
  local.push(point);
  byCity.set(point.city, local);
}

type Group = { city: string; slug: string; label: string; href: string; points: Point[] };
export const groups: Group[] = [];
for (const [city, local] of byCity) {
  const seen = new Set<string>();
  const buckets = new Map<string, Point[]>();
  for (const point of local) {
    for (const label of [point.metro && point.metro.kind + ' ' + point.metro.name, point.district]) {
      if (!label) continue;
      const bucket = buckets.get(label) ?? [];
      bucket.push(point);
      buckets.set(label, bucket);
    }
  }
  for (const [label, rows] of buckets) {
    const key = rows.map(x => x.id).join(',');
    if (rows.length < 2 || seen.has(key)) continue;
    seen.add(key);
    const slug = slugifyCity(label);
    if (label.startsWith('метро ')) rows.sort((a,b) => a.metro!.meters - b.metro!.meters);
    groups.push({ city, slug, label, href: '/vkusvill/' + slugifyCity(city) + '/' + slug + '/', points: rows });
  }
}

export function alternatives(p: Point) {
  const rad = Math.PI / 180;
  return (byCity.get(p.city) ?? []).filter(q => p.id !== q.id).map(q => ({
    point: q,
    km: 12742 * Math.asin(Math.sqrt(Math.sin((p.lat-q.lat)*rad/2)**2 +
      Math.cos(p.lat*rad)*Math.cos(q.lat*rad)*Math.sin((p.lon-q.lon)*rad/2)**2)),
  })).sort((a,b) => a.km-b.km).slice(0,3);
}
