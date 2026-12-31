// The jest-expo preset runs in a node environment (react-native's jest setup
// can't be combined with the jsdom one), so give react-dom a DOM by hand.
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';

import type { MapMarker, TunisMapProps } from './map-props';
import { TunisMap } from './TunisMap.web';

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true });
// The button over the map, as the browser draws it.
jest.mock('react-native', () => jest.requireActual('react-native-web'));
// The direction module's restart of a native app, which a browser does not have.
jest.mock('expo', () => ({ reloadAppAsync: jest.fn() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: {}, ExecutionEnvironment: {} }));

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('@/theme/theme', () => ({
  useTheme: () => jest.requireActual('@/theme/tokens').buildTheme(mockScheme, 'user'),
}));

interface Root {
  render: (element: ReturnType<typeof createElement>) => void;
  unmount: () => void;
}

const mockMaps: MockMap[] = [];
const mockMarkers: MockMarker[] = [];

interface MockMap {
  options: { style: string };
  styleLoaded: boolean;
  once: jest.Mock;
  setStyle: jest.Mock;
  jumpTo: jest.Mock;
  fitBounds: jest.Mock;
  resize: jest.Mock;
  remove: jest.Mock;
  handlers: Record<string, (event?: object) => void>;
}
interface MockMarker {
  setLngLat: jest.Mock;
  addTo: jest.Mock;
  remove: jest.Mock;
  lngLat?: [number, number];
  getElement: () => HTMLElement;
}

jest.mock('mapbox-gl', () => {
  class Map {
    handlers: Record<string, (event?: object) => void> = {};
    options: { style: string };
    styleLoaded = true;
    isStyleLoaded = () => this.styleLoaded;
    once = jest.fn((event: string, handler: () => void) => {
      this.handlers[`once:${event}`] = handler;
    });
    addControl = jest.fn();
    setStyle = jest.fn();
    jumpTo = jest.fn();
    fitBounds = jest.fn();
    resize = jest.fn();
    remove = jest.fn();
    getCenter = () => ({ lat: 36.8, lng: 10.18 });
    on = (event: string, handler: (event?: object) => void) => {
      this.handlers[event] = handler;
    };
    off = (event: string) => {
      delete this.handlers[event];
    };
    constructor(options: { style: string }) {
      this.options = options;
      mockMaps.push(this as unknown as MockMap);
    }
  }
  class Marker {
    lngLat?: [number, number];
    element: HTMLElement;
    setLngLat = jest.fn((lngLat: [number, number]) => {
      this.lngLat = lngLat;
      return this;
    });
    addTo = jest.fn(() => this);
    remove = jest.fn();
    getElement = () => this.element;
    constructor(options: { element: HTMLElement }) {
      this.element = options.element;
      mockMarkers.push(this as unknown as MockMarker);
    }
  }
  return { __esModule: true, default: { Map, Marker, AttributionControl: class {} } };
});

const dom = new JSDOM('<!doctype html><html><body></body></html>');

// jsdom lays nothing out: the map's size, and what reports a change of it, are given here.
let mockSize = { width: 0, height: 0 };
let mockResized: () => void = () => {};
Object.defineProperties(dom.window.HTMLElement.prototype, {
  clientWidth: { get: () => mockSize.width },
  clientHeight: { get: () => mockSize.height },
});
class MockResizeObserver {
  constructor(callback: () => void) {
    mockResized = callback;
  }
  observe = () => {};
  disconnect = () => {};
}
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  IS_REACT_ACT_ENVIRONMENT: true,
  ResizeObserver: MockResizeObserver,
});
// eslint-disable-next-line @typescript-eslint/no-require-imports -- must load after the DOM globals exist
const { createRoot } = require('react-dom/client') as {
  createRoot: (container: Element) => Root;
};

const pickup: MapMarker = {
  id: 'pickup',
  kind: 'pickup',
  coordinate: { latitude: 36.8, longitude: 10.18 },
};
const truck: MapMarker = {
  id: 'truck',
  kind: 'truck',
  coordinate: { latitude: 36.82, longitude: 10.2 },
};

describe('TunisMap (web)', () => {
  let root: Root;

  function render(props: Partial<TunisMapProps>) {
    act(() => {
      root.render(createElement(TunisMap, { accessToken: 'pk.test', ...props }));
    });
  }

  let host: HTMLDivElement;
  const recenter = () =>
    host.querySelector<HTMLElement>('[role="button"][aria-label="Recenter the map"]');

  function resize(height: number) {
    mockSize = { width: 414, height };
    act(() => mockResized());
  }

  beforeEach(() => {
    mockSize = { width: 414, height: 736 };
    mockScheme = 'light';
    mockMaps.length = 0;
    mockMarkers.length = 0;
    host = document.createElement('div');
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  it('starts on the style of the theme', () => {
    mockScheme = 'dark';
    render({});

    expect(mockMaps[0]!.options.style).toBe('mapbox://styles/mapbox/dark-v11');
  });

  it('restyles the same map when the theme changes, without recreating it or its markers', () => {
    render({ markers: [pickup] });
    expect(mockMaps[0]!.setStyle).not.toHaveBeenCalled();

    mockScheme = 'dark';
    render({ markers: [pickup] });

    expect(mockMaps).toHaveLength(1);
    expect(mockMaps[0]!.setStyle).toHaveBeenCalledTimes(1);
    expect(mockMaps[0]!.setStyle).toHaveBeenCalledWith('mapbox://styles/mapbox/dark-v11');
    expect(mockMaps[0]!.remove).not.toHaveBeenCalled();
    expect(mockMarkers).toHaveLength(1);
    expect(mockMarkers[0]!.remove).not.toHaveBeenCalled();
  });

  it('waits for a style that is still loading before swapping it', () => {
    render({});
    mockMaps[0]!.styleLoaded = false;

    mockScheme = 'dark';
    render({});
    expect(mockMaps[0]!.setStyle).not.toHaveBeenCalled();

    mockMaps[0]!.handlers['once:style.load']!();
    expect(mockMaps[0]!.setStyle).toHaveBeenCalledWith('mapbox://styles/mapbox/dark-v11');
  });

  it('colours markers from the map tokens', () => {
    render({ markers: [pickup] });
    const light = mockMarkers[0]!.getElement().style.backgroundColor;

    mockScheme = 'dark';
    render({ markers: [pickup] });

    expect(mockMarkers[0]!.getElement().style.backgroundColor).not.toBe(light);
  });

  it('draws no markers and never fits the camera without markers', () => {
    render({ fitToMarkers: true });

    expect(mockMarkers).toHaveLength(0);
    expect(mockMaps[0]!.fitBounds).not.toHaveBeenCalled();
  });

  it('keeps recentering with jumpTo in center-pin mode', () => {
    render({ center: { latitude: 36.8, longitude: 10.18 } });
    render({ center: { latitude: 36.9, longitude: 10.3 } });

    expect(mockMaps[0]!.jumpTo).toHaveBeenLastCalledWith({ center: [10.3, 36.9] });
  });

  it('adds one marker per id', () => {
    render({ markers: [pickup, truck] });

    expect(mockMarkers).toHaveLength(2);
    expect(mockMarkers[0]!.addTo).toHaveBeenCalledWith(mockMaps[0]);
    expect(mockMarkers[0]!.lngLat).toEqual([10.18, 36.8]);
  });

  it('moves the same marker when its coordinate changes', () => {
    render({ markers: [pickup, truck] });
    render({
      markers: [pickup, { ...truck, coordinate: { latitude: 36.81, longitude: 10.19 } }],
    });

    expect(mockMarkers).toHaveLength(2);
    expect(mockMarkers[1]!.setLngLat).toHaveBeenLastCalledWith([10.19, 36.81]);
    expect(mockMarkers[1]!.remove).not.toHaveBeenCalled();
  });

  it('removes a marker when its id disappears', () => {
    render({ markers: [pickup, truck] });
    render({ markers: [pickup] });

    expect(mockMarkers[1]!.remove).toHaveBeenCalled();
    expect(mockMarkers[0]!.remove).not.toHaveBeenCalled();
  });

  it('fits the camera when the set of ids changes, not when a coordinate moves', () => {
    render({ markers: [pickup], fitToMarkers: true });
    const fit = mockMaps[0]!.fitBounds;
    expect(fit).toHaveBeenCalledTimes(1);

    render({
      markers: [{ ...pickup, coordinate: { latitude: 36.8002, longitude: 10.1802 } }],
      fitToMarkers: true,
    });
    expect(fit).toHaveBeenCalledTimes(1);

    render({ markers: [pickup, truck], fitToMarkers: true });
    expect(fit).toHaveBeenCalledTimes(2);
    expect(fit).toHaveBeenLastCalledWith(
      [
        [10.18, 36.8],
        [10.2, 36.82],
      ],
      { padding: 60, maxZoom: 15 },
    );
  });

  it('keeps the fitted markers above the sheet', () => {
    render({ markers: [pickup, truck], fitToMarkers: true, fitInsetBottom: 400 });

    expect(mockMaps[0]!.fitBounds).toHaveBeenLastCalledWith(expect.anything(), {
      padding: { top: 124, right: 60, bottom: 460, left: 60 },
      maxZoom: 15,
    });
  });

  const route = { markers: [pickup, truck], fitToMarkers: true, fitInsetBottom: 515 };
  const moved = (latitude: number, longitude: number) => ({
    ...route,
    markers: [pickup, { ...truck, coordinate: { latitude, longitude } }],
  });

  it('resizes the map and fits again when its container changes height, as when a header hides', () => {
    mockSize = { width: 414, height: 672 };
    render(route);
    const map = mockMaps[0]!;
    map.resize.mockClear();
    map.fitBounds.mockClear();

    resize(736);

    expect(map.resize).toHaveBeenCalled();
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
    expect(map.fitBounds).toHaveBeenLastCalledWith(expect.anything(), {
      padding: { top: 124, right: 60, bottom: 539, left: 60 },
      maxZoom: 15,
    });

    // The same size again (a screen coming back into view) moves nothing.
    resize(0);
    resize(736);
    expect(map.fitBounds).toHaveBeenCalledTimes(1);
  });

  it('fits again when a marker drives out of view or the sheet changes height', () => {
    render(route);
    const fit = mockMaps[0]!.fitBounds;

    render(moved(36.819, 10.199));
    expect(fit).toHaveBeenCalledTimes(1);

    render(moved(36.9, 10.2));
    expect(fit).toHaveBeenCalledTimes(2);

    render({ ...moved(36.9, 10.2), fitInsetBottom: 300 });
    expect(fit).toHaveBeenCalledTimes(3);
  });

  it.each(['dragstart', 'zoomstart'])(
    'leaves the map alone after the user moved it (%s), until the route changes',
    (event) => {
      render(route);
      const map = mockMaps[0]!;

      act(() => map.handlers[event]!({ originalEvent: {} }));
      render(moved(36.9, 10.2));
      resize(736);
      expect(map.fitBounds).toHaveBeenCalledTimes(1);

      render({ ...route, markers: [pickup] });
      expect(map.fitBounds).toHaveBeenCalledTimes(2);
    },
  );

  it('does not take its own camera moves for the user’s', () => {
    render(route);
    const map = mockMaps[0]!;

    act(() => map.handlers['zoomstart']!({}));
    render(moved(36.9, 10.2));

    expect(map.fitBounds).toHaveBeenCalledTimes(2);
  });

  it('waits for the map to have a height before fitting, so Mapbox never refuses the first fit', () => {
    mockSize = { width: 0, height: 0 };
    render(route);
    expect(mockMaps[0]!.fitBounds).not.toHaveBeenCalled();

    resize(736);

    expect(mockMaps[0]!.fitBounds).toHaveBeenCalledTimes(1);
  });

  it.each(['dragstart', 'zoomstart'])(
    'offers to re-center after the user moved the map (%s), and follows again when tapped',
    (event) => {
      const button = { ...route, recenterButton: true, fitInsetBottom: 340 };
      render(button);
      const map = mockMaps[0]!;
      // Its own camera moves are not the user's.
      act(() => map.handlers['zoomstart']!({}));
      expect(recenter()).toBeNull();

      act(() => map.handlers[event]!({ originalEvent: {} }));
      expect(recenter()).not.toBeNull();
      // Beside the map's own element, so that a tap on it is no gesture on the map.
      expect(recenter()!.parentElement!.parentElement).toBe(host);

      const away = [pickup, { ...truck, coordinate: { latitude: 36.9, longitude: 10.3 } }];
      render({ ...button, markers: away });
      expect(map.fitBounds).toHaveBeenCalledTimes(1);

      act(() => recenter()!.click());

      expect(map.fitBounds).toHaveBeenCalledTimes(2);
      expect(map.fitBounds).toHaveBeenLastCalledWith(
        [
          [10.18, 36.8],
          [10.3, 36.9],
        ],
        // At once: a second click on the map would stop a moving camera half way.
        { padding: { top: 124, right: 76, bottom: 400, left: 60 }, maxZoom: 15, animate: false },
      );
      expect(recenter()).toBeNull();

      render(button);
      expect(map.fitBounds).toHaveBeenCalledTimes(3);
    },
  );

  it('keeps a truck on a sharp bend of an east-west route above the sheet', () => {
    const along = (latitude: number, longitude: number) => ({
      ...route,
      markers: [pickup, { ...truck, coordinate: { latitude, longitude } }],
    });
    render(along(36.83, 10.33));
    const fit = mockMaps[0]!.fitBounds;

    // South of the fitted box by less than a tenth of its width, more than the margin there.
    render(along(36.794, 10.3));

    expect(fit).toHaveBeenCalledTimes(2);
  });

  const moveByUser = () => act(() => mockMaps[0]!.handlers['dragstart']!({ originalEvent: {} }));

  it('takes the mouse wheel for the user’s zoom: Mapbox GL gives that zoom no event', () => {
    render({ ...route, recenterButton: true, fitInsetBottom: 340 });

    act(() => mockMaps[0]!.handlers['wheel']!({ originalEvent: { deltaY: 0 } }));
    expect(recenter()).toBeNull();

    act(() => mockMaps[0]!.handlers['wheel']!({ originalEvent: { deltaY: -100 } }));
    expect(recenter()).not.toBeNull();
  });

  it('does not zoom for the second click of a double click on the button', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(10_000);
    render({ ...route, recenterButton: true, fitInsetBottom: 340 });
    const doubleClick = () => {
      const event = { preventDefault: jest.fn() };
      mockMaps[0]!.handlers['dblclick']!(event);
      return event.preventDefault.mock.calls.length;
    };
    expect(doubleClick()).toBe(0);

    moveByUser();
    act(() => recenter()!.click());

    now.mockReturnValue(10_499);
    expect(doubleClick()).toBe(1);
    // A double click on the map later on zooms as ever.
    now.mockReturnValue(10_500);
    expect(doubleClick()).toBe(0);
    now.mockRestore();
  });
});
