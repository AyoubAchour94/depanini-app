import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, Text as RNText } from 'react-native';

import { i18n } from '@/i18n';
import { buildTheme } from '@/theme/tokens';

import { Avatar, initialsOf } from './Avatar';
import { Button } from './Button';
import { Chip } from './Chip';
import { ChoiceField } from './ChoiceField';
import { Divider } from './Divider';
import { FareStepper } from './FareStepper';
import { Num } from './Num';
import { Pill } from './Pill';
import { RoundButton } from './RoundButton';
import { Sheet } from './Sheet';
import { StageBar } from './StageBar';
import { Text } from './Text';
import { TextField } from './TextField';

let mockScheme: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: () => mockScheme,
}));

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

beforeEach(() => {
  mockScheme = 'light';
});

describe('Text', () => {
  it('applies the type step and tone from the theme', async () => {
    await render(
      <Text variant="title" tone="muted">
        Hello
      </Text>,
    );
    const style = flat(screen.getByText('Hello').props.style);
    expect(style).toMatchObject({ fontFamily: 'Inter_700Bold', fontSize: 24 });
    expect(style.color).toBe(buildTheme('light', 'user').color.muted);
  });
});

describe('Num', () => {
  it('uses tabular figures and reads as one text with its unit', async () => {
    await render(<Num value="85" unit="TND" size="display" />);
    const text = screen.getByText('85 TND');
    expect(flat(text.props.style).fontVariant).toEqual(['tabular-nums']);
  });

  it('reads figure then unit from the right in Arabic', async () => {
    await act(() => i18n.changeLanguage('ar'));
    try {
      await render(<Num value="85" unit="TND" size="display" />);
      expect(screen.getByText('‏85 TND')).toBeOnTheScreen();
    } finally {
      await act(() => i18n.changeLanguage('en'));
    }
  });
});

describe('Button', () => {
  it('presses, and does nothing while disabled or loading', async () => {
    const onPress = jest.fn();
    await render(
      <>
        <Button title="Go" onPress={onPress} />
        <Button title="Off" onPress={onPress} disabled />
        <Button title="Busy" onPress={onPress} loading />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Go' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled();
  });

  it('fills primary with the brand, secondary with a neutral fill and danger with danger', async () => {
    await render(
      <>
        <Button title="P" onPress={jest.fn()} />
        <Button title="S" kind="secondary" onPress={jest.fn()} />
        <Button title="D" kind="danger" onPress={jest.fn()} />
      </>,
    );
    const { color } = buildTheme('light', 'user');
    const bg = (name: string) =>
      flat(screen.getByRole('button', { name }).props.style).backgroundColor;
    expect(bg('P')).toBe(color.brand);
    expect(bg('S')).toBe(color.surface2);
    expect(bg('D')).toBe(color.danger);
  });

  it('is at least 56px by default, 44px small and 64px big, and can grow', async () => {
    await render(
      <>
        <Button title="M" onPress={jest.fn()} />
        <Button title="S" size="sm" onPress={jest.fn()} />
        <Button title="B" size="big" onPress={jest.fn()} />
      </>,
    );
    const style = (name: string) => flat(screen.getByRole('button', { name }).props.style);
    expect(['M', 'S', 'B'].map((name) => style(name).minHeight)).toEqual([56, 44, 64]);
    // A fixed height would clip a title that takes two lines.
    expect(style('M').height).toBeUndefined();
  });

  it('gives a link a 44px target without moving what is around it', async () => {
    await render(<Button kind="link" title="Back" onPress={jest.fn()} />);
    // A 22px line with 11 above and below; the margins give the space back.
    expect(flat(screen.getByRole('button', { name: 'Back' }).props.style)).toMatchObject({
      paddingVertical: 11,
      marginVertical: -11,
    });
  });

  it('follows the dark scheme', async () => {
    mockScheme = 'dark';
    await render(<Button title="P" onPress={jest.fn()} />);
    const bg = flat(screen.getByRole('button', { name: 'P' }).props.style).backgroundColor;
    expect(bg).toBe(buildTheme('dark', 'user').color.brand);
  });
});

describe('TextField', () => {
  it('labels the input and shows an error', async () => {
    await render(<TextField label="Phone" error="Too short" />);
    expect(screen.getByLabelText('Phone')).toBeOnTheScreen();
    expect(screen.getByText('Too short')).toBeOnTheScreen();
  });

  it('starts on the right in Arabic on web, where an empty input would read left to right', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await act(() => i18n.changeLanguage('ar'));
    try {
      await render(<TextField label="Password" placeholder="أدخل" />);
      expect(flat(screen.getByLabelText('Password').props.style).textAlign).toBe('right');
    } finally {
      await act(() => i18n.changeLanguage('en'));
      jest.restoreAllMocks();
    }
  });
});

describe('a fare between its stepper buttons', () => {
  const layout = (width: number) => ({ nativeEvent: { layout: { width } } });
  /** The buttons' labels and the fare, figure and unit, in the order they are drawn. */
  const order = () =>
    screen
      .getAllByText(/^([−+]|85\sTND)$/)
      .map((node) => (node.props.testID === 'fare-amount' ? '85 TND' : node.props.children));

  it('moves above them once it does not fit', async () => {
    await render(<FareStepper fare={85} min={68} max={255} onChange={jest.fn()} />);
    // The hidden copy that measures the fare comes first.
    const copy = screen.getAllByText('85 TND', { includeHiddenElements: true })[0]!;
    await fireEvent(screen.getByTestId('fare-stepper'), 'layout', layout(320));
    // 56 for each button and 8 to each side of the fare leave it 192.
    await fireEvent(copy, 'layout', layout(192));
    expect(order()).toEqual(['−', '85 TND', '+']);
    await fireEvent(copy, 'layout', layout(193));
    expect(order()).toEqual(['85 TND', '−', '+']);
  });
});

describe('ChoiceField', () => {
  it('marks the selected option and reports a change', async () => {
    const onChange = jest.fn();
    await render(
      <ChoiceField
        label="Vehicle"
        options={[
          { value: 'car', label: 'Car' },
          { value: 'van', label: 'Van' },
        ]}
        value="car"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Car' })).toBeChecked();
    await fireEvent.press(screen.getByRole('radio', { name: 'Van' }));
    expect(onChange).toHaveBeenCalledWith('van');
  });

  it('with reflow, gives each option its share as a minimum and sizes it by its label', async () => {
    await render(
      <ChoiceField
        reflow
        label="Theme"
        options={[
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        value="light"
        onChange={jest.fn()}
      />,
    );
    await fireEvent(screen.getByLabelText('Theme'), 'layout', {
      nativeEvent: { layout: { width: 296 } },
    });
    const style = flat(screen.getByRole('radio', { name: 'Dark' }).props.style);
    expect(style).toMatchObject({ minWidth: 93, flexGrow: 1, flexBasis: 'auto' });
    // On Android and iOS `flex: 1` would give a zero basis and break words instead of wrapping.
    expect(style.flex).toBeUndefined();
    expect(style.paddingHorizontal).toBeUndefined();
  });

  it('with reflow, pads the options only once a label needs more than its share', async () => {
    await render(
      <ChoiceField
        reflow
        label="Language"
        options={[
          { value: 'en', label: 'English' },
          { value: 'fr', label: 'Français' },
        ]}
        value="fr"
        onChange={jest.fn()}
      />,
    );
    await fireEvent(screen.getByLabelText('Language'), 'layout', {
      nativeEvent: { layout: { width: 144 } },
    });
    // Each share is 68: a 65 label would fill it, between the borders.
    const measure = (width: number) =>
      fireEvent(
        screen.getAllByText('Français', { includeHiddenElements: true }).at(-1)!,
        'layout',
        {
          nativeEvent: { layout: { width } },
        },
      );
    const padding = () =>
      flat(screen.getByRole('radio', { name: 'English' }).props.style).paddingHorizontal;
    await measure(57);
    expect(padding()).toBeUndefined();
    await measure(104);
    expect(padding()).toBe(6);
  });

  it('with reflow, sizes options by their labels once one would nearly touch its sides', async () => {
    await render(
      <ChoiceField
        reflow
        label="Language"
        options={[
          { value: 'en', label: 'English' },
          { value: 'fr', label: 'Français' },
        ]}
        value="fr"
        onChange={jest.fn()}
      />,
    );
    await fireEvent(screen.getByLabelText('Language'), 'layout', {
      nativeEvent: { layout: { width: 144 } },
    });
    // 64 and the borders are 67 of a share of 68: under 4 is left on each side.
    await fireEvent(
      screen.getAllByText('Français', { includeHiddenElements: true }).at(-1)!,
      'layout',
      { nativeEvent: { layout: { width: 64 } } },
    );
    const style = flat(screen.getByRole('radio', { name: 'English' }).props.style);
    expect(style).toMatchObject({ flexBasis: 'auto', flexGrow: 1, paddingHorizontal: 4 });
    expect(style.minWidth).toBeUndefined();
  });

  it('keeps each option at least as wide as its longest word, with room around it', async () => {
    await render(
      <ChoiceField
        wrap
        label="Problem"
        options={[{ value: 'fuel', label: 'Out of fuel' }]}
        value={undefined}
        onChange={jest.fn()}
      />,
    );
    // A hidden copy, one word to a line, is as wide as the longest of them.
    const copy = screen.getByText('Out\nof\nfuel', {
      includeHiddenElements: true,
      normalizer: (text) => text,
    });
    await fireEvent(copy, 'layout', { nativeEvent: { layout: { width: 60.4 } } });
    // 6 on each side, and the borders.
    expect(flat(screen.getByRole('radio', { name: 'Out of fuel' }).props.style).minWidth).toBe(76);
  });
});

describe('FareStepper', () => {
  it('steps by one and stays within its range', async () => {
    const onChange = jest.fn();
    await render(<FareStepper fare={20} min={20} max={300} onChange={onChange} />);
    expect(screen.getByRole('button', { name: /decrease/i })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: /increase/i }));
    expect(onChange).toHaveBeenCalledWith(21);
  });
});

describe('Chip', () => {
  it('toggles and exposes its selected state', async () => {
    const onPress = jest.fn();
    await render(<Chip label="Breakdown" selected onPress={onPress} />);
    expect(screen.getByRole('button', { name: 'Breakdown' })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Breakdown' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('has no role when it only states something', async () => {
    await render(<Chip label="Cash" role="none" />);
    expect(screen.queryByRole('button', { name: 'Cash' })).toBeNull();
    expect(screen.getByText('Cash')).toBeOnTheScreen();
  });

  it('can be a radio of an exclusive set', async () => {
    await render(<Chip label="Van" role="radio" selected />);
    expect(screen.getByRole('radio', { name: 'Van' })).toBeChecked();
  });
});

describe('Chip target', () => {
  it('is a 44px target around the 36px chip', async () => {
    await render(<Chip label="90" role="radio" onPress={jest.fn()} />);
    const target = flat(screen.getByRole('radio', { name: '90' }).props.style);
    // 4 above and below the chip, taken back by the margins: nothing around it moves.
    expect(target).toMatchObject({ paddingVertical: 4, marginVertical: -4 });
  });
});

describe('Avatar', () => {
  it('shows initials and keeps the same colour for a name', async () => {
    expect(initialsOf('Sami Ben Ali')).toBe('SA');
    expect(initialsOf('nizar')).toBe('N');
    expect(initialsOf('  ')).toBe('?');
    await render(
      <>
        <Avatar name="Sami B." />
        <Avatar name="Sami B." />
      </>,
    );
    expect(screen.getAllByText('SB')).toHaveLength(2);
    const [a, b] = screen.getAllByLabelText('Sami B.');
    expect(flat(a?.props.style).backgroundColor).toBe(flat(b?.props.style).backgroundColor);
  });
});

describe('Pill', () => {
  it('renders the floating pill and the tinted tag', async () => {
    await render(
      <>
        <Pill label="Live" dot />
        <Pill label="Your fare" tone="success" />
      </>,
    );
    expect(screen.getByText('Live')).toBeOnTheScreen();
    expect(screen.getByText('Your fare')).toBeOnTheScreen();
  });

  it('lets a long tag wrap instead of running off its row', async () => {
    await render(<Pill label="Uploaded (3 pages)" tone="success" testID="tag" />);
    expect(flat(screen.getByTestId('tag').props.style)).toMatchObject({
      flexShrink: 1,
      maxWidth: '100%',
    });
    expect(flat(screen.getByText('Uploaded (3 pages)').props.style).flexShrink).toBe(1);
  });

  it('grows the floating pill with its text', async () => {
    await render(<Pill label="Live" testID="pill" />);
    const style = flat(screen.getByTestId('pill').props.style);
    expect(style).toMatchObject({ minHeight: 44, maxWidth: '100%' });
    expect(style.height).toBeUndefined();
  });
});

describe('RoundButton', () => {
  it('is named by its label and presses', async () => {
    const onPress = jest.fn();
    await render(
      <RoundButton accessibilityLabel="Locate me" onPress={onPress}>
        <RNText>◎</RNText>
      </RoundButton>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Locate me' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('widens for a word at large text rather than clipping it', async () => {
    await render(
      <RoundButton accessibilityLabel="Call" tone="field" onPress={jest.fn()}>
        <RNText>Appeler</RNText>
      </RoundButton>,
    );
    const { style } = screen.getByRole('button', { name: 'Call' }).props;
    expect(flat(style)).toMatchObject({ minWidth: 56, height: 56 });
    expect(flat(style).width).toBeUndefined();
    // Room beside a word such as "Appeler".
    expect(flat(style).paddingHorizontal).toBe(8);
  });
});

describe('StageBar', () => {
  it('names the current stage and fills the earlier ones', async () => {
    await render(<StageBar stages={['Heading', 'Arrived', 'Done']} current={1} progress={0.5} />);
    const bar = screen.getByRole('progressbar', { name: 'Arrived' });
    expect(bar.props.accessibilityValue).toMatchObject({ now: 1, max: 3 });
    expect(screen.getByText('Heading')).toBeOnTheScreen();
    expect(screen.getByText('Done')).toBeOnTheScreen();
  });

  it('moves the stages onto two rows, then one a row, rather than breaking a word', async () => {
    await render(<StageBar stages={['Accepted', 'On the way', 'Arrived', 'Towing']} current={0} />);
    await fireEvent(screen.getByRole('progressbar'), 'layout', {
      nativeEvent: { layout: { width: 318 } },
    });
    const copy = screen.getByText('Accepted\nOn\nthe\nway\nArrived\nTowing', {
      includeHiddenElements: true,
      normalizer: (text) => text,
    });
    const measure = (width: number) =>
      fireEvent(copy, 'layout', { nativeEvent: { layout: { width } } });
    const stage = () => flat(screen.getAllByTestId('stage')[0]!.props.style);
    // Four in a row have 75 each.
    await measure(75);
    expect(stage()).toMatchObject({ flex: 1 });
    await measure(90);
    expect(stage()).toMatchObject({ width: 156 });
    await measure(200);
    expect(stage()).toMatchObject({ width: 318 });
  });

  it('shows a caption under each label when given', async () => {
    await render(
      <StageBar stages={['Heading', 'Arrived']} current={0} captions={['10:04', '–']} />,
    );
    expect(screen.getByText('10:04')).toBeOnTheScreen();
    expect(screen.getByText('–')).toBeOnTheScreen();
  });
});

describe('Sheet and Divider', () => {
  it('draws the sheet on the surface colour with rounded top corners', async () => {
    await render(
      <Sheet testID="sheet">
        <Text>Inside</Text>
      </Sheet>,
    );
    const style = flat(screen.getByTestId('sheet').props.style);
    expect(style.backgroundColor).toBe(buildTheme('light', 'user').color.surface);
    expect(style.borderTopLeftRadius).toBe(28);
    expect(screen.getByText('Inside')).toBeOnTheScreen();
  });

  it('renders a hairline', async () => {
    await render(<Divider />);
    expect(screen.toJSON()).not.toBeNull();
  });
});
