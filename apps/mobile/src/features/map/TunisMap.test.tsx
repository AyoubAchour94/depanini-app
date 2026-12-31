import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useColorScheme } from 'react-native';

import { i18n } from '@/i18n';

import type { MapMarker, TunisMapProps } from './map-props';
import { TunisMap } from './TunisMap';

const mockFitBounds = jest.fn();
const mockSetCamera = jest.fn();

jest.mock('@rnmapbox/maps', () => {
  const { createElement, forwardRef, useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { setAccessToken: jest.fn(async () => null), StyleURL: { Street: 'street' } },
    MapView: ({
      children,
      styleURL,
      onCameraChanged,
    }: {
      children: unknown;
      styleURL: string;
      onCameraChanged?: (state: object) => void;
    }) =>
      createElement(
        View,
        { testID: 'mapbox-map', accessibilityLabel: styleURL, onCameraChanged },
        children,
      ),
    Camera: forwardRef((_props: object, ref: unknown) => {
      useImperativeHandle(ref, () => ({ fitBounds: mockFitBounds, setCamera: mockSetCamera }));
      return null;
    }),
    MarkerView: ({ children, coordinate }: { children: unknown; coordinate: number[] }) =>
      createElement(
        View,
        { testID: 'marker-view', accessibilityLabel: coordinate.join(',') },
        children,
      ),
  };
});

const pickup: MapMarker = {
  id: 'pickup',
  kind: 'pickup',
  coordinate: { latitude: 36.8, longitude: 10.18 },
};
const truck: MapMarker = {
  id: 'truck',
  kind: 'truck',
  coordinate: { latitude: 36.82, longitude: 10.2 },
};

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  default: jest.fn(() => 'light'),
}));

describe('TunisMap (native)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('follows the theme with the light and dark Mapbox styles', async () => {
    const scheme = jest.mocked(useColorScheme);
    scheme.mockReturnValue('light');
    const { rerender } = await render(<TunisMap accessToken="pk.test" />);
    expect(screen.getByTestId('mapbox-map').props.accessibilityLabel).toBe(
      'mapbox://styles/mapbox/streets-v12',
    );

    scheme.mockReturnValue('dark');
    await rerender(<TunisMap accessToken="pk.test" />);
    expect(screen.getByTestId('mapbox-map').props.accessibilityLabel).toBe(
      'mapbox://styles/mapbox/dark-v11',
    );
  });

  it('renders no markers and never fits the camera without markers', async () => {
    await render(<TunisMap accessToken="pk.test" fitToMarkers />);

    expect(screen.queryAllByTestId('marker-view')).toHaveLength(0);
    expect(mockFitBounds).not.toHaveBeenCalled();
    expect(mockSetCamera).not.toHaveBeenCalled();
  });

  it('renders one marker view per marker', async () => {
    await render(<TunisMap accessToken="pk.test" markers={[pickup, truck]} />);

    expect(screen.getAllByTestId('marker-view')).toHaveLength(2);
    expect(screen.getByTestId('marker-truck')).toBeOnTheScreen();
  });

  it('moves the same marker when its coordinate changes', async () => {
    const { rerender } = await render(<TunisMap accessToken="pk.test" markers={[pickup, truck]} />);
    await rerender(
      <TunisMap
        accessToken="pk.test"
        markers={[pickup, { ...truck, coordinate: { latitude: 36.81, longitude: 10.19 } }]}
      />,
    );

    expect(screen.getAllByTestId('marker-view')).toHaveLength(2);
    expect(screen.getByLabelText('10.19,36.81')).toBeOnTheScreen();
  });

  it('removes a marker when its id disappears', async () => {
    const { rerender } = await render(<TunisMap accessToken="pk.test" markers={[pickup, truck]} />);
    await rerender(<TunisMap accessToken="pk.test" markers={[pickup]} />);

    expect(screen.getAllByTestId('marker-view')).toHaveLength(1);
    expect(screen.queryByTestId('marker-truck')).toBeNull();
  });

  it('fits the camera when the set of ids changes, not when a coordinate moves', async () => {
    const { rerender } = await render(
      <TunisMap accessToken="pk.test" markers={[pickup]} fitToMarkers />,
    );
    // A single marker is fitted in a small box around it, not in a zero-size one.
    expect(mockFitBounds).toHaveBeenCalledTimes(1);
    expect(mockFitBounds).toHaveBeenLastCalledWith(
      [expect.closeTo(10.1825), expect.closeTo(36.8015, 4)],
      [expect.closeTo(10.1775), expect.closeTo(36.7985, 4)],
      60,
      0,
    );

    await rerender(
      <TunisMap
        accessToken="pk.test"
        markers={[{ ...pickup, coordinate: { latitude: 36.8002, longitude: 10.1802 } }]}
        fitToMarkers
      />,
    );
    expect(mockFitBounds).toHaveBeenCalledTimes(1);

    await rerender(<TunisMap accessToken="pk.test" markers={[pickup, truck]} fitToMarkers />);
    expect(mockFitBounds).toHaveBeenCalledTimes(2);
    expect(mockFitBounds).toHaveBeenLastCalledWith([10.2, 36.82], [10.18, 36.8], 60, 0);
  });

  const layout = (height: number) =>
    fireEvent(screen.getByTestId('map-frame'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 414, height } },
    });
  const route = (latitude = 36.82) => (
    <TunisMap
      accessToken="pk.test"
      markers={[pickup, { ...truck, coordinate: { latitude, longitude: 10.2 } }]}
      fitToMarkers
      fitInsetBottom={515}
    />
  );

  it('fits a lone marker above the sheet without ever setting padding on the camera', async () => {
    await render(
      <TunisMap accessToken="pk.test" markers={[pickup]} fitToMarkers fitInsetBottom={400} />,
    );

    expect(mockFitBounds).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      [124, 60, 460, 60],
      0,
    );
    expect(mockSetCamera).not.toHaveBeenCalled();
  });

  it('fits again with the margins of the map once it is laid out, and when its height changes', async () => {
    await render(route());

    await layout(736);
    expect(mockFitBounds).toHaveBeenLastCalledWith(
      [10.2, 36.82],
      [10.18, 36.8],
      [124, 60, 539, 60],
      0,
    );
    const calls = mockFitBounds.mock.calls.length;
    await layout(736);
    expect(mockFitBounds).toHaveBeenCalledTimes(calls);
  });

  it('fits again when a marker drives out of view, but not after the user moved the map', async () => {
    const { rerender } = await render(route());
    await rerender(route(36.9));
    expect(mockFitBounds).toHaveBeenCalledTimes(2);

    await act(async () =>
      screen.getByTestId('mapbox-map').props.onCameraChanged({
        gestures: { isGestureActive: true },
      }),
    );
    await rerender(route(36.95));
    expect(mockFitBounds).toHaveBeenCalledTimes(2);
  });

  it('does not zoom to the rooftops when the truck is at the pickup', async () => {
    await render(
      <TunisMap
        accessToken="pk.test"
        markers={[pickup, { ...truck, coordinate: { latitude: 36.8001, longitude: 10.1801 } }]}
        fitToMarkers
      />,
    );

    const [[east], [west]] = mockFitBounds.mock.lastCall as [number[], number[]];
    expect(east! - west!).toBeCloseTo(0.005);
    expect(mockSetCamera).not.toHaveBeenCalled();
  });

  describe('re-center button', () => {
    const button = () => screen.queryByRole('button', { name: 'Recenter the map' });
    const gesture = (isGestureActive: boolean) =>
      act(async () =>
        screen.getByTestId('mapbox-map').props.onCameraChanged({ gestures: { isGestureActive } }),
      );
    const view = (props: Partial<TunisMapProps> = {}) => (
      <TunisMap
        accessToken="pk.test"
        markers={[pickup, truck]}
        fitToMarkers
        fitInsetBottom={340}
        recenterButton
        {...props}
      />
    );
    const moved = [pickup, { ...truck, coordinate: { latitude: 36.9, longitude: 10.3 } }];

    afterEach(async () => {
      await act(async () => void (await i18n.changeLanguage('en')));
    });

    it('appears only after the user moved the map', async () => {
      await render(view());
      await layout(736);
      expect(button()).toBeNull();

      // Its own camera moves are not the user's.
      await gesture(false);
      expect(button()).toBeNull();

      await gesture(true);
      expect(button()).toBeOnTheScreen();
      expect(screen.getByTestId('recenter-end')).toHaveStyle({ bottom: 348, end: 8 });
    });

    it('fits all markers where they are now, follows again and goes away when tapped', async () => {
      const { rerender } = await render(view());
      await layout(736);
      await gesture(true);
      await rerender(view({ markers: moved }));
      mockFitBounds.mockClear();

      await fireEvent.press(button()!);

      expect(mockFitBounds).toHaveBeenCalledTimes(1);
      expect(mockFitBounds).toHaveBeenLastCalledWith(
        [10.3, 36.9],
        [10.18, 36.8],
        [124, 76, 400, 60],
        0,
      );
      expect(button()).toBeNull();

      await rerender(view());
      expect(mockFitBounds).toHaveBeenCalledTimes(2);
    });

    it('goes away when a new set of markers is shown', async () => {
      const { rerender } = await render(view());
      await layout(736);
      await gesture(true);

      await rerender(view({ markers: [pickup] }));
      expect(button()).toBeNull();
      await rerender(view());
      expect(button()).toBeNull();
    });

    it.each([
      ['fr', 'Recentrer la carte', 'right'],
      ['ar', 'إعادة توسيط الخريطة', 'left'],
    ])('is named and placed for %s', async (language, name, side) => {
      await act(async () => void (await i18n.changeLanguage(language)));
      await render(view());
      await layout(736);
      await gesture(true);

      expect(screen.getByRole('button', { name })).toBeOnTheScreen();
      const [, right, , left] = mockFitBounds.mock.lastCall![2] as number[];
      expect({ right, left }).toMatchObject({ [side]: 76 });
    });

    it('keeps following while there is no room for the button', async () => {
      const { rerender } = await render(view());
      await layout(736);
      await gesture(true);
      expect(button()).toBeOnTheScreen();

      // The sheet takes the room, then a drag on what is left of the map.
      await rerender(view({ fitInsetBottom: 700 }));
      expect(button()).toBeNull();
      await gesture(true);
      mockFitBounds.mockClear();
      await rerender(view({ fitInsetBottom: 700, markers: moved }));
      expect(mockFitBounds).toHaveBeenCalledTimes(1);

      // Room again: still following, so there is nothing to tap.
      await rerender(view({ markers: moved }));
      expect(button()).toBeNull();
    });

    it.each([
      ['a screen without it', { recenterButton: false }],
      ['the center pin', { markers: undefined, fitToMarkers: false }],
      ['a map the sheet covers', { fitInsetBottom: 700 }],
      // Room for the button, none for a strip of markers beside it.
      ['a map with no strip for the route', { fitInsetBottom: 612 }],
    ])('is never shown on %s', async (_name, props) => {
      await render(view(props));
      await layout(736);
      await gesture(true);

      expect(button()).toBeNull();
    });
  });
});
