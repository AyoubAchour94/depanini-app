import { haversineM, type LatLng } from '@depanini/shared';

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
   * the sheet changes height, and when a moved marker calls for it (`nextBounds`), but
   * not on every coordinate update. After the user moves the map, only a new set of ids does.
   */
  fitToMarkers?: boolean;
  /** Height (px) of what covers the bottom of the map (the sheet); the fit keeps the markers above it. */
  fitInsetBottom?: number;
  /**
   * With `fitToMarkers`: once the user has moved the map, show a button that fits all
   * markers again and turns following back on.
   */
  recenterButton?: boolean;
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
/** The top bar (back, pill or banner) ends this far above the logo. */
const TOP_BAR_GAP = 12;

/** The strip (px) between the paddings that the margins are shrunk to keep for the markers. */
const FIT_ROOM = 80;
const FIT_LESS_ROOM = 40;
const FIT_LEAST_ROOM = 24;
/** From the top of the logo to the center of a marker under it, its margin included. */
const UNDER_LOGO = 52;
/** Half the truck marker and a gap: the least a marker's center keeps from an edge. */
const MARKER_CLEARANCE = 24;

/** The re-center button: a round floating control, and its distance from the sheet and the side. */
const RECENTER_SIZE = 48;
export const RECENTER_GAP = 8;
/** What the markers keep free on the button's side: the button and a whole marker beside it. */
const BESIDE_BUTTON = RECENTER_GAP + RECENTER_SIZE + 20;

/**
 * Where the re-center button goes: just above the sheet at the end side, or at the start
 * side when the Mapbox logo and attribution (physically at the top right, `logoHeight`
 * tall) reach that far down. Null when the sheet leaves no room under the top bar.
 */
export function recenterPlace({
  mapHeight,
  insetBottom = 0,
  ornamentTop,
  logoHeight,
  direction,
}: {
  mapHeight: number;
  insetBottom?: number;
  ornamentTop: number;
  logoHeight: number;
  direction: 'ltr' | 'rtl';
}): { side: 'start' | 'end'; physicalSide: 'left' | 'right'; bottom: number } | null {
  const bottom = insetBottom + RECENTER_GAP;
  const top = mapHeight - bottom - RECENTER_SIZE;
  // A sliver of map stays between the top bar and the button.
  if (top < ornamentTop - TOP_BAR_GAP + 4) return null;
  // Right to left, the end side is the left one, which the logo is never on.
  const underLogo = direction === 'ltr' && top < ornamentTop + logoHeight;
  const side = underLogo ? 'start' : 'end';
  const physicalSide = (side === 'end') === (direction === 'ltr') ? 'right' : 'left';
  return { side, physicalSide, bottom };
}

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
  buttonSide,
}: {
  insetBottom?: number;
  mapHeight?: number;
  ornamentTop?: number;
  /** The side the re-center button takes, if there is one: the markers stay beside it. */
  buttonSide?: 'left' | 'right';
} = {}) {
  if (insetBottom <= 0) return FIT_PADDING;
  const padding = (top: number, bottom: number, right = FIT_PADDING, left = FIT_PADDING) => ({
    top,
    right: buttonSide === 'right' ? Math.max(right, BESIDE_BUTTON) : right,
    bottom: insetBottom + bottom,
    left: buttonSide === 'left' ? Math.max(left, BESIDE_BUTTON) : left,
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

/** The least height (degrees, about 330 m) a fit shows. */
const LEAST_HEIGHT = 0.003;

/**
 * `bounds`, made at least `LEAST_HEIGHT` tall around its middle. Markers close together
 * would otherwise be drawn so large in a thin strip of free map that a parked truck's GPS
 * noise, which does not move the camera, takes it under the sheet.
 */
export function tallEnough(bounds: Bounds): Bounds {
  if (bounds.north - bounds.south >= LEAST_HEIGHT) return bounds;
  const middle = (bounds.south + bounds.north) / 2;
  return { ...bounds, south: middle - LEAST_HEIGHT / 2, north: middle + LEAST_HEIGHT / 2 };
}

const largerSide = ({ west, south, east, north }: Bounds) => Math.max(east - west, north - south);

/**
 * `bounds`, widened around its middle when it is so small that fitting it would zoom
 * to the rooftops (one marker, or several on the same spot). The width is what limits
 * the zoom on a phone, above a sheet that may leave only a thin strip.
 */
export function widenBounds(bounds: Bounds): Bounds {
  if (largerSide(bounds) >= CLOSEST_SPAN) return bounds;
  const { west, south, east, north } = bounds;
  const lng = (west + east) / 2;
  const lat = (south + north) / 2;
  const height = Math.max(north - south, CLOSEST_SPAN / 10);
  return {
    west: lng - CLOSEST_SPAN / 2,
    east: lng + CLOSEST_SPAN / 2,
    south: lat - height / 2,
    north: lat + height / 2,
  };
}

/** A fit as it was made: the box and padding given to the map, and the markers then. */
export interface FittedCamera {
  box: Bounds;
  padding: ReturnType<typeof fitPadding>;
  /** The closest zoom the fit was allowed, if it was capped. */
  maxZoom?: number;
  markers: MapMarker[];
}

/**
 * A marker that has driven less than this (m) since the fit does not count as slipped:
 * the fixes of a parked truck, each up to 50 m off, are no farther apart.
 */
const GPS_NOISE_M = 100;
/** From a marker's center to its edge. */
const markerRadius = (kind: MapMarkerKind) => (kind === 'truck' ? 17 : 12);

/** Web Mercator, the world as a square of side 1, which Mapbox draws 512 * 2^zoom px wide. */
function mercator({ latitude, longitude }: LatLng): [number, number] {
  const sin = Math.sin((latitude * Math.PI) / 180);
  return [(longitude + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

/**
 * Whether a marker that drove on is now partly under the sheet or the top bar, or off
 * the sides of the map: where it is drawn on the camera of the fit. The slack of
 * `nextBounds` is a share of the box's larger side, which on the thin side of a route
 * can be more than the margin there.
 */
export function hasSlippedOut(
  markers: MapMarker[],
  fitted: FittedCamera,
  {
    width,
    height,
    insetBottom = 0,
    ornamentTop,
  }: { width: number; height: number; insetBottom?: number; ornamentTop: number },
): boolean {
  const { box, padding, maxZoom = 22 } = fitted;
  // One number all around: there is no sheet, or no strip of free map to keep to.
  if (typeof padding === 'number') return false;
  const [west, north] = mercator({ latitude: box.north, longitude: box.west });
  const [east, south] = mercator({ latitude: box.south, longitude: box.east });
  const roomX = width - padding.left - padding.right;
  const roomY = height - padding.top - padding.bottom;
  const scale = Math.min(roomX / (east - west), roomY / (south - north), 512 * 2 ** maxZoom);
  return markers.some(({ id, kind, coordinate }) => {
    const before = fitted.markers.find((m) => m.id === id);
    if (before && haversineM(before.coordinate, coordinate) <= GPS_NOISE_M) return false;
    const [x, y] = mercator(coordinate);
    const px = padding.left + roomX / 2 + (x - (west + east) / 2) * scale;
    const py = padding.top + roomY / 2 + (y - (north + south) / 2) * scale;
    const radius = markerRadius(kind);
    return (
      px < radius ||
      px > width - radius ||
      py < ornamentTop - TOP_BAR_GAP + radius ||
      py > height - insetBottom - radius
    );
  });
}

/**
 * The box to fit next, or nothing while the camera fitted to `fitted` still does.
 * It does until a marker has `slipped` out of the free part of the map
 * (`hasSlippedOut`), leaves that box by more than a tenth of its larger side, or
 * the markers close in to under a third of that side, so the map can zoom in. Both
 * go by the larger side: on an almost straight east-west or north-south route the
 * other one is next to nothing, and every bend of the road would move the camera.
 */
export function nextBounds(
  fitted: Bounds,
  markers: MapMarker[],
  slipped = false,
): Bounds | undefined {
  const now = boundsOf(markers);
  const side = largerSide(fitted);
  const slack = Math.max(side * 0.1, 0.001);
  if (
    slipped ||
    now.west < fitted.west - slack ||
    now.east > fitted.east + slack ||
    now.south < fitted.south - slack ||
    now.north > fitted.north + slack
  ) {
    // Some room to spare, so that the next bend stays inside.
    const room = Math.max(largerSide(now), CLOSEST_SPAN) * 0.15;
    return {
      west: now.west - room,
      south: now.south - room,
      east: now.east + room,
      north: now.north + room,
    };
  }
  return side > CLOSEST_SPAN && largerSide(now) < side / 3 ? now : undefined;
}
