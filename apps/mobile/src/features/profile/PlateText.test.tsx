import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { PlateText } from './PlateText';

afterEach(() => jest.restoreAllMocks());

describe('PlateText', () => {
  it('is read left to right inside a right-to-left line', async () => {
    await render(<PlateText plate="123 TU 4567" />);
    expect(screen.getByText('\u2066123 TU 4567\u2069')).toBeOnTheScreen();
  });

  it('keeps the numbers around an Arabic word in their places', async () => {
    await render(<PlateText plate="123 تونس 4567" />);
    // A left-to-right mark after the word, so "4567" does not join its direction.
    expect(screen.getByText('\u2066123 تونس\u200E 4567\u2069')).toBeOnTheScreen();
  });

  it('marks the direction without extra characters on web, where it can be copied', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<PlateText plate="123 TU 4567" />);
    expect(screen.getByText('123 TU 4567').props.dir).toBe('ltr');
  });
});
