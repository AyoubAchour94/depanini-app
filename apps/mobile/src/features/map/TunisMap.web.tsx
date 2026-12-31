import 'mapbox-gl/dist/mapbox-gl.css';

import { TUNIS_CENTER } from '@depanini/shared';
import mapboxgl from 'mapbox-gl';
import { useEffect, useRef, useState } from 'react';

import { useTheme } from '@/theme/theme';

import { mapStyleUrl } from './map-style';
import { markerColors } from './marker-colors';
import { FIT_MAX_ZOOM, ORNAMENT_TOP, type TunisMapProps } from './map-props';
import { RecenterButton } from './RecenterButton';
import { useMarkerFit } from './useMarkerFit';

const DEFAULT_ZOOM = 14;
/** Mapbox GL stacks the logo and the attribution: this many px of height. */
const LOGO_HEIGHT = 68;
/** A double click that starts on the re-center button ends on the map within this (ms). */
const DOUBLE_CLICK_MS = 500;

function createMarkerElement(): HTMLDivElement {
  const el = document.createElement('div');
  Object.assign(el.style, {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '50%',
    borderStyle: 'solid',
    borderWidth: '3px',
  });
  return el;
}

/**
 * Web counterpart of TunisMap.tsx: the native Mapbox SDK doesn't run in a
 * browser, so the web build uses Mapbox GL JS with the same style, props and
 * behavior (no center pin of its own; see `CenterPin`).
 */
export function TunisMap({
  accessToken,
  center = TUNIS_CENTER,
  onCenterChange,
  markers,
  fitToMarkers,
  fitInsetBottom,
  recenterButton,
  ornamentOffset = 0,
}: TunisMapProps) {
  const theme = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const markerById = useRef(new Map<string, mapboxgl.Marker>());
  // Always call the latest callback without recreating the map.
  const onChange = useRef(onCenterChange);
  useEffect(() => {
    onChange.current = onCenterChange;
  });
  const initialCenter = useRef(center);
  // The map is created once; a later theme change restyles it in place (see below).
  const scheme = useRef(theme.scheme);

  useEffect(() => {
    if (!container.current) return;
    const instance = new mapboxgl.Map({
      accessToken,
      container: container.current,
      style: mapStyleUrl(scheme.current),
      center: [initialCenter.current.longitude, initialCenter.current.latitude],
      zoom: DEFAULT_ZOOM,
      // The sheet covers the bottom of the map, so the ornaments move to the top.
      logoPosition: 'top-right',
      attributionControl: false,
    });
    instance.addControl(new mapboxgl.AttributionControl({ compact: true }), 'top-right');
    instance.on('moveend', () => {
      const { lat, lng } = instance.getCenter();
      onChange.current?.({ latitude: lat, longitude: lng });
    });
    map.current = instance;
    const drawn = markerById.current;
    return () => {
      drawn.forEach((marker) => marker.remove());
      drawn.clear();
      map.current = null;
      instance.remove();
    };
  }, [accessToken]);

  // Switch the style in place: same map, same markers, no remount.
  const appliedScheme = useRef(theme.scheme);
  useEffect(() => {
    scheme.current = theme.scheme;
    if (appliedScheme.current === theme.scheme) return;
    appliedScheme.current = theme.scheme;
    const instance = map.current;
    if (!instance) return;
    // Mapbox GL throws when a style is swapped while another is still loading.
    const apply = () => instance.setStyle(mapStyleUrl(scheme.current));
    if (instance.isStyleLoaded()) apply();
    else instance.once('style.load', apply);
  }, [theme.scheme]);

  useEffect(() => {
    map.current?.jumpTo({ center: [center.longitude, center.latitude] });
  }, [center.latitude, center.longitude]);

  // One marker per id: create on first sight, move on update, remove when gone.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const drawn = markerById.current;
    const ids = new Set((markers ?? []).map((m) => m.id));
    drawn.forEach((marker, id) => {
      if (!ids.has(id)) {
        marker.remove();
        drawn.delete(id);
      }
    });
    for (const { id, kind, coordinate } of markers ?? []) {
      let marker = drawn.get(id);
      if (!marker) {
        const element = createMarkerElement();
        marker = new mapboxgl.Marker({ element }).setLngLat([0, 0]).addTo(instance);
        drawn.set(id, marker);
      }
      const element = marker.getElement();
      const size = kind === 'truck' ? 34 : 24;
      element.style.width = `${size}px`;
      element.style.height = `${size}px`;
      const colors = markerColors(kind, theme);
      element.style.backgroundColor = colors.fill;
      element.style.borderColor = colors.ring;
      element.style.color = colors.glyph;
      element.style.boxShadow = theme.shadow.float;
      element.textContent = kind === 'truck' ? '🚚' : '';
      marker.setLngLat([coordinate.longitude, coordinate.latitude]);
    }
  }, [markers, accessToken, theme]);

  // Mapbox GL only follows the window's size, not its container's (a header that hides
  // after the map is created, say): tell it, or it draws and fits for the old one.
  const [size, setSize] = useState<{ width: number; height: number }>();
  const mapHeight = size?.height;
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      // A screen out of view has no size: keep the last one.
      if (!element.clientWidth || !element.clientHeight) return;
      map.current?.resize();
      const { clientWidth: width, clientHeight: height } = element;
      setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [accessToken]);

  const { onUserMove, recenter } = useMarkerFit({
    markers,
    // Not before the map has a height: the margins for it are unknown, and Mapbox GL
    // refuses a fit whose padding does not fit.
    enabled: fitToMarkers && mapHeight !== undefined,
    insetBottom: fitInsetBottom,
    mapWidth: size?.width,
    mapHeight,
    ornamentTop: ORNAMENT_TOP + ornamentOffset,
    logoHeight: LOGO_HEIGHT,
    recenterButton,
    fit: (box, padding, atOnce) => {
      const { west, south, east, north } = box;
      map.current?.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding, maxZoom: FIT_MAX_ZOOM, ...(atOnce && { animate: false }) },
      );
      return { box, maxZoom: FIT_MAX_ZOOM };
    },
  });
  // When the re-center button was pressed: it is gone for the second click of a double click.
  const pressedAt = useRef(-Infinity);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    // Only gestures carry an original event; the camera moves made here don't.
    const onGesture = (e: object) => {
      if ('originalEvent' in e && e.originalEvent) onUserMove();
    };
    // Mapbox GL starts a mouse wheel's zoom without that event: take the wheel itself.
    const onWheel = (e: { originalEvent: WheelEvent }) => {
      if (e.originalEvent.deltaY) onUserMove();
    };
    const onDoubleClick = (e: { preventDefault: () => void }) => {
      if (Date.now() - pressedAt.current < DOUBLE_CLICK_MS) e.preventDefault();
    };
    instance.on('dragstart', onGesture);
    instance.on('zoomstart', onGesture);
    instance.on('wheel', onWheel);
    instance.on('dblclick', onDoubleClick);
    return () => {
      instance.off('dragstart', onGesture);
      instance.off('zoomstart', onGesture);
      instance.off('wheel', onWheel);
      instance.off('dblclick', onDoubleClick);
    };
  }, [accessToken, onUserMove]);

  return (
    <>
      <style>{`.mapboxgl-ctrl-top-left,.mapboxgl-ctrl-top-right{top:${ORNAMENT_TOP + ornamentOffset}px}`}</style>
      <div ref={container} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />
      {recenter ? (
        <RecenterButton
          {...recenter}
          onPress={() => {
            pressedAt.current = Date.now();
            recenter.onPress();
          }}
        />
      ) : null}
    </>
  );
}
