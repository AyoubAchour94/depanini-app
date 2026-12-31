import { haversineM } from '@depanini/shared';
import { renderHook } from '@testing-library/react-native';

import type { Bounds, MapMarker } from './map-props';
import { useMarkerFit } from './useMarkerFit';

type Point = [latitude: number, longitude: number];
type Padding = number | { top: number; right: number; bottom: number; left: number };

/** A map, the sheet over its bottom and where its logo starts; the top bar ends 12px above that. */
const SCREENS = [
  ['home 360x640', { width: 360, height: 640, inset: 340, top: 72 }],
  ['offer 360x640', { width: 360, height: 640, inset: 448, top: 72 }],
  ['offer 402x874', { width: 402, height: 874, inset: 610, top: 72 }],
  ['offer 414x736', { width: 414, height: 736, inset: 515, top: 72 }],
  ['tracking 360x640', { width: 360, height: 640, inset: 440, top: 72 }],
  ['job 414x736', { width: 414, height: 736, inset: 494, top: 96 }],
] as const;
type Screen = (typeof SCREENS)[number][1];

const world = ([latitude, longitude]: Point): [number, number] => {
  const sin = Math.sin((latitude * Math.PI) / 180);
  return [(longitude + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
};

/** Where Mapbox draws `point` once it has fitted `box` with `padding`, in px. */
function onScreen(point: Point, box: Bounds, padding: Padding, { width, height }: Screen) {
  const p =
    typeof padding === 'number'
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : padding;
  const roomX = width - p.left - p.right;
  const roomY = height - p.top - p.bottom;
  const [west, north] = world([box.north, box.west]);
  const [east, south] = world([box.south, box.east]);
  const scale = Math.min(roomX / (east - west), roomY / (south - north), 512 * 2 ** 15);
  const [x, y] = world(point);
  return [
    p.left + roomX / 2 + (x - (west + east) / 2) * scale,
    p.top + roomY / 2 + (y - (north + south) / 2) * scale,
  ] as const;
}

const PICKUP: Point = [36.8, 10.2];
const markersAt = (truck: Point): MapMarker[] =>
  (
    [
      ['pickup', PICKUP],
      ['truck', truck],
    ] as const
  ).map(([kind, [latitude, longitude]]) => ({
    id: kind,
    kind,
    coordinate: { latitude, longitude },
  }));

/**
 * Follows the truck through `positions` and counts the camera moves, and the updates
 * that left a pin partly under the sheet or the top bar.
 */
async function follow(positions: Point[], screen: Screen) {
  let camera: { box: Bounds; padding: Padding } | undefined;
  let moves = 0;
  let hidden = 0;
  // How far (px) the truck's middle got below the top of the sheet.
  let sunk = -Infinity;
  const props = (truck: Point) => ({
    markers: markersAt(truck),
    enabled: true,
    insetBottom: screen.inset,
    mapWidth: screen.width,
    mapHeight: screen.height,
    ornamentTop: screen.top,
    logoHeight: 32,
    recenterButton: true,
    fit: (box: Bounds, padding: Padding) => {
      camera = { box, padding };
      moves += 1;
      return { box, maxZoom: 15 };
    },
  });
  const { rerender } = await renderHook(useMarkerFit, { initialProps: props(positions[0]!) });
  for (const truck of positions.slice(1)) {
    await rerender(props(truck));
    const [, truckY] = onScreen(truck, camera!.box, camera!.padding, screen);
    sunk = Math.max(sunk, truckY - (screen.height - screen.inset));
    const under = [
      [PICKUP, 12],
      [truck, 17],
    ].some(([point, radius]) => {
      const [, y] = onScreen(point as Point, camera!.box, camera!.padding, screen);
      // Two px of a pin's edge are its shadow.
      return (
        y + (radius as number) > screen.height - screen.inset + 2 ||
        y - (radius as number) < screen.top - 12 - 2
      );
    });
    if (under) hidden += 1;
  }
  return { moves, hidden, sunk };
}

/** The truck's way to the pickup: `from` it, along a road that bends `bends` times by `swing` degrees. */
function drive([dLat, dLng]: Point, swing: number, bends = 6) {
  const length = Math.hypot(dLat, dLng);
  return Array.from({ length: 1001 }, (_, i): Point => {
    const left = 1 - i / 1000;
    const off = swing * Math.sin((i / 1000) * bends * 2 * Math.PI);
    return [
      PICKUP[0] + dLat * left - (dLng / length) * off,
      PICKUP[1] + dLng * left + (dLat / length) * off,
    ];
  });
}

const ROUTES: [string, Point[]][] = [
  ['east-west', drive([0, 0.15], 0.002)],
  ['east-west, sharp bends', drive([0, 0.15], 0.01)],
  ['nearly east-west, sharp bends', drive([0.01, 0.12], 0.012, 4)],
  ['nearly east-west, very sharp bends', drive([0.005, 0.2], 0.018, 3)],
  ['north-south, sharp bends', drive([0.15, 0], 0.01)],
  ['diagonal', drive([0.1, 0.1], 0.002)],
  ['winding', drive([0.05, 0.12], 0.012)],
  ['short', drive([0.02, 0], 0.001)],
];

describe.each(SCREENS)('following a truck on %s', (_screen, screen) => {
  it.each(ROUTES)(
    'keeps both pins clear of the sheet and top bar, with a handful of moves: %s',
    async (_route, positions) => {
      const { moves, hidden } = await follow(positions, screen);

      expect(hidden).toBe(0);
      expect(moves).toBeLessThanOrEqual(14);
    },
  );

  // Fixes up to 50 m from where the truck stands, from on the pickup to 10 km away.
  it.each([0, 30, 60, 100, 150, 250, 375, 550, 2_000, 10_000])(
    'keeps a truck parked %im from the pickup on the map, without following its noise',
    async (away) => {
      let seed = 7;
      const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
      for (const bearing of [0, 90, 135, 180, 270]) {
        const at = offset(PICKUP, away, bearing);
        // The first fix, which the map is fitted to, at each edge of the noise.
        for (const first of [0, 90, 180, 270]) {
          const fixes = [
            offset(at, 50, first),
            ...[0, 90, 180, 270].map((side) => offset(at, 50, side)),
            ...Array.from({ length: 40 }, () =>
              offset(at, 50 * Math.sqrt(random()), 360 * random()),
            ),
          ];
          const { moves, sunk } = await follow(fixes, screen);
          expect(moves).toBeLessThanOrEqual(2);
          expect(sunk).toBeLessThanOrEqual(0);
        }
      }
    },
  );
});

function offset([latitude, longitude]: Point, metres: number, bearing: number): Point {
  const degree = haversineM({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 });
  const angle = (bearing * Math.PI) / 180;
  return [
    latitude + (metres * Math.cos(angle)) / degree,
    longitude + (metres * Math.sin(angle)) / degree / Math.cos((latitude * Math.PI) / 180),
  ];
}
