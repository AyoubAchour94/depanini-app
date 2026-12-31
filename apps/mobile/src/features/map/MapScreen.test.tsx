import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { env } from '@/config/env';

import type { ComponentProps } from 'react';

import { MapScreen } from './MapScreen';
import { createTestQueryClient } from '@/test/queryClient';

jest.mock('@/config/env', () => ({
  env: { mapboxAccessToken: undefined, apiUrl: undefined, environment: 'dev' },
}));

async function renderScreen(props: ComponentProps<typeof MapScreen> = {}) {
  const queryClient = createTestQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MapScreen {...props} />
    </QueryClientProvider>,
  );
}

const mockTunisMap = jest.fn();
jest.mock('./TunisMap', () => {
  const { TunisMap } = jest.requireActual('./TunisMap');
  return {
    TunisMap: (props: object) => {
      mockTunisMap(props);
      return <TunisMap {...props} />;
    },
  };
});
const mockMapProps = () => mockTunisMap.mock.lastCall![0] as { fitInsetBottom?: number };

describe('MapScreen', () => {
  afterEach(() => {
    env.mapboxAccessToken = undefined;
    env.apiUrl = undefined;
    jest.restoreAllMocks();
  });

  it('explains a missing Mapbox token instead of rendering a blank map', async () => {
    await renderScreen();

    expect(await screen.findByText('Mapbox token missing')).toBeOnTheScreen();
    expect(screen.queryByTestId('mapbox-map')).toBeNull();
  });

  it('renders the map when a token is configured', async () => {
    env.mapboxAccessToken = 'pk.test';
    await renderScreen();

    expect(await screen.findByTestId('mapbox-map')).toBeOnTheScreen();
  });

  it('shows no developer status on screen', async () => {
    await renderScreen();

    expect(await screen.findByText('Mapbox token missing')).toBeOnTheScreen();
    expect(screen.queryByText(/^API:/)).toBeNull();
    expect(screen.queryByText('Firebase not configured')).toBeNull();
  });

  it('draws the center pin by default and not when it has markers', async () => {
    env.mapboxAccessToken = 'pk.test';
    const { rerender } = await renderScreen();
    expect(await screen.findByTestId('center-pin')).toBeOnTheScreen();

    const pickup = {
      id: 'pickup',
      kind: 'pickup' as const,
      coordinate: { latitude: 36.8, longitude: 10.18 },
    };
    await rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <MapScreen markers={[pickup]} />
      </QueryClientProvider>,
    );
    expect(screen.queryByTestId('center-pin')).toBeNull();
  });

  it('puts the floating controls, the pill and the sheet over the map', async () => {
    env.mapboxAccessToken = 'pk.test';
    await renderScreen({
      topStart: <Text>Back</Text>,
      pill: <Text>18.4 km</Text>,
      topEnd: <Text>Menu</Text>,
      sheet: { children: <Text>Where to?</Text>, footer: <Text>Request a tow</Text> },
    });

    expect(await screen.findByText('Back')).toBeOnTheScreen();
    expect(screen.getByText('18.4 km')).toBeOnTheScreen();
    expect(screen.getByText('Menu')).toBeOnTheScreen();
    expect(screen.getByText('Where to?')).toBeOnTheScreen();
    expect(screen.getByText('Request a tow')).toBeOnTheScreen();
  });

  it('keeps the sheet under a status pill that large text has made taller', async () => {
    env.mapboxAccessToken = 'pk.test';
    await renderScreen({
      pill: <Text>Live</Text>,
      sheet: { children: null, snapPoints: ['full'] },
    });
    const layout = (testID: string, height: number) =>
      fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 360, height } },
      });

    await act(async () => {
      layout('map-sheet', 640);
      layout('map-top-row', 120);
    });

    // 12 above the row, the row, and 8 under it.
    const style = [screen.getByTestId('map-sheet-panel').props.style].flat(Infinity);
    expect(Object.assign({}, ...style).height).toBe(640 - 140);
  });

  it('still draws children over the map', async () => {
    await renderScreen({ children: <Text>Over the map</Text> });

    expect(await screen.findByText('Over the map')).toBeOnTheScreen();
  });

  it('fits the map above the sheet as it is drawn, not as the screen asked', async () => {
    env.mapboxAccessToken = 'pk.test';
    await renderScreen({
      fitInsetBottom: 494,
      topStart: <Text>Back</Text>,
      sheet: { children: <Text>Job</Text>, snapPoints: ['74%'] },
    });
    expect(mockMapProps().fitInsetBottom).toBe(494);

    // A tall banner: the sheet has 736 - 176 - 20 = 540px, of which 74%.
    await fireEvent(screen.getByTestId('map-top-row'), 'layout', {
      nativeEvent: { layout: { height: 176 } },
    });
    await fireEvent(screen.getByTestId('map-sheet'), 'layout', {
      nativeEvent: { layout: { height: 736 } },
    });

    expect(mockMapProps().fitInsetBottom).toBe(400);
  });
});
