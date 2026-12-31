import { useCallback, useEffect, useRef } from 'react';

import {
  boundsOf,
  fitPadding,
  markerIdsKey,
  shouldRefit,
  type Bounds,
  type MapMarker,
} from './map-props';

/**
 * When `TunisMap` (native and web) fits its camera to the markers; see
 * `TunisMapProps.fitToMarkers`. `fit` moves the camera. Call the result when the
 * user moves the map.
 */
export function useMarkerFit({
  markers,
  enabled,
  insetBottom,
  mapHeight,
  ornamentTop,
  fit,
}: {
  markers: MapMarker[] | undefined;
  enabled: boolean | undefined;
  insetBottom: number | undefined;
  /** Unknown until the map is laid out. */
  mapHeight: number | undefined;
  ornamentTop: number;
  fit: (markers: MapMarker[], bounds: Bounds, padding: ReturnType<typeof fitPadding>) => void;
}) {
  // Read the coordinates and `fit` through a ref: a moved marker alone must not refit.
  const latest = useRef({ markers, fit });
  const fitted = useRef<Bounds>(undefined);
  const userMoved = useRef(false);
  const fittedIds = useRef<string>(undefined);

  const run = useCallback(() => {
    const { markers: points = [], fit: move } = latest.current;
    if (!enabled || points.length === 0) return;
    const bounds = boundsOf(points);
    fitted.current = bounds;
    move(points, bounds, fitPadding({ insetBottom, mapHeight, ornamentTop }));
  }, [enabled, insetBottom, mapHeight, ornamentTop]);

  useEffect(() => {
    latest.current = { markers, fit };
  });

  const idsKey = markerIdsKey(markers);
  useEffect(() => {
    // A new route is shown whatever the user did with the last one.
    if (fittedIds.current !== idsKey) userMoved.current = false;
    fittedIds.current = idsKey;
    if (!userMoved.current) run();
  }, [idsKey, run]);

  useEffect(() => {
    const points = latest.current.markers ?? [];
    if (userMoved.current || !fitted.current || points.length === 0) return;
    if (shouldRefit(fitted.current, points)) run();
  }, [markers, run]);

  return useCallback(() => {
    userMoved.current = true;
  }, []);
}
