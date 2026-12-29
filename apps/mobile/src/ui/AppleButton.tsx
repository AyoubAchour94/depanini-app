import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication';
import { View } from 'react-native';

import { useTheme } from '@/theme/theme';

export interface AppleButtonProps {
  /** "Continue with Apple", translated. Web only: on iOS the system writes and translates it. */
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}

/**
 * Apple's own sign-in button, at the size of the app's other buttons. iOS draws the logo and the
 * text, in the phone's language and direction, and describes it to VoiceOver.
 */
export function AppleButton({ onPress, loading, disabled }: AppleButtonProps) {
  const t = useTheme();
  const inactive = disabled || loading;
  return (
    // Apple's button has no disabled state of its own.
    <View pointerEvents={inactive ? 'none' : 'auto'} style={{ opacity: inactive ? 0.5 : 1 }}>
      <AppleAuthenticationButton
        buttonType={AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          t.scheme === 'dark'
            ? AppleAuthenticationButtonStyle.WHITE
            : AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={t.radius.lg}
        style={{ width: '100%', height: 56 }}
        onPress={onPress}
      />
    </View>
  );
}
