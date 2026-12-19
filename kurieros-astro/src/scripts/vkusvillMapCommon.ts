export type MapPoint = [id: string, lat: number, lon: number, street: string, href: string];
type Pixel = { x: number; y: number };

// Use the same touch targets with both map providers, independent of panning.
export function groupPoints(points: MapPoint[], project: (point: MapPoint) => Pixel, atMaxZoom: boolean) {
  const groups: { center: Pixel; points: MapPoint[] }[] = [];
  for (const point of points) {
    const pixel = project(point);
    const near = !atMaxZoom && groups.find(({center}) => Math.hypot(center.x - pixel.x, center.y - pixel.y) < 46);
    if (near) near.points.push(point);
    else groups.push({ center: pixel, points: [point] });
  }
  return groups;
}

export function details(root: HTMLElement, [id, lat, lon, street, href]: MapPoint) {
  const popup = document.createElement('div');
  popup.className = 'vv-popup';
  const address = document.createElement('strong');
  address.textContent = street;
  popup.append(address);
  const external = root.querySelector<HTMLAnchorElement>('.vv-map-open');
  if (external) {
    popup.append(external.cloneNode(true));
  } else {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = 'Открыть вакансию';
    popup.append(link);
    const route = document.createElement('a');
    route.href = `https://yandex.ru/maps/?rtext=~${lat},${lon}&rtt=mt`;
    route.target = '_blank';
    route.rel = 'noopener noreferrer';
    route.textContent = 'Построить маршрут ↗';
    popup.append(route);
  }
  if (root.dataset.transport) {
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.textContent = 'Выбрать точку';
    choose.dataset.leadFormType = 'vkusvill';
    choose.dataset.applyCompany = 'ВкусВилл';
    choose.dataset.applyCity = root.dataset.city;
    choose.dataset.applyTransport = root.dataset.transport;
    choose.dataset.vkusvillPointId = id;
    popup.append(choose);
  }
  return popup;
}
