import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { i18n } from '@/i18n';

import { BackButton } from './controls';

const mirrored = () => StyleSheet.flatten(screen.getByTestId('back-arrow').props.style).transform;

describe('BackButton', () => {
  afterEach(async () => {
    await act(() => i18n.changeLanguage('en'));
  });

  it('draws its arrow: no text that would outgrow the circle with a large font', async () => {
    const onPress = jest.fn();
    await render(<BackButton onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Back' });
    expect(button.queryAll((node) => node.type === String(Text))).toHaveLength(0);
    expect(screen.queryByText('‹')).toBeNull();
    fireEvent.press(button);
    expect(onPress).toHaveBeenCalled();
  });

  it('points the other way in Arabic', async () => {
    await render(<BackButton onPress={() => {}} />);
    expect(mirrored()).toBeUndefined();

    await act(() => i18n.changeLanguage('ar'));
    expect(mirrored()).toEqual([{ scaleX: -1 }]);
  });
});
