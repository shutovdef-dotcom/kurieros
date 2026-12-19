// Public campaign locations identify possible preferences, not guaranteed openings.
import { readFile, writeFile } from 'node:fs/promises';

const source = 'https://vkusvill-courier-programs.website.yandexcloud.net/';
const html = process.argv[2] ? await readFile(process.argv[2], 'utf8') : await (async () => {
  const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('ВкусВилл не вернул страницу программы');
  return response.text();
})();
const rows = html.match(/"points":(\[\{"id":.*?\}\])(?=,|\})/s);
if (!rows) throw new Error('Не найден публичный список точек');
const points = JSON.parse(rows[1]);
const names = new Map([
  ['Орел','Орёл'], ['Королев','Королёв'], ['Щелково','Щёлково'],
  ['Октябрьский','Октябрьский (Московская область)'], ['Троицк','Троицк (Москва)'],
]);
const dataset = await readFile(new URL('../src/data/cities-dataset.ts', import.meta.url), 'utf8');
const blocked = new Set([...dataset.split('export const CITY_BLOCKLIST')[1].matchAll(/"([^"]+)"/g)].map(m => m[1]));
async function load(path, url) {
  if (path) return JSON.parse(await readFile(path, 'utf8'));
  const r = await fetch(url, {headers:{'User-Agent':'Kurerok/1.0 (https://kurerok.ru)'},signal:AbortSignal.timeout(30000)});
  if (!r.ok) throw new Error('Не получен справочник ' + url);
  return r.json();
}
const metro = await load(process.argv[3], 'https://api.hh.ru/metro');
const stations = metro.flatMap(c => c.lines.filter(l=>!l.name.includes("Рублёво-Архангельская")).flatMap(l => l.stations.map(s => ({...s, city:c.name, kind:l.name.startsWith("МЦ")?l.name:"метро"}))));
const geo = await load(process.argv[4], 'https://raw.githubusercontent.com/karen07/moscow-geo/fe1a5c59c7939ec3bbc92cc783233073ae836b07/geojson/moscow-districts.geojson');
const districts = geo.features.filter(f => f.properties.admin_level === '8');
function contains(ring,x,y) {
  let inside = false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if ((b>y)!==(d>y) && x < (c-a)*(y-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}
function locate(lat,lon,region) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Нет координат');
  const area = region === 'Москва' && districts.find(({geometry:g}) =>
    (g.type==='Polygon'?[g.coordinates]:g.coordinates).some(([shell,...holes]) =>
      contains(shell,lon,lat) && !holes.some(h=>contains(h,lon,lat))));
  const rad=Math.PI/180;
  let nearest=null;
  for(const s of stations) {
    const m=12742000*Math.asin(Math.sqrt(Math.sin((lat-s.lat)*rad/2)**2+
      Math.cos(lat*rad)*Math.cos(s.lat*rad)*Math.sin((lon-s.lng)*rad/2)**2));
    if (m<=2000 && (!nearest || m<nearest.meters)) nearest={kind:s.kind,city:s.city,name:s.name,meters:Math.round(m)};
  }
  return {lat,lon,district:area ? area.properties.name : null,metro:nearest};
}
const ids = new Set();
const result = points.map(({ id, city, address, code, name, region,lat,lon }) => {
  if (![id,city,address,code,name,region].every(x => typeof x === 'string' && x.trim())
    || ids.has(id) || !/^\d+$/.test(id)) throw new Error('Некорректная или повторная точка ' + id);
  ids.add(id);
  const local = names.get(city) ?? (blocked.has(city) ? city + ' (' + region + ')' : city);
  return { id, city: local, sourceCity: city, address: address.replace(/\s+/g,' ').trim(), code, name, region, ...locate(lat,lon,region) };
}).sort((a,b) => a.city.localeCompare(b.city,'ru') || a.address.localeCompare(b.address,'ru'));
if (result.length < 300) throw new Error('Проверьте резкое сокращение списка точек');
await writeFile(new URL('../src/data/vkusvill-points.json', import.meta.url),
  '[\n' + result.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n');
console.log(result.length, 'точек, населённых пунктов:', new Set(result.map(p => p.city)).size);
