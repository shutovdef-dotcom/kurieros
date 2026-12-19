import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { details, groupPoints, type MapPoint } from './vkusvillMapCommon';
const coords = (p: MapPoint): L.LatLngTuple => [p[1], p[2]];

export function createPointMap(root: HTMLElement, canvas: HTMLElement, status: HTMLElement) {
  const points: MapPoint[] = JSON.parse(root.dataset.points!);
  canvas.dataset.provider = 'leaflet';
  const map = L.map(canvas, {
    minZoom: 3, maxZoom: 19, scrollWheelZoom: false, zoomControl: false, attributionControl: false,
  });
  L.control.zoom({ position: 'bottomleft', zoomInTitle: 'Приблизить', zoomOutTitle: 'Отдалить' }).addTo(map);
  L.control.attribution({ prefix: false }).addTo(map);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, keepBuffer: 1, updateWhenIdle: true,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const markers = L.layerGroup().addTo(map);
  let visible = points;
  let offline = false;

  function message() {
    if (!visible.length) status.textContent = 'По вашему запросу точек нет.';
    else if (offline) status.textContent = canvas.dataset.single
      ? 'Карта недоступна. Адрес можно открыть в Яндекс Картах.'
      : 'Карта загрузилась не полностью. Метки и список адресов доступны.';
    else status.textContent = '';
  }
  tiles.on('tileerror', () => { offline = true; message(); });
  tiles.on('loading', () => { offline = false; message(); });

  function draw() {
    markers.clearLayers();
    for (const group of groupPoints(visible, p => map.project(coords(p)), map.getZoom() === map.getMaxZoom())) {
      const first = group.points[0];
      const count = group.points.length;
      const cluster = count > 1;
      const size = cluster ? 40 : 36;
      const label = cluster ? 'Приблизить группу точек (' + count + ')' : first[3];
      const icon = L.divIcon({
        className: 'vv-pin ' + (cluster ? 'vv-pin-group' : 'vv-pin-point'),
        html: cluster ? String(count) : '',
        iconSize: [size, size], popupAnchor: [0, -size / 2],
      });
      const marker = L.marker(coords(first), { icon, title: label }).addTo(markers);
      marker.getElement()?.setAttribute('aria-label', label);
      if (cluster) {
        const zoom = () => {
          const bounds = L.latLngBounds(group.points.map(coords));
          const next = Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, L.point(58,58)));
          map.setView(bounds.getCenter(), next);
        };
        marker.on('click', zoom);
        marker.on('keydown', event => {
          if (event.originalEvent.key === 'Enter' || event.originalEvent.key === ' ') {
            event.originalEvent.preventDefault();
            zoom();
          }
        });
      } else {
        marker.bindPopup(() => details(root, first), {
          maxWidth: Math.min(256, Math.max(130, canvas.clientWidth - 80)),
          closeButton: false, autoPanPaddingTopLeft: [10, 10], autoPanPaddingBottomRight: [10, 88],
        });
      }
    }
  }

  function fit() {
    if (!canvas.clientWidth) return;
    if (visible.length) map.fitBounds(L.latLngBounds(visible.map(coords)), {
      padding: [32,32], maxZoom: 16, animate: false,
    });
    draw();
  }
  map.on('zoomend', draw);
  new ResizeObserver(() => {
    if (!canvas.clientWidth) return;
    map.invalidateSize();
    fit();
  }).observe(canvas);

  return (ids?: Set<string>) => {
    visible = ids ? points.filter(p => ids.has(p[0])) : points;
    message();
    fit();
  };
}
