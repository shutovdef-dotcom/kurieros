import type { LngLat, YMapMarker } from '@yandex/ymaps3-types';
import { details, groupPoints, type MapPoint } from './vkusvillMapCommon';

const coords = (p: MapPoint): LngLat => [p[2], p[1]];
const theme = () => document.documentElement.classList.contains('dark-mode') ? 'dark' : 'light';
let sdk: Promise<void> | undefined;

function loadMaps(key: string) {
  return sdk ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => reject(new Error('Map loading timed out')), 8000);
    script.async = true;
    script.src = 'https://api-maps.yandex.ru/v3/?lang=ru_RU&apikey=' + encodeURIComponent(key);
    script.onload = () => {
      if (typeof ymaps3 === 'undefined') return reject(new Error('Map unavailable'));
      ymaps3.ready.then(resolve, reject).finally(() => clearTimeout(timeout));
    };
    script.onerror = () => { clearTimeout(timeout); reject(new Error('Map unavailable')); };
    document.head.append(script);
  });
}

export async function createYandexMap(
  key: string, root: HTMLElement, canvas: HTMLElement, fallback: () => void,
) {
  await loadMaps(key);
  const points: MapPoint[] = JSON.parse(root.dataset.points!);
  const { YMap, YMapListener, YMapMarker, YMapDefaultFeaturesLayer, YMapDefaultSchemeLayer,
    YMapControls, YMapControl } = ymaps3;
  const map = new YMap(canvas, {
    location: { center: coords(points[0]), zoom: 15 },
    mode: 'raster', theme: theme(), zoomRange: { min: 3, max: 19 },
    // Keep the attribution clear of the Yandex Maps link on narrow phones.
    copyrightsPosition: 'top right',
    behaviors: ['drag', 'pinchZoom', 'dblClick'],
  });
  const selected = root.querySelector<HTMLElement>('[data-vv-selected]')!;
  const markers: YMapMarker[] = [];
  let visible = points;
  let active: HTMLButtonElement | undefined;
  let drawnAt = -1;
  let timer: number | undefined;
  let ready = false;
  const changeTheme = () => map.update({theme: theme()});
  function clearSelection() {
    active?.removeAttribute('aria-pressed');
    active = undefined;
    selected.replaceChildren();
  }

  function showPoint(point: MapPoint, button: HTMLButtonElement) {
    const close = active === button;
    clearSelection();
    if (close) return;
    active = button;
    button.setAttribute('aria-pressed', 'true');
    const card = details(root, point);
    const dismiss = document.createElement('button');
    dismiss.type = 'button';
    dismiss.className = 'vv-dismiss';
    dismiss.setAttribute('aria-label', 'Закрыть адрес');
    dismiss.textContent = '×';
    dismiss.onclick = () => { clearSelection(); button.focus({preventScroll:true}); };
    card.append(dismiss);
    selected.append(card);
    card.tabIndex = -1;
    card.focus({preventScroll:true});
    card.scrollIntoView({block:'nearest', behavior:'instant'});
  }

  function draw(zoom: number) {
    if (drawnAt === zoom) return;
    drawnAt = zoom;
    clearSelection();
    for (const marker of markers.splice(0)) map.removeChild(marker);
    // Yandex world coordinates run from -1 to 1, with 256 px at zoom 0.
    const scale = 128 * 2 ** zoom;
    const groups = groupPoints(visible, p => {
      const {x,y} = map.projection.toWorldCoordinates(coords(p));
      return { x:x * scale, y:y * scale };
    }, zoom >= map.zoomRange.max);
    for (const group of groups) {
      const first = group.points[0];
      const count = group.points.length;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'vv-pin ' + (count > 1 ? 'vv-pin-group' : 'vv-pin-point');
      button.title = count > 1 ? 'Приблизить группу точек (' + count + ')' : first[3];
      button.setAttribute('aria-label', button.title);
      if (count > 1) button.textContent = String(count);
      button.onclick = () => {
        if (count > 1) map.setLocation({center: coords(first), zoom: Math.min(zoom + 2, 19)});
        else showPoint(first, button);
      };
      const marker = new YMapMarker({coordinates:coords(first), hideOutsideViewport:true}, button);
      markers.push(marker);
      map.addChild(marker);
    }
  }

  function fit() {
    if (!canvas.clientWidth || !canvas.clientHeight || !visible.length) return;
    const world = visible.map(p => map.projection.toWorldCoordinates(coords(p)));
    const x = world.map(p => p.x), y = world.map(p => p.y);
    const left = Math.min(...x), right = Math.max(...x), top = Math.max(...y), bottom = Math.min(...y);
    const center = map.projection.fromWorldCoordinates({x:(left+right)/2, y:(top+bottom)/2});
    const scale = Math.min(Math.max(1, canvas.clientWidth-128)/(right-left),
      Math.max(1, canvas.clientHeight-132)/(top-bottom));
    const zoom = Math.max(3, Math.min(16, Math.floor(Math.log2(scale/128))));
    map.setLocation({center,zoom});
    draw(zoom);
  }

  const sizeObserver = new ResizeObserver(() => {
    window.clearTimeout(timer);
    fit();
    // A loaded script alone doesn't mean streets are visible. Don't leave
    // unlabelled pins on a blank background when the tile service is blocked.
    if (!ready && canvas.clientWidth) timer = window.setTimeout(() => {
      sizeObserver.disconnect();
      window.removeEventListener('kurieros:color-mode-change', changeTheme);
      clearSelection();
      map.destroy();
      fallback();
    }, 8500);
  });

  try {
    // The SDK can emit an update synchronously while attaching a layer.
    // Add marker support first and let fit() perform the initial draw.
    map.addChild(new YMapDefaultSchemeLayer({layers:{ground:{id:'vv-ground'}}}));
    map.addChild(new YMapDefaultFeaturesLayer({}));
    map.addChild(new YMapListener({
      onUpdate: ({location, mapInAction}) => {
        if (drawnAt !== -1 && !mapInAction) draw(Math.round(location.zoom));
      },
      onStateChanged: state => {
        if (!ready && state.getLayerState('vv-ground','tile','raster')?.tilesReady) {
          ready = true;
          window.clearTimeout(timer);
        }
      },
    }));
    const tools = document.createElement('div');
    tools.className = 'vv-map-zoom';
    for (const step of [1,-1]) {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = step > 0 ? '+' : '−';
      control.setAttribute('aria-label',step > 0 ? 'Приблизить' : 'Отдалить');
      control.onclick = () => map.setLocation({zoom: Math.round(map.zoom) + step});
      tools.append(control);
    }
    map.addChild(new YMapControls({position:'right'}, [new YMapControl({},tools)]));
    canvas.dataset.provider = 'yandex';
    sizeObserver.observe(canvas);
    window.addEventListener('kurieros:color-mode-change', changeTheme);
  } catch (error) {
    map.destroy();
    throw error;
  }

  return (ids?: Set<string>) => {
    visible = ids ? points.filter(p => ids.has(p[0])) : points;
    drawnAt = -1;
    clearSelection();
    fit();
  };
}
