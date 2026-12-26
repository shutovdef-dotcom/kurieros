// Run separately from the build. Optional command-line arguments are archived
// program HTML, hh metro JSON, and the actual date of the archived evidence.
import { readFile, writeFile } from 'node:fs/promises';

const programUrl = 'https://vkusvill-courier-programs.website.yandexcloud.net/';
const stationsUrl = 'https://api.hh.ru/metro';
const data = file => new URL('../src/data/' + file, import.meta.url);
const fetchOrRead = async (url, file) => {
  if (file) return readFile(file, 'utf8');
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Kurerok/1.0 (https://kurerok.ru)' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('Не получен источник ' + url);
  return response.text();
};
const [htmlPath, metroPath, archivedAt] = process.argv.slice(2);
if ((htmlPath || metroPath || archivedAt) && !(htmlPath && metroPath && /^\d{4}-\d{2}-\d{2}$/.test(archivedAt))) {
  throw new Error('Для архивов укажите HTML программы, JSON метро и дату проверки в формате ГГГГ-ММ-ДД');
}
const checkedAt = archivedAt || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' });
const program = await fetchOrRead(programUrl, htmlPath);
const raw = program.match(/"points":(\[\{"id":.*?\}\])(?=,|\})/s);
if (!raw) throw new Error('Нет справочника точек в программе');
const live = new Map(JSON.parse(raw[1]).map(point => [point.id, point]));
const cities = JSON.parse(await readFile(data('metroStations.json'), 'utf8'));
const hh = JSON.parse(await fetchOrRead(stationsUrl, metroPath));
const stationCoords = hh.flatMap(city => city.lines
  .filter(line => !line.name.startsWith('МЦ') && !line.name.includes('Рублёво-Архангельская'))
  .flatMap(line => line.stations.map(s => ({
    city: city.name, name: s.name, line: line.name, id: s.id, lat: s.lat, lon: s.lng,
  }))));
const points = JSON.parse(await readFile(data('vkusvill-points.json'), 'utf8'));
const verified = [];
for (const point of points) {
  const entry = live.get(point.id);
  if (!entry?.hasGeo || !entry.referralRuleIds?.courier || entry.city !== point.sourceCity
    || entry.address.replace(/\s+/gu, ' ').trim() !== point.address
    || entry.lat !== point.lat || entry.lon !== point.lon) continue;
  const { id, address, city, lat, lon, metro } = point;
  // Only the station previously assigned by the nearest-transit lookup in
  // refresh-vkusvill-points.mjs. Never use same-name commuter-rail stations.
  const stations = [];
  if (metro?.kind === 'метро' && metro.city === city) stations.push([city, metro.name]);
  // Explicit separate alternative across the Moscow/Lyubertsy city boundary.
  if (city === 'Люберцы' && id === '5910') stations.push(['Москва', 'Лермонтовский проспект']);
  for (const [stationCity, stationName] of stations) {
    const seed = cities.find(c => c.cityName === stationCity)?.stations.find(s => s.name === stationName);
    if (!seed) continue;
    const stops = stationCoords.filter(s => s.city === stationCity && s.name === stationName);
    if (stops.length) verified.push({ id, address, city, lat, lon, stops });
  }
}
if (!verified.length) throw new Error('Нет совпадений, нужна ручная проверка источников');
const output = JSON.stringify({ checkedAt, programUrl, stationsUrl }, null, 2).slice(0, -2) +
  ',\n  "verified": [\n' + verified.map(row => '    ' + JSON.stringify(row)).join(',\n') + '\n  ]\n}\n';
await writeFile(data('vkusvill-metro-evidence.json'), output);
console.log(checkedAt, 'совпадений с источниками:', verified.length);
