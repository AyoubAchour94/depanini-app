import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { clampFare, FARE_LONG_STEP, FARE_STEP } from '@/features/request/fare';
import { useRequestStrings } from '@/features/request/strings';
import { useTheme } from '@/theme/theme';

import { Num } from './Num';
import { Text } from './Text';
import { WidestWord } from './WidestWord';

interface FareStepperProps {
  fare: number;
  min: number;
  max: number;
  onChange: (fare: number) => void;
}

/**
 * A ± control for a fare in dinars: 1 per press, 5 on long press, clamped to `min`–`max`.
 * With large text the fare that does not fit between the two buttons moves above them.
 */
export function FareStepper({ fare, min, max, onChange }: FareStepperProps) {
  const t = useRequestStrings();
  const step = (delta: number) => onChange(clampFare(fare + delta, min, max));
  const [rowWidth, setRowWidth] = useState(0);
  const [fareWidth, setFareWidth] = useState(0);
  const stacked = rowWidth > 0 && fareWidth + 2 * (BUTTON + GAP) > rowWidth;

  const amount = (
    // A `Num`, so that the figure never leaves its unit at the largest text.
    <Num
      key="amount"
      value={fare}
      unit="TND"
      accessibilityLiveRegion="polite"
      testID="fare-amount"
    />
  );
  const decrease = (
    <StepButton
      key="decrease"
      label={t.decreaseFare}
      symbol="−"
      disabled={fare <= min}
      onPress={() => step(-FARE_STEP)}
      onLongPress={() => step(-FARE_LONG_STEP)}
    />
  );
  const increase = (
    <StepButton
      key="increase"
      label={t.increaseFare}
      symbol="+"
      disabled={fare >= max}
      onPress={() => step(FARE_STEP)}
      onLongPress={() => step(FARE_LONG_STEP)}
    />
  );
  return (
    <View testID="fare-stepper" onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
      <WidestWord words={[t.fareAmount(fare)]} variant="figure" onWidth={setFareWidth} />
      {stacked ? (
        <View style={styles.stacked}>
          {amount}
          <View style={styles.buttons}>{[decrease, increase]}</View>
        </View>
      ) : (
        <View style={styles.stepper}>{[decrease, amount, increase]}</View>
      )}
    </View>
  );
}

function StepButton({
  label,
  symbol,
  disabled,
  onPress,
  onLongPress,
}: {
  label: string;
  symbol: string;
  disabled: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.stepButton,
        {
          backgroundColor: theme.color.surface2,
          borderRadius: theme.radius.full,
          opacity: disabled ? 0.4 : 1,
        },
      ]}
    >
      <Text variant="title" style={styles.stepSymbol}>
        {symbol}
      </Text>
    </Pressable>
  );
}

const BUTTON = 56;
/** The least space between the fare and a button. */
const GAP = 8;

const styles = StyleSheet.create({
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: GAP,
  },
  stacked: { alignItems: 'center', gap: GAP },
  buttons: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  stepButton: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
  stepSymbol: { fontSize: 28, lineHeight: 32 },
});
