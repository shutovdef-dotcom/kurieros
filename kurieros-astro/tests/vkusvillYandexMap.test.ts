import { afterEach, expect, it, vi } from 'vitest';
import { createYandexMap } from '../src/scripts/vkusvillYandexMap';

afterEach(() => vi.unstubAllGlobals());

it('waits for the initial filter and the feature layer before drawing Yandex markers', async () => {
  class Features {}
  class Listener {
    constructor(readonly events: { onUpdate: (event: object) => void }) {}
  }
  class Marker {
    constructor(readonly props: { coordinates: number[] }) {}
  }
  const drawn: number[][] = [];
  class MapStub {
    projection = {
      toWorldCoordinates: ([x, y]: number[]) => ({ x, y }),
      fromWorldCoordinates: ({ x, y }: { x: number; y: number }) => [x, y],
    };
    zoomRange = { max: 19 };
    featuresReady = false;
    addChild(child: unknown) {
      if (child instanceof Features) this.featuresReady = true;
      if (child instanceof Listener) {
        // The real SDK can send an update immediately, before addChild returns.
        child.events.onUpdate({ location: { zoom: 15 }, mapInAction: false });
      }
      if (child instanceof Marker) {
        expect(this.featuresReady).toBe(true);
        drawn.push(child.props.coordinates);
      }
    }
    setLocation = vi.fn();
    destroy = vi.fn();
  }
  vi.stubGlobal('ymaps3', {
    ready: Promise.resolve(), YMap: MapStub, YMapListener: Listener, YMapMarker: Marker,
    YMapDefaultFeaturesLayer: Features, YMapDefaultSchemeLayer: class {},
    YMapControls: class {}, YMapControl: class {},
  });
  vi.stubGlobal('window', { setTimeout, addEventListener: vi.fn() });
  vi.stubGlobal('ResizeObserver', class { observe = vi.fn(); });
  vi.stubGlobal('document', {
    head: { append: (script: HTMLScriptElement) => script.onload?.(new Event('load')) },
    documentElement: { classList: { contains: () => false } },
    createElement: () => ({ append: vi.fn(), setAttribute: vi.fn() }),
  });
  const root = {
    dataset: { points: JSON.stringify([['a', 55, 37, 'A', '/a/'], ['b', 56, 38, 'B', '/b/']]) },
    querySelector: () => ({ replaceChildren: vi.fn() }),
  } as unknown as HTMLElement;
  const canvas = { dataset: {}, clientWidth: 320, clientHeight: 280 } as HTMLElement;
  const update = await createYandexMap('test', root, canvas, vi.fn());
  expect(drawn).toEqual([]);
  update(new Set(['b']));
  expect(drawn).toEqual([[38, 56]]);
});
