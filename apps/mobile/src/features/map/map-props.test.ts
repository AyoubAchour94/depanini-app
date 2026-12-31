import { boundsOf, fitPadding, shouldRefit, type MapMarker } from './map-props';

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

describe('shouldRefit', () => {
  const at = (latitude: number, longitude: number): MapMarker => ({
    id: `${latitude},${longitude}`,
    kind: 'truck',
    coordinate: { latitude, longitude },
  });
  const fitted = boundsOf([at(36.8, 10.1), at(36.9, 10.3)]);

  it('stays put while the markers are inside what was fitted, or just past its edge', () => {
    expect(shouldRefit(fitted, [at(36.81, 10.12), at(36.9, 10.3)])).toBe(false);
    expect(shouldRefit(fitted, [at(36.795, 10.1), at(36.9, 10.3)])).toBe(false);
  });

  it('refits when a marker drives out of what was fitted', () => {
    expect(shouldRefit(fitted, [at(36.75, 10.1), at(36.9, 10.3)])).toBe(true);
    expect(shouldRefit(fitted, [at(36.8, 10.1), at(36.9, 10.4)])).toBe(true);
  });

  it('refits when the markers have closed in on each other', () => {
    expect(shouldRefit(fitted, [at(36.88, 10.26), at(36.9, 10.3)])).toBe(true);
    // Closer along one axis only: the zoom would not change.
    expect(shouldRefit(fitted, [at(36.8, 10.26), at(36.9, 10.3)])).toBe(false);
  });

  it('does not keep zooming in on markers that are already at the closest zoom', () => {
    const near = boundsOf([at(36.8, 10.1), at(36.802, 10.102)]);

    expect(shouldRefit(near, [at(36.8015, 10.1015), at(36.802, 10.102)])).toBe(false);
  });
});
