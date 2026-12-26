import evidence from '../data/vkusvill-metro-evidence.json';
import { getCoordinateDistanceMeters, type MetroStation } from './metroStations';
import { byCity, pointHref, type Point } from './vkusvillLocations';
import { getCityInventory, courierCities } from './cityListingInventory';
import { slugifyCity } from './cities';

export const metroPointSources = {
  checkedAt: evidence.checkedAt, programUrl: evidence.programUrl, stationsUrl: evidence.stationsUrl,
};

type Evidence = typeof evidence.verified[number];

export function matchMetroPoint(station: MetroStation, point: Point, record: Evidence) {
  // Fail closed on any mismatch with the latest point directory. A referral
  // preference is separate from MetroLocalOfferEvidence and never certifies a job.
  if (record.id !== point.id || record.city !== point.city || record.address !== point.address
    || record.lat !== point.lat || record.lon !== point.lon) return;
  const isOtherCity = point.city !== station.cityName;
  if (isOtherCity) {
    if (station.href !== '/metro/moskva/lermontovskiy-prospekt/' || point.city !== 'Люберцы' || point.id !== '5910') return;
  } else if (point.metro?.kind !== 'метро' || point.metro.city !== station.cityName
    || point.metro.name !== station.stationName) return;
  const [closest] = record.stops.filter(stop => stop.city === station.cityName && stop.name === station.stationName)
    .map(stop => ({
      line: stop.line,
      distance: getCoordinateDistanceMeters(
        { latitude: stop.lat, longitude: stop.lon }, { latitude: point.lat, longitude: point.lon },
      ),
    }))
    .filter(stop => Number.isFinite(stop.distance) && stop.distance > 0 && stop.distance <= 2000)
    .sort((a, b) => a.distance - b.distance);
  if (!closest || !closest.line) return;
  const meters = Math.round(closest.distance);
  if (!isOtherCity && meters !== point.metro?.meters) return;
  return { point, href: pointHref(point) + '#vv-apply', meters, line: closest.line, isOtherCity };
}

export function getMetroVkusvillPoints(station: MetroStation) {
  return evidence.verified.flatMap(record => {
    if (!record.stops.some(stop => stop.city === station.cityName && stop.name === station.stationName)) return [];
    const point = byCity.get(record.city)?.find(item => item.id === record.id);
    if (!point) return [];
    const match = matchMetroPoint(station, point, record);
    if (!match) return [];
    const slug = slugifyCity(point.city);
    if (!courierCities.some(city => city.slug === slug)) return [];
    const { couriers } = getCityInventory(slug);
    if (!couriers.some(job => job.applyLink === 'lead-form:vkusvill')) return [];
    return [match];
  }).sort((a, b) => a.meters - b.meters);
}
