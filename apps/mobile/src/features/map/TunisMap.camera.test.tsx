import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import type { MapMarker, MapMarkerKind } from './map-props';
import { TunisMap } from './TunisMap';

type Edges = { top: number; right: number; bottom: number; left: number };

const WIDTH = 414;
const HEIGHT = 736;
const SHEET = 515;

/**
 * A camera that keeps its padding the way the native ones do (rnmapbox 10.3.8,
 * `CameraStop.toCameraUpdate` and `toUpdateItem`): a stop with a center and a padding
 * leaves that padding on the camera; a bounds stop is computed within the camera's
 * padding *plus* its own (`cameraForCoordinateBounds`) and leaves the camera's alone.
 */
const mockCamera = {
  center: [0, 0] as [number, number],
  zoom: 0,
  padding: { top: 0, right: 0, bottom: 0, left: 0 } as Edges,
};

const mockWorld = (longitude: number, latitude: number): [number, number] => {
  const sin = Math.sin((latitude * Math.PI) / 180);
  return [(longitude + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
};
const mockAnchor = ({ top, right, bottom, left }: Edges): [number, number] => [
  (left + WIDTH - right) / 2,
  (top + HEIGHT - bottom) / 2,
];

jest.mock('@rnmapbox/maps', () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  return {
    __esModule: true,
    default: { setAccessToken: jest.fn(async () => null) },
    MapView: ({ children }: { children: unknown }) => children,
    MarkerView: () => null,
    Camera: forwardRef((_props: object, ref: unknown) => {
      useImperativeHandle(ref, () => ({
        setCamera(stop: {
          centerCoordinate: [number, number];
          zoomLevel: number;
          padding?: Record<string, number>;
        }) {
          const p = stop.padding;
          if (p) {
            mockCamera.padding = {
              top: p.paddingTop!,
              right: p.paddingRight!,
              bottom: p.paddingBottom!,
              left: p.paddingLeft!,
            };
          }
          mockCamera.center = mockWorld(...stop.centerCoordinate);
          mockCamera.zoom = stop.zoomLevel;
        },
        fitBounds(ne: [number, number], sw: [number, number], padding: number | number[]) {
          const [top, right, bottom, left] =
            typeof padding === 'number' ? [padding, padding, padding, padding] : padding;
          const own = mockCamera.padding;
          const total = {
            top: own.top + top!,
            right: own.right + right!,
            bottom: own.bottom + bottom!,
            left: own.left + left!,
          };
          const [east, north] = mockWorld(...ne);
          const [west, south] = mockWorld(...sw);
          const roomX = Math.max(WIDTH - total.left - total.right, 1);
          const roomY = Math.max(HEIGHT - total.top - total.bottom, 1);
          mockCamera.zoom = Math.min(
            22,
            Math.log2(Math.min(roomX / (east - west), roomY / (south - north)) / 512),
          );
          const scale = 512 * 2 ** mockCamera.zoom;
          const [x, y] = mockAnchor(total);
          const [ownX, ownY] = mockAnchor(own);
          mockCamera.center = [
            (west + east) / 2 - (x - ownX) / scale,
            (north + south) / 2 - (y - ownY) / scale,
          ];
        },
      }));
      return null;
    }),
  };
});

const marker = (kind: MapMarkerKind, latitude: number, longitude: number, id: string = kind) => ({
  id,
  kind,
  coordinate: { latitude, longitude },
});
const pickup = marker('pickup', 36.8065, 10.1815);
const dropoff = marker('dropoff', 36.8782, 10.3247);
const truck = marker('truck', 36.845, 10.2);
const nearTruck = marker('truck', 36.8068, 10.1817);
const north = marker('dropoff', 36.96, 10.1815);
const other = marker('pickup', 36.848, 10.24, 'other');

/** Every marker is in the strip between the top row and the sheet, at a useful zoom. */
function expectInView(markers: MapMarker[]) {
  const scale = 512 * 2 ** mockCamera.zoom;
  const [x, y] = mockAnchor(mockCamera.padding);
  const points = markers.map(({ coordinate: { latitude, longitude } }) => {
    const [px, py] = mockWorld(longitude, latitude);
    return [x + (px - mockCamera.center[0]) * scale, y + (py - mockCamera.center[1]) * scale];
  });
  for (const [px, py] of points) {
    expect(px).toBeGreaterThanOrEqual(17);
    expect(px).toBeLessThanOrEqual(WIDTH - 17);
    expect(py).toBeGreaterThanOrEqual(72);
    expect(py).toBeLessThanOrEqual(HEIGHT - SHEET);
  }
  // Neither a view of the continent nor of the rooftops.
  expect(mockCamera.zoom).toBeGreaterThan(9);
  expect(mockCamera.zoom).toBeLessThan(16);
}

const map = (markers: MapMarker[]) => (
  <TunisMap accessToken="pk.test" markers={markers} fitToMarkers fitInsetBottom={SHEET} />
);

/** The map's own layout: the margins of a fit go by its height. */
const layOut = () =>
  fireEvent(screen.getByTestId('map-frame'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: WIDTH, height: HEIGHT } },
  });

beforeEach(() => {
  mockCamera.padding = { top: 0, right: 0, bottom: 0, left: 0 };
});

it.each([
  ['one request, then two', [[pickup], [pickup, other]]],
  ['the pickup, then the truck', [[pickup], [pickup, truck]]],
  [
    'the truck at the pickup, then towing',
    [
      [pickup, nearTruck],
      [dropoff, nearTruck],
    ],
  ],
  ['two requests, one, then none and one', [[pickup, other], [other], [], [pickup]]],
])('keeps the markers above the sheet: %s', async (_name, steps) => {
  const [first, ...rest] = steps as MapMarker[][];
  const { rerender } = await render(map(first!));
  await layOut();
  expectInView(first!);
  for (const markers of rest) {
    await rerender(map(markers));
    if (markers.length) expectInView(markers);
  }
});

it('keeps the fit below the top inset of a notched phone', async () => {
  await render(
    <SafeAreaInsetsContext.Provider value={{ top: 59, right: 0, bottom: 34, left: 0 }}>
      <TunisMap accessToken="pk.test" markers={[pickup, north]} fitToMarkers fitInsetBottom={400} />
    </SafeAreaInsetsContext.Provider>,
  );
  // A north-south route fills the height, so its north end sits on the top margin:
  // below the inset, the controls and the logo.
  const scale = 512 * 2 ** mockCamera.zoom;
  const top = mockWorld(north.coordinate.longitude, north.coordinate.latitude)[1];
  const bottom = mockWorld(pickup.coordinate.longitude, pickup.coordinate.latitude)[1];
  const [, y] = mockAnchor(mockCamera.padding);
  expect(y + (top - mockCamera.center[1]) * scale).toBeGreaterThanOrEqual(59 + 72 + 52 - 0.5);
  expect(y + (bottom - mockCamera.center[1]) * scale).toBeLessThanOrEqual(HEIGHT - 400);
});
