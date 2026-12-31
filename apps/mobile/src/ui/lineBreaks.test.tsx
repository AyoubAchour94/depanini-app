import { render, screen } from '@testing-library/react-native';
import { Alert, Platform, Text as RNText, StyleSheet } from 'react-native';

import { PlateText } from '@/features/profile/PlateText';
import { confirmAccept } from '@/features/request/confirm';

import { keepTogether, wordsOf } from './lineBreaks';
import { Num } from './Num';
import { Text } from './Text';

afterEach(() => jest.restoreAllMocks());

describe('keepTogether', () => {
  it('holds a price to its currency with a non-breaking space', () => {
    expect(keepTogether('Accept 85 TND')).toBe('Accept 85\u00a0TND');
    expect(keepTogether('من 64 إلى \u200f240 TND')).toBe('من 64 إلى \u200f240\u00a0TND');
  });

  it('holds the punctuation French spaces to the word before it', () => {
    expect(keepTogether('Qu’avez-vous remarqué ?')).toBe('Qu’avez-vous remarqué\u00a0?');
    expect(keepTogether('Votre offre : 85 TND')).toBe('Votre offre\u00a0: 85\u00a0TND');
  });

  it('leaves other text alone', () => {
    expect(keepTogether('12 km to the pickup?')).toBe('12 km to the pickup?');
  });
});

describe('wordsOf', () => {
  it('does not split at a non-breaking space, so a price is measured whole', () => {
    expect(wordsOf('Accepter 85 TND')).toEqual(['Accepter', '85\u00a0TND']);
    expect(wordsOf('123\u00a0TU\u202f4567 ok')).toEqual(['123\u00a0TU\u202f4567', 'ok']);
  });
});

describe('Text', () => {
  it('keeps a price together on phones', async () => {
    await render(<Text>Accept 85 TND</Text>);
    expect(screen.getByText('Accept 85 TND').props.children).toBe('Accept 85\u00a0TND');
  });

  it('keeps a price together on web without changing the characters that are copied', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<Text>Accept 85 TND</Text>);
    const price = screen.getByText('85 TND');
    expect(price.props.children).toBe('85 TND');
    expect(price.props.style).toMatchObject({ display: 'inline-block' });
    expect(screen.getByText('Accept 85 TND')).toBeOnTheScreen();
  });

  it('keeps an element among the text', async () => {
    await render(
      <Text>
        {'Fare: 85 TND '}
        <RNText>now</RNText>
      </Text>,
    );
    expect(screen.getByText('Fare: 85 TND now')).toBeOnTheScreen();
  });
});

describe('a figure and its unit', () => {
  it('are held together by a non-breaking space on phones', async () => {
    await render(<Num value="85" unit="TND" />);
    expect(screen.getByText('\u00a0TND', { normalizer: (value) => value })).toBeOnTheScreen();
  });

  it('are kept on one line on web, with an ordinary space', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<Num value="85" unit="TND" />);
    expect(screen.getByText(' TND', { normalizer: (value) => value })).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByText('85 TND').props.style)).toMatchObject({
      whiteSpace: 'nowrap',
    });
  });
});

describe('a plate', () => {
  it('cannot break at its spaces on phones', async () => {
    await render(<PlateText plate="123 TU 4567" />);
    expect(screen.getByText('\u2066123 TU 4567\u2069').props.children).toBe(
      '\u2066123\u00a0TU\u00a04567\u2069',
    );
  });

  it('is one box on web, which only wraps inside when no line can hold it', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<PlateText plate="123 TU 4567" />);
    expect(screen.getByText('123 TU 4567').props.style).toMatchObject({
      display: 'inline-block',
    });
  });
});

describe('a dialog with a price', () => {
  it('keeps it together on phones only, as a web dialog can be copied from', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    void confirmAccept('Ali', 85);
    expect(alert.mock.calls[0]![1]).toContain('85\u00a0TND');

    jest.replaceProperty(Platform, 'OS', 'web');
    const confirm = jest.fn((_message: string) => true);
    Object.assign(window, { confirm });
    await confirmAccept('Ali', 85);
    expect(confirm.mock.calls[0]![0]).toContain('85 TND');
    expect(confirm.mock.calls[0]![0]).not.toContain('\u00a0');
  });
});
