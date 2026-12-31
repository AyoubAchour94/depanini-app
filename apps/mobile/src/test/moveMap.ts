import { act, fireEvent, screen } from '@testing-library/react-native';

/**
 * Lays out the native map of a screen under test and moves it as a user's drag does, so
 * that a screen which asks for the re-center button shows it.
 */
export async function moveMap() {
  // As tall as the window of the tests, so that every screen's sheet leaves it room.
  await fireEvent(screen.getByTestId('map-frame'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 1334 } },
  });
  await act(async () =>
    screen.getByTestId('mapbox-map').props.onCameraChanged({ gestures: { isGestureActive: true } }),
  );
}
