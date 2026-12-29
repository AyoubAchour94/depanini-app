import type { TowRequest } from '@depanini/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { OffersList } from './OffersList';

const mockOffer = {
  id: '1',
  fare: 80,
  etaMin: 10,
  driver: { fullName: 'Abderrahmane Ben Abdallah', truckType: 'flatbed' },
};
const mockMutation = () => ({ mutate: jest.fn(), isPending: false, isError: false });
jest.mock('@/api/towRequests', () => ({
  useOffers: () => ({ data: [mockOffer] }),
  useAcceptOffer: () => mockMutation(),
  useDeclineOffer: () => mockMutation(),
}));

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

const measure = (text: string, width: number) =>
  fireEvent(screen.getAllByText(text, { includeHiddenElements: true })[0]!, 'layout', {
    nativeEvent: { layout: { width } },
  });

const show = () =>
  render(<OffersList request={{ id: 'r', proposedFare: 80 } as TowRequest} focused={false} />);

describe('OffersList at large text', () => {
  it('keeps each offer button wide enough for its word and padding', async () => {
    await show();
    await measure('Decline', 100);
    await measure('Accept', 90);
    expect(flat(screen.getByTestId('offer-decline').props.style).minWidth).toBe(140);
    expect(flat(screen.getByTestId('offer-accept').props.style).minWidth).toBe(130);
  });

  it("shows the driver's whole name", async () => {
    await show();
    expect(screen.getByText('Abderrahmane Ben Abdallah').props.numberOfLines).toBeUndefined();
  });
});
