import { TUNIS_CENTER } from '@depanini/shared';
import Mapbox, { Camera, MapView, MarkerView } from '@rnmapbox/maps';
import { useContext, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme';

import { mapStyleUrl } from './map-style';
import { markerColors } from './marker-colors';
import { FIT_MAX_ZOOM, ORNAMENT_TOP, widenBounds, type TunisMapProps } from './map-props';
import { RecenterButton } from './RecenterButton';
import { useMarkerFit } from './useMarkerFit';

const DEFAULT_ZOOM = 14;
/** The logo and the attribution are side by side on this many px of height. */
const LOGO_HEIGHT = 32;

/**
 * Full-screen Mapbox map. It draws no center pin of its own: screens put a
 * `CenterPin` over it and read the coordinate under the pin from `onCenterChange`.
 * With `markers`, it draws those instead (callers then skip `CenterPin`).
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
  const ornamentTop = (useContext(SafeAreaInsetsContext)?.top ?? 0) + ORNAMENT_TOP + ornamentOffset;
  const camera = useRef<ComponentRef<typeof Camera>>(null);
  // Idempotent; must run before the native MapView mounts.
  void Mapbox.setAccessToken(accessToken);

  const [size, setSize] = useState<{ width: number; height: number }>();
  const { onUserMove, recenter } = useMarkerFit({
    markers,
    enabled: fitToMarkers,
    insetBottom: fitInsetBottom,
    mapWidth: size?.width,
    mapHeight: size?.height,
    ornamentTop,
    logoHeight: LOGO_HEIGHT,
    recenterButton,
    // Only ever `fitBounds`: a camera stop with a center and a padding leaves that padding
    // on the native camera, and the next fit adds its own on top of it.
    fit: (bounds, padding) => {
      const box = widenBounds(bounds);
      const { west, south, east, north } = box;
      camera.current?.fitBounds(
        [east, north],
        [west, south],
        typeof padding === 'number'
          ? padding
          : [padding.top, padding.right, padding.bottom, padding.left],
        0,
      );
      // `widenBounds` caps the zoom on a phone; the number only bounds the prediction.
      return { box, maxZoom: FIT_MAX_ZOOM + 1 };
    },
  });

  return (
    // The wrapper reports the map's size: `MapView` keeps its own layout events.
    <View
      testID="map-frame"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
      }}
    >
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={mapStyleUrl(theme.scheme)}
        // The sheet covers the bottom of the map, so the ornaments move to the top.
        logoPosition={{ top: ornamentTop, right: 8 }}
        attributionPosition={{ top: ornamentTop, right: 104 }}
        onCameraChanged={(state) => {
          if (state.gestures.isGestureActive) onUserMove();
        }}
        onMapIdle={(state) => {
          // Mapbox reports [longitude, latitude].
          const [longitude, latitude] = state.properties.center;
          if (longitude !== undefined && latitude !== undefined) {
            onCenterChange?.({ latitude, longitude });
          }
        }}
      >
        <Camera
          ref={camera}
          centerCoordinate={[center.longitude, center.latitude]}
          zoomLevel={DEFAULT_ZOOM}
          animationMode="none"
        />
        {(markers ?? []).map(({ id, kind, coordinate }) => {
          const colors = markerColors(kind, theme);
          return (
            <MarkerView key={id} coordinate={[coordinate.longitude, coordinate.latitude]}>
              <View
                testID={`marker-${id}`}
                style={[
                  styles.marker,
                  kind === 'truck' && styles.truck,
                  {
                    backgroundColor: colors.fill,
                    borderColor: colors.ring,
                    boxShadow: theme.shadow.float,
                  },
                ]}
              >
                {kind === 'truck' ? <Text style={{ color: colors.glyph }}>🚚</Text> : null}
              </View>
            </MarkerView>
          );
        })}
      </MapView>
      {recenter ? <RecenterButton {...recenter} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  truck: { width: 34, height: 34, borderRadius: 17 },
});
