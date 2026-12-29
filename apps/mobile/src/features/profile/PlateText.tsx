import { Platform, Text } from 'react-native';

/** Arabic letters, as in "123 تونس 4567". */
const ARABIC_WORD = /[\u0600-\u06FF]+/g;

/**
 * A plate number read left to right, as on the truck, also inside a right-to-left
 * line: "123 TU 4567" would otherwise be drawn "TU 4567 123". Nested in a `Text`,
 * it takes that text's style.
 */
export function PlateText({ plate }: { plate: string }) {
  // A left-to-right mark after an Arabic word keeps the number after it on its right.
  const marked = plate.replace(ARABIC_WORD, '$&\u200E');
  // Web isolates an element with a direction, so what is copied stays clean;
  // Android and iOS need the isolate characters.
  return Platform.OS === 'web' ? (
    <Text {...{ dir: 'ltr' }}>{marked}</Text>
  ) : (
    <Text>{`\u2066${marked}\u2069`}</Text>
  );
}
