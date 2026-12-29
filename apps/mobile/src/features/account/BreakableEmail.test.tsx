import { render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';

import { breakableEmail } from './BreakableEmail';

afterEach(() => jest.restoreAllMocks());

const show = () => render(<Text testID="email">{breakableEmail('sami.b@example.com')}</Text>);

describe('breakableEmail', () => {
  it('can break before "@" and dots on Android and iOS', async () => {
    await show();
    expect(screen.getByText('sami\u200B.b\u200B@example\u200B.com')).toBeOnTheScreen();
  });

  it('adds no character to what is copied on web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await show();
    expect(screen.getByTestId('email')).toHaveTextContent('sami.b@example.com');
    expect(screen.queryByText(/\u200B/)).toBeNull();
  });
});
