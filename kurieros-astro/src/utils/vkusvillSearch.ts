// Match both street signs and the abbreviated addresses in the points feed.
const aliases = new Map([
  ['ул', 'улица'], ['ал', 'аллея'], ['пер', 'переулок'], ['ш', 'шоссе'],
  ['пр-т', 'проспект'], ['пр-кт', 'проспект'], ['пр-д', 'проезд'],
  ['б-р', 'бульвар'], ['пл', 'площадь'], ['мкр', 'микрорайон'],
  ['наб', 'набережная'], ['кв-л', 'квартал'], ['пос', 'поселок'], ['стр', 'строение'],
]);

export function normalizeLocation(text: string) {
  return text.toLowerCase().replace(/ё/g, 'е')
    .replace(/(^|[\s,])д\.?\s*(?=\d)/g, '$1дом ')
    .replace(/(^|[\s,])к\.?\s*(?=\d)/g, '$1корпус ')
    .replace(/(^|[\s,])д\.\s*(?=[а-я])/g, '$1деревня ')
    .split(/[^а-яa-z0-9-]+/).filter(Boolean)
    .map(word => aliases.get(word) ?? word).join(' ').replace(/-+/g, ' ');
}
