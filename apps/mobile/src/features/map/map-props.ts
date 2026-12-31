import type { LatLng } from '@depanini/shared';

export type MapMarkerKind = 'pickup' | 'dropoff' | 'truck';

/** A point drawn on the map. Keep `id` stable: a changed `coordinate` moves the marker with that id. */
export interface MapMarker {
  id: string;
  kind: MapMarkerKind;
  coordinate: LatLng;
}

/** The props of `TunisMap` (native) and `TunisMap.web`; keep both implementations on this one interface. */
export interface TunisMapProps {
  accessToken: string;
  /** The coordinate to show at the center of the map. Changing it moves the map there. */
  center?: LatLng;
  /** Called with the center coordinate after the map stops moving (a drag or a recenter). */
  onCenterChange?: (center: LatLng) => void;
  /**
   * Fixed points to draw (pickup, drop-off, truck). Unset or empty keeps the
   * center-pin mode. With markers, callers should not render `CenterPin`.
   */
  markers?: MapMarker[];
  /**
   * Fit the camera to all markers: when the set of marker ids changes, when the map or
   * the sheet changes height, and when a moved marker calls for it (`shouldRefit`), but
   * not on every coordinate update. After the user moves the map, only a new set of ids does.
   */
  fitToMarkers?: boolean;
  /** Height (px) of what covers the bottom of the map (the sheet); the fit keeps the markers above it. */
  fitInsetBottom?: number;
  /** Extra px to move the Mapbox logo and attribution down, for a tall banner in the top row (the driver's navigation banner). */
  ornamentOffset?: number;
}

/** Padding (px) around the markers when fitting the camera. */
export const FIT_PADDING = 60;
/** Closest zoom the fit may reach, so a single marker doesn't zoom to rooftops. */
export const FIT_MAX_ZOOM = 15;

/** Changes only when markers are added or removed, not when one moves. */
export function markerIdsKey(markers: MapMarker[] | undefined): string {
  return (markers ?? [])
    .map((m) => m.id)
    .sort()
    .join('|');
}

/**
 * Distance (px) from the top of the map to its Mapbox logo and attribution.
 * They sit at the end of the screen under the floating controls, not at the bottom where the sheet is.
 */
export const ORNAMENT_TOP = 72;

/** The strip (px) between the paddings that the margins are shrunk to keep for the markers. */
const FIT_ROOM = 80;
const FIT_LESS_ROOM = 40;
const FIT_LEAST_ROOM = 24;
/** From the top of the logo to the center of a marker under it, its margin included. */
const UNDER_LOGO = 52;
/** Half the truck marker and a gap: the least a marker's center keeps from an edge. */
const MARKER_CLEARANCE = 24;

/**
 * The padding of a fit: `FIT_PADDING` all around. With `insetBottom` px of the map
 * covered by a sheet, the markers also stay clear of the sheet and, at the top, of
 * the floating controls and the Mapbox logo, which starts `ornamentTop` px down.
 *
 * On a short phone or under a tall sheet those margins would leave no room, and the
 * map would not fit at all (web), or fit into a sliver (native). Given the map's
 * height they shrink: first to what a marker needs, then into the logo's row, beside
 * the logo. With no strip left at all, the whole route is shown on the whole map.
 */
export function fitPadding({
  insetBottom = 0,
  mapHeight,
  ornamentTop = ORNAMENT_TOP,
}: { insetBottom?: number; mapHeight?: number; ornamentTop?: number } = {}) {
  if (insetBottom <= 0) return FIT_PADDING;
  const padding = (top: number, bottom: number, right = FIT_PADDING, left = FIT_PADDING) => ({
    top,
    right,
    bottom: insetBottom + bottom,
    left,
  });
  const comfortable = padding(ornamentTop + UNDER_LOGO, FIT_PADDING);
  if (!mapHeight) return comfortable;
  const room = (p: { top: number; bottom: number }) => mapHeight - p.top - p.bottom;
  if (room(comfortable) >= FIT_ROOM) return comfortable;
  // Still under the logo, with only a marker's margin above the sheet.
  const tight = padding(ornamentTop + UNDER_LOGO, MARKER_CLEARANCE);
  if (room(tight) >= FIT_LESS_ROOM) return tight;
  // Under the top row only, so the right side has to clear the logo and the attribution.
  const besideLogo = padding(ornamentTop + 8, MARKER_CLEARANCE, 150, 40);
  return room(besideLogo) >= FIT_LEAST_ROOM ? besideLogo : 40;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** The box around the markers (at least one). */
export function boundsOf(markers: MapMarker[]): Bounds {
  const lngs = markers.map((m) => m.coordinate.longitude);
  const lats = markers.map((m) => m.coordinate.latitude);
  return {
    west: Math.min(...lngs),
    south: Math.min(...lats),
    east: Math.max(...lngs),
    north: Math.max(...lats),
  };
}

/** A box smaller than this (degrees, about 500 m) is shown at the closest zoom. */
export const CLOSEST_SPAN = 0.005;

/**
 * Whether the camera fitted to `fitted` should be fitted to the markers again: one
 * has left that box (by more than a tenth of it), or they have closed in to under
 * half of it both ways, so the map can zoom in.
 */
export function shouldRefit(fitted: Bounds, markers: MapMarker[]): boolean {
  const now = boundsOf(markers);
  const width = fitted.east - fitted.west;
  const height = fitted.north - fitted.south;
  const slackX = Math.max(width * 0.1, 0.001);
  const slackY = Math.max(height * 0.1, 0.001);
  if (
    now.west < fitted.west - slackX ||
    now.east > fitted.east + slackX ||
    now.south < fitted.south - slackY ||
    now.north > fitted.north + slackY
  ) {
    return true;
  }
  return (
    Math.max(width, height) > CLOSEST_SPAN &&
    now.east - now.west < width / 2 &&
    now.north - now.south < height / 2
  );
}
