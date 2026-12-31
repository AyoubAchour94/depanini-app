import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Button } from './Button';
import { SETTLE_MS } from './useSettledPress';

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const press = (name: string) =>
  act(async () => fireEvent.press(screen.getByRole('button', { name })));

describe('a button that says what it does (`action`)', () => {
  it('ignores presses just after it appears, and queues nothing', async () => {
    const onPress = jest.fn();
    await render(<Button title="Accept" action="accept" onPress={onPress} />);

    await press('Accept');
    await wait(SETTLE_MS - 1);
    await press('Accept');
    expect(onPress).not.toHaveBeenCalled();
    // Looks and reads as any button: not disabled, so a screen reader is not told otherwise.
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled();

    await wait(1);
    expect(onPress).not.toHaveBeenCalled();
    await press('Accept');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores them again once the action changes, not when only the title does', async () => {
    const onPress = jest.fn();
    const view = await render(<Button title="Start" action="en_route" onPress={onPress} />);
    await wait(SETTLE_MS);

    await view.rerender(<Button title="Start driving" action="en_route" onPress={onPress} />);
    await press('Start driving');
    expect(onPress).toHaveBeenCalledTimes(1);

    await view.rerender(<Button title="I've arrived" action="arrived" onPress={onPress} />);
    await press("I've arrived");
    expect(onPress).toHaveBeenCalledTimes(1);
    await wait(SETTLE_MS);
    await press("I've arrived");
    expect(onPress).toHaveBeenCalledTimes(2);
  });

  // The phone sets its own clock: that must not leave the button deaf.
  it('takes presses when the clock is set back', async () => {
    const onPress = jest.fn();
    await render(<Button title="Accept" action="accept" onPress={onPress} />);
    jest.setSystemTime(Date.now() - 60 * 60_000);
    await press('Accept');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does the same as a link', async () => {
    const onPress = jest.fn();
    await render(<Button kind="link" title="Back" action="back" onPress={onPress} />);
    await press('Back');
    expect(onPress).not.toHaveBeenCalled();
  });

  it('is left alone without one', async () => {
    const onPress = jest.fn();
    await render(<Button title="Retry" onPress={onPress} />);
    await press('Retry');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
