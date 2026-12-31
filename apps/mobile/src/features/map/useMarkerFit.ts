import { useCallback, useEffect, useRef, useState } from 'react';

import { useDirection } from '@/i18n/direction';

import {
  boundsOf,
  fitPadding,
  hasSlippedOut,
  markerIdsKey,
  nextBounds,
  recenterPlace,
  tallEnough,
  type Bounds,
  type FittedCamera,
  type MapMarker,
} from './map-props';

/**
 * When `TunisMap` (native and web) fits its camera to the markers; see
 * `TunisMapProps.fitToMarkers`. `fit` moves the camera and returns the box it
 * showed. Call `onUserMove` when the user moves the map; `recenter` is then the
 * place of the button that brings the markers back, and what it does.
 */
export function useMarkerFit({
  markers,
  enabled,
  insetBottom,
  mapWidth,
  mapHeight,
  ornamentTop,
  logoHeight,
  recenterButton,
  fit,
}: {
  markers: MapMarker[] | undefined;
  enabled: boolean | undefined;
  insetBottom: number | undefined;
  /** Unknown, like the height, until the map is laid out. */
  mapWidth: number | undefined;
  mapHeight: number | undefined;
  ornamentTop: number;
  /** How far the Mapbox logo and attribution reach below `ornamentTop`. */
  logoHeight: number;
  recenterButton: boolean | undefined;
  fit: (
    bounds: Bounds,
    padding: ReturnType<typeof fitPadding>,
    /** The button's fit, which must not be animated: a second click would stop it half way. */
    atOnce: boolean,
  ) => Pick<FittedCamera, 'box' | 'maxZoom'>;
}) {
  const direction = useDirection();
  // No button where the route is fitted on the whole map: it could be on a marker.
  const place =
    recenterButton &&
    mapHeight &&
    typeof fitPadding({ insetBottom, mapHeight, ornamentTop }) !== 'number'
      ? recenterPlace({ mapHeight, insetBottom, ornamentTop, logoHeight, direction })
      : null;
  const buttonSide = place?.physicalSide;
  // Without room for its button nothing could turn following back on: it stays on.
  const stranded = !!recenterButton && !!mapHeight && !place;

  // Read the coordinates and `fit` through a ref: a moved marker alone must not refit.
  const latest = useRef({ markers, fit, stranded });
  const fitted = useRef<Bounds>(undefined);
  const camera = useRef<FittedCamera>(undefined);
  const userMoved = useRef(false);
  const fittedIds = useRef<string>(undefined);

  const run = useCallback(
    (box?: Bounds, atOnce = false) => {
      const { markers: points = [], fit: move } = latest.current;
      if (!enabled || points.length === 0) return;
      const bounds = box ?? boundsOf(points);
      fitted.current = bounds;
      const padding = fitPadding({ insetBottom, mapHeight, ornamentTop, buttonSide });
      camera.current = {
        ...move(tallEnough(bounds), padding, atOnce),
        padding,
        markers: points,
      };
    },
    [enabled, insetBottom, mapHeight, ornamentTop, buttonSide],
  );

  useEffect(() => {
    latest.current = { markers, fit, stranded };
  });

  const idsKey = markerIdsKey(markers);
  // The route the user moved away from: its button goes when a new one is shown.
  const [movedFrom, setMovedFrom] = useState<string>();
  if (movedFrom !== undefined && (movedFrom !== idsKey || stranded)) setMovedFrom(undefined);

  useEffect(() => {
    // A new route is shown whatever the user did with the last one.
    if (fittedIds.current !== idsKey || stranded) userMoved.current = false;
    fittedIds.current = idsKey;
    if (!userMoved.current) run();
  }, [idsKey, run, stranded]);

  useEffect(() => {
    const points = latest.current.markers ?? [];
    if (userMoved.current || !fitted.current || points.length === 0) return;
    const slipped =
      !!camera.current &&
      !!mapWidth &&
      !!mapHeight &&
      hasSlippedOut(points, camera.current, {
        width: mapWidth,
        height: mapHeight,
        insetBottom,
        ornamentTop,
      });
    const box = nextBounds(fitted.current, points, slipped);
    if (box) run(box);
  }, [markers, run, mapWidth, mapHeight, insetBottom, ornamentTop]);

  const onUserMove = useCallback(() => {
    if (latest.current.stranded) return;
    userMoved.current = true;
    setMovedFrom(fittedIds.current);
  }, []);

  const onPress = () => {
    userMoved.current = false;
    setMovedFrom(undefined);
    run(undefined, true);
  };
  const shown = place && enabled && markers?.length && movedFrom === idsKey;

  return { onUserMove, recenter: shown ? { ...place, onPress } : null };
}
