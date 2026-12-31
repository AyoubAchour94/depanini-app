import { QueryClientProvider } from '@tanstack/react-query';
import { renderRouter, waitFor } from 'expo-router/testing-library';
import { useWindowDimensions } from 'react-native';

import { ActiveRequestScreen } from './ActiveRequestScreen';
import { RequestFlowProvider } from './RequestFlowContext';
import { createTestQueryClient } from '@/test/queryClient';

// What the screen asks of the map: the map itself is tested in `features/map`.
const mockMapScreen = jest.fn<null, [{ fitInsetBottom?: number; recenterButton?: boolean }]>(
  () => null,
);
jest.mock('@/features/map/MapScreen', () => ({
  MapScreen: (props: { fitInsetBottom?: number }) => mockMapScreen(props),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  default: jest.fn(),
}));
jest.mock('@/firebase/firebase', () => ({ getCurrentIdToken: async () => 'id-token' }));
jest.mock('@/config/env', () => ({
  env: { mapboxAccessToken: 'pk.test', apiUrl: 'http://api.test', environment: 'dev' },
}));

const place = { latitude: 36.8, longitude: 10.18, address: 'Tunis' };
const request = {
  id: '0b8e3f3e-6a52-4a39-9b1c-0d6f3c3f7f10',
  status: 'open',
  pickup: place,
  dropoff: { latitude: 36.88, longitude: 10.32, address: 'La Marsa' },
  vehicleType: 'car',
  problemType: 'breakdown',
  distanceM: 12_400,
  suggestedFare: 65,
  proposedFare: 70,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  createdAt: new Date().toISOString(),
};

beforeEach(() => mockMapScreen.mockClear());
afterEach(() => jest.restoreAllMocks());

it.each([
  [640, 440],
  [844, 440],
  // Too short for the sheet's first height: it stops under the back button.
  [480, 412],
])('keeps the route above the sheet as it is on a %ipx screen', async (height, sheet) => {
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 360, height, scale: 1, fontScale: 1 });
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const { pathname } = new URL(input.toString());
    return pathname === '/tow-requests/active' ? Response.json(request) : Response.json([]);
  });
  const queryClient = createTestQueryClient();
  await renderRouter(
    {
      index: () => (
        <QueryClientProvider client={queryClient}>
          <RequestFlowProvider>
            <ActiveRequestScreen />
          </RequestFlowProvider>
        </QueryClientProvider>
      ),
    },
    { initialUrl: '/' },
  );

  await waitFor(() => expect(mockMapScreen).toHaveBeenCalled());
  expect(mockMapScreen.mock.lastCall![0]).toMatchObject({
    fitInsetBottom: sheet,
    recenterButton: true,
  });
});
