import { TUNIS_CENTER } from '@depanini/shared';
import Mapbox, { Camera, MapView, MarkerView } from '@rnmapbox/maps';
import { useContext, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme';

import { mapStyleUrl } from './map-style';
import { markerColors } from './marker-colors';
import { CLOSEST_SPAN, FIT_MAX_ZOOM, ORNAMENT_TOP, type TunisMapProps } from './map-props';
import { useMarkerFit } from './useMarkerFit';

const DEFAULT_ZOOM = 14;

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
  ornamentOffset = 0,
}: TunisMapProps) {
  const theme = useTheme();
  const ornamentTop = (useContext(SafeAreaInsetsContext)?.top ?? 0) + ORNAMENT_TOP + ornamentOffset;
  const camera = useRef<ComponentRef<typeof Camera>>(null);
  // Idempotent; must run before the native MapView mounts.
  void Mapbox.setAccessToken(accessToken);

  const [mapHeight, setMapHeight] = useState<number>();
  const onUserMove = useMarkerFit({
    markers,
    enabled: fitToMarkers,
    insetBottom: fitInsetBottom,
    mapHeight,
    ornamentTop,
    fit: (_points, { west, south, east, north }, padding) => {
      const [top, right, bottom, left] =
        typeof padding === 'number'
          ? [padding, padding, padding, padding]
          : [padding.top, padding.right, padding.bottom, padding.left];
      // One marker, or several on the same spot: a box that small would zoom to the rooftops.
      if (Math.max(east - west, north - south) < CLOSEST_SPAN) {
        camera.current?.setCamera({
          centerCoordinate: [(west + east) / 2, (south + north) / 2],
          zoomLevel: FIT_MAX_ZOOM,
          padding: {
            paddingTop: top,
            paddingRight: right,
            paddingBottom: bottom,
            paddingLeft: left,
          },
          animationDuration: 0,
        });
        return;
      }
      camera.current?.fitBounds(
        [east, north],
        [west, south],
        typeof padding === 'number' ? padding : [top, right, bottom, left],
        0,
      );
    },
  });

  return (
    // The wrapper reports the map's height: `MapView` keeps its own layout events.
    <View
      testID="map-frame"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}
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
