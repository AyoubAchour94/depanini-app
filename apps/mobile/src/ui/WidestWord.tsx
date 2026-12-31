import { StyleSheet, View } from 'react-native';

import { Text, type TextProps } from './Text';

interface WidestWordProps {
  /** The words to measure: none of them should be broken across lines. */
  words: string[];
  variant: TextProps['variant'];
  /** The width of the widest of them, again whenever it changes (text size, language). */
  onWidth: (width: number) => void;
}

/**
 * Measures the widest of some words, so that a box can be given at least that
 * width. Android and iOS break a word that does not fit and have no "as narrow as
 * the longest word" size, so a hidden copy, one word to a line, is laid out.
 */
export function WidestWord({ words, variant, onWidth }: WidestWordProps) {
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.hidden}
    >
      <Text variant={variant} onLayout={(e) => onWidth(Math.ceil(e.nativeEvent.layout.width))}>
        {words.join('\n')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    top: 0,
    start: 0,
    opacity: 0,
    // On web also out of reach of find-in-page, selection and copying.
    visibility: 'hidden',
    alignItems: 'flex-start',
  },
});
