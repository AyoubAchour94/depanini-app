import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { Keyboard, ScrollView, Text, View, type KeyboardEvent } from 'react-native';

import { MapSheet } from './MapSheet';

type Measured = (x: number, y: number, width: number, height: number) => void;

function layout(testID: string, height: number) {
  fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
  });
}

async function renderSheet(props: Partial<ComponentProps<typeof MapSheet>> = {}) {
  await render(
    <MapSheet footer={<Text>Next</Text>} {...props}>
      <Text>Content</Text>
    </MapSheet>,
  );
  await act(async () => {
    layout('map-sheet', 844);
    layout('map-sheet-footer', 80);
  });
}

async function step(actionName: 'increment' | 'decrement') {
  await act(async () => {
    fireEvent(screen.getByTestId('map-sheet-grabber'), 'accessibilityAction', {
      nativeEvent: { actionName },
    });
  });
}

describe('MapSheet', () => {
  it('shows the content and keeps the footer in the sheet', async () => {
    await renderSheet();

    expect(screen.getByText('Content')).toBeOnTheScreen();
    expect(screen.getByText('Next')).toBeOnTheScreen();
  });

  it('scrolls its content only at the highest snap point', async () => {
    await renderSheet();
    const content = () => screen.getByTestId('map-sheet-content');

    expect(content().props.scrollEnabled).toBe(false);
    await step('increment');
    expect(content().props.scrollEnabled).toBe(false);
    await step('increment');
    expect(content().props.scrollEnabled).toBe(true);
  });

  it('scrolls back to the top when the scroll reset key changes, even at the top snap point', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
    const tree = (key: string) => (
      <MapSheet footer={<Text>Next</Text>} snapPoints={['peek', 'full']} scrollResetKey={key}>
        <Text>Content</Text>
      </MapSheet>
    );
    const { rerender } = await render(tree('offers'));
    await act(async () => {
      layout('map-sheet', 844);
      layout('map-sheet-footer', 80);
    });
    await step('increment');
    scrollTo.mockClear();

    await rerender(tree('offers'));
    expect(scrollTo).not.toHaveBeenCalled();
    await rerender(tree('trip'));
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  it('reports snap changes and stops at the ends', async () => {
    const onIndexChange = jest.fn();
    await renderSheet({ onIndexChange, snapPoints: ['peek', 'full'] });

    await step('decrement');
    expect(onIndexChange).not.toHaveBeenCalled();
    await step('increment');
    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it('follows the controlled index', async () => {
    await renderSheet({ index: 2 });

    expect(screen.getByTestId('map-sheet-content').props.scrollEnabled).toBe(true);
    expect(screen.getByTestId('map-sheet-grabber').props.accessibilityValue).toEqual({
      now: 3,
      min: 1,
      max: 3,
    });
  });

  it('reports the height it covers at its lowest snap, but not while the keyboard is up', async () => {
    const listeners: Record<string, (event: KeyboardEvent) => void> = {};
    const listen = jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
      listeners[name] = listener as (event: KeyboardEvent) => void;
      return { remove: () => {} } as ReturnType<typeof Keyboard.addListener>;
    });
    // The sheet's container ends at the bottom of an 844px window.
    const measure = jest
      .spyOn(
        View.prototype as unknown as { measureInWindow: (done: Measured) => void },
        'measureInWindow',
      )
      .mockImplementation((done) => done(0, 0, 390, 844));
    const onRestHeight = jest.fn();
    await renderSheet({ snapPoints: ['50%', 'full'], onRestHeight });
    // 844 less the 68px of the top row, halved.
    expect(onRestHeight.mock.calls).toEqual([[388]]);

    await act(async () =>
      listeners.keyboardDidShow!({ endCoordinates: { screenY: 544 } } as KeyboardEvent),
    );
    expect(onRestHeight).toHaveBeenCalledTimes(1);

    await act(async () => listeners.keyboardDidHide!({} as KeyboardEvent));
    expect(onRestHeight.mock.calls).toEqual([[388], [388]]);
    listen.mockRestore();
    measure.mockRestore();
  });
});
