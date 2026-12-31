import {
  boundsOf,
  fitPadding,
  nextBounds,
  recenterPlace,
  type Bounds,
  type MapMarker,
} from './map-props';

/** The height (px) left for the markers between the paddings of a fit. */
function room(height: number, insetBottom: number, ornamentTop = 72) {
  const padding = fitPadding({ mapHeight: height, insetBottom, ornamentTop });
  if (typeof padding === 'number') throw new Error('expected a padding per side');
  return { ...padding, free: height - padding.top - padding.bottom };
}

describe('fitPadding', () => {
  it('is the same all around without a sheet', () => {
    expect(fitPadding({ mapHeight: 700 })).toBe(60);
  });

  it('keeps the comfortable margins when there is room', () => {
    expect(room(844, 400)).toMatchObject({ top: 124, bottom: 460, left: 60, right: 60 });
    // Before the map is measured.
    expect(fitPadding({ insetBottom: 400 })).toEqual({
      top: 124,
      right: 60,
      bottom: 460,
      left: 60,
    });
  });

  // The offer sheet of the driver app at 360x640, 402x874 and 414x736, and the job sheet at 414x736.
  it.each([
    [640, 448, 72],
    [874, 610, 72],
    [736, 515, 72],
    [736, 494, 96],
  ])('leaves a strip for the route on a %ipx map under a %ipx sheet', (height, inset, top) => {
    const padding = room(height, inset, top);

    expect(padding.free).toBeGreaterThanOrEqual(40);
    // Clear of the Mapbox logo at the top and of the sheet at the bottom, marker included.
    expect(padding.top).toBeGreaterThanOrEqual(top + 50);
    expect(padding.bottom).toBeGreaterThanOrEqual(inset + 17);
  });

  it('keeps the markers under a tall banner and a notch', () => {
    expect(room(900, 400, 155).top).toBe(207);
  });

  it('shares the logo row, beside the logo, when the strip under it is too thin', () => {
    const padding = room(640, 500);

    expect(padding.top).toBeLessThan(72 + 52);
    expect(padding.right).toBeGreaterThanOrEqual(140);
    expect(padding.free).toBeGreaterThanOrEqual(24);
  });

  it('shows the whole route on the whole map when the sheet leaves no strip at all', () => {
    expect(fitPadding({ mapHeight: 640, insetBottom: 620, ornamentTop: 72 })).toBe(40);
  });
});

describe('nextBounds', () => {
  const at = (latitude: number, longitude: number): MapMarker => ({
    id: `${latitude},${longitude}`,
    kind: 'truck',
    coordinate: { latitude, longitude },
  });
  const fitted = boundsOf([at(36.8, 10.1), at(36.9, 10.3)]);

  it('stays put while the markers are inside what was fitted, or just past its edge', () => {
    expect(nextBounds(fitted, [at(36.81, 10.12), at(36.9, 10.3)])).toBeUndefined();
    expect(nextBounds(fitted, [at(36.795, 10.1), at(36.9, 10.3)])).toBeUndefined();
  });

  it('refits when a marker drives out of what was fitted', () => {
    expect(nextBounds(fitted, [at(36.75, 10.1), at(36.9, 10.3)])).toBeDefined();
    expect(nextBounds(fitted, [at(36.8, 10.1), at(36.9, 10.4)])).toBeDefined();
  });

  it('leaves room to spare around a marker that drove out', () => {
    const box = nextBounds(fitted, [at(36.75, 10.1), at(36.9, 10.3)])!;

    expect(box.south).toBeLessThan(36.75);
    expect(box.north).toBeGreaterThan(36.9);
  });

  it('refits when the markers have closed in on each other', () => {
    expect(nextBounds(fitted, [at(36.88, 10.26), at(36.9, 10.3)])).toBeDefined();
    // Closer along one axis only: the zoom would not change.
    expect(nextBounds(fitted, [at(36.8, 10.26), at(36.9, 10.3)])).toBeUndefined();
  });

  it('does not keep zooming in on markers that are already at the closest zoom', () => {
    const near = boundsOf([at(36.8, 10.1), at(36.802, 10.102)]);

    expect(nextBounds(near, [at(36.8015, 10.1015), at(36.802, 10.102)])).toBeUndefined();
  });
});

describe('nextBounds over a trip', () => {
  type Point = [latitude: number, longitude: number];
  const pickup: Point = [36.8, 10.2];
  const marker = (id: string, [latitude, longitude]: Point): MapMarker => ({
    id,
    kind: 'truck',
    coordinate: { latitude, longitude },
  });

  /** The truck's way to the pickup: `from` it, along a road that swings `swing` degrees. */
  function drive([dLat, dLng]: Point, swing: number) {
    const length = Math.hypot(dLat, dLng);
    return Array.from({ length: 1001 }, (_, i): Point => {
      const left = 1 - i / 1000;
      // Six bends, across the direction of travel.
      const off = swing * Math.sin((i / 1000) * 6 * 2 * Math.PI);
      return [
        pickup[0] + dLat * left - (dLng / length) * off,
        pickup[1] + dLng * left + (dLat / length) * off,
      ];
    });
  }

  it.each([
    ['east-west', [0, 0.15], 0.002],
    ['north-south', [0.15, 0], 0.002],
    ['diagonal', [0.1, 0.1], 0.002],
    ['nearly straight east-west', [0.001, 0.15], 0.0003],
    ['winding', [0.05, 0.12], 0.008],
    ['very winding', [0.05, 0.12], 0.012],
    ['short', [0.02, 0], 0.001],
  ] as [string, Point, number][])(
    'moves the camera a handful of times and ends up close: %s',
    (_name, from, swing) => {
      let fitted: Bounds | undefined;
      let moves = 0;
      for (const truck of drive(from, swing)) {
        const markers = [marker('pickup', pickup), marker('truck', truck)];
        const box = fitted ? nextBounds(fitted, markers) : boundsOf(markers);
        if (box) {
          fitted = box;
          moves += 1;
        }
      }

      expect(moves).toBeLessThanOrEqual(8);
      expect(Math.max(fitted!.east - fitted!.west, fitted!.north - fitted!.south)).toBeLessThan(
        0.012,
      );
    },
  );
});

describe('recenterPlace', () => {
  const place = (mapHeight: number, insetBottom: number, over: object = {}) =>
    recenterPlace({
      mapHeight,
      insetBottom,
      ornamentTop: 72,
      logoHeight: 68,
      direction: 'ltr',
      ...over,
    });

  it('sits just above the sheet at the end side, the other side in Arabic', () => {
    expect(place(640, 340)).toEqual({ side: 'end', physicalSide: 'right', bottom: 348 });
    expect(place(640, 340, { direction: 'rtl' })).toEqual({
      side: 'end',
      physicalSide: 'left',
      bottom: 348,
    });
  });

  it('goes to the start side when the logo reaches down to it, but not in Arabic', () => {
    // 640 - 448 leaves 192: the button's top would be at 136, under the logo's 140.
    expect(place(640, 448)).toEqual({ side: 'start', physicalSide: 'left', bottom: 456 });
    expect(place(640, 448, { direction: 'rtl' })).toMatchObject({ side: 'end' });
  });

  it('is not shown when the sheet leaves no room under the top bar', () => {
    // The top bar ends at 60; the button, its gap to the sheet and to the bar need 60.
    expect(place(640, 520)).not.toBeNull();
    expect(place(640, 521)).toBeNull();
    // A tall banner at large text.
    expect(place(640, 343, { ornamentTop: 260 })).toBeNull();
  });
});

describe('fitPadding beside the re-center button', () => {
  it.each([
    [640, 340],
    [640, 448],
    [640, 500],
  ])('keeps a whole marker beside it: %ipx map, %ipx sheet', (mapHeight, insetBottom) => {
    for (const buttonSide of ['left', 'right'] as const) {
      const padding = fitPadding({ mapHeight, insetBottom, buttonSide });
      // 8px from the edge, 48px of button and half the truck marker.
      expect(typeof padding === 'number' ? 0 : padding[buttonSide]).toBeGreaterThanOrEqual(73);
    }
  });
});
