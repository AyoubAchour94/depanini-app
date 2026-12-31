import { Alert, Platform } from 'react-native';

/** Asks a yes/no question about something destructive. Resolves true to go ahead. */
export function confirmDestructive(
  title: string,
  message: string,
  keepLabel: string,
  goLabel: string,
  goStyle: 'default' | 'destructive' = 'destructive',
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(`${title}\n${message}`));
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: keepLabel, style: 'cancel', onPress: () => resolve(false) },
        { text: goLabel, style: goStyle, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
