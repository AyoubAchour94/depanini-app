import {
  createContext,
  type ComponentRef,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { Text } from '@/ui/Text';

export interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  /** Error from the last submit, shown above the form and brought into view when it arrives. */
  error?: string;
  /**
   * An error about what is being typed, shown in place of `error`. The form doesn't move for it:
   * that would take the field away from whoever is typing in it.
   */
  typingError?: string;
  /**
   * When what `error` answers was submitted (a mutation's `submittedAt`), so that a refusal
   * that comes back at once, with the same text, is brought into view again.
   */
  attempt?: number;
  /** The screen has no navigation header, so it keeps clear of the status bar itself. */
  bare?: boolean;
  /** The one next action, pinned at the bottom with any secondary links under it. */
  action?: ReactNode;
  /** The fields. */
  children?: ReactNode;
}

/** Scrolls the form so that a message in it can be seen. Outside an `AuthLayout` there is none. */
const Reveal = createContext<((message: ComponentRef<typeof View>) => void) | undefined>(undefined);

/** Shared frame for the sign-in, sign-up, password reset and profile form screens. */
export function AuthLayout({
  title,
  subtitle,
  error,
  typingError,
  attempt,
  bare,
  action,
  children,
}: AuthLayoutProps) {
  const t = useTheme();
  const auth = useAuth();
  const { t: tr } = useTranslation();
  const insets = useContext(SafeAreaInsetsContext);
  const unavailable = auth.status === 'signed-out' ? auth.unavailableReason : undefined;
  const paddingTop = t.space[6] + (bare ? (insets?.top ?? 0) + t.space[6] : 0);
  const gap = t.space[4];

  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const header = useRef<ComponentRef<typeof View>>(null);
  // Measured on the screen: the frame is what can be seen (above the keyboard where it makes
  // room), and the header tells where the content starts, however far it is scrolled.
  const reveal = useCallback(
    (message: ComponentRef<typeof View>) => {
      frame.current?.measureInWindow((_x, top, _width, height) => {
        message.measureInWindow((_left, messageTop, _wide, messageHeight) => {
          if (messageTop >= top && messageTop + messageHeight <= top + height) return;
          header.current?.measureInWindow((_start, headerTop) => {
            const y = Math.max(0, paddingTop + messageTop - headerTop - gap);
            // Without animation, so nothing moves for someone who asked for less motion.
            scroller.current?.scrollTo({ y, animated: false });
          });
        });
      });
    },
    [paddingTop, gap],
  );

  return (
    <KeyboardAvoidingView
      style={[styles.fill, { backgroundColor: t.color.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View ref={frame} style={styles.fill} collapsable={false}>
        <ScrollView
          ref={scroller}
          style={styles.fill}
          contentContainerStyle={[styles.content, { padding: t.space[6], paddingTop, gap }]}
          keyboardShouldPersistTaps="handled"
        >
          <Reveal value={reveal}>
            <View ref={header} testID="auth-header" collapsable={false} style={{ gap: t.space[2] }}>
              <Text variant="title" accessibilityRole="header">
                {title}
              </Text>
              {subtitle ? <Text tone="muted">{subtitle}</Text> : null}
            </View>
            {unavailable ? (
              <Notice tone="warning" text={tr('auth:signInUnavailable', { reason: unavailable })} />
            ) : null}
            {typingError || error ? (
              <Notice
                tone="danger"
                text={typingError || error!}
                arrival={error ?? ''}
                attempt={attempt}
              />
            ) : null}
            {children ? <View style={{ gap: t.space[4] }}>{children}</View> : null}
          </Reveal>
        </ScrollView>
      </View>
      {action ? (
        <View
          style={[
            styles.action,
            {
              paddingHorizontal: t.space[6],
              paddingTop: t.space[2],
              paddingBottom: Math.max(insets?.bottom ?? 0, t.space[4]),
              gap: t.space[4],
            },
          ]}
        >
          {action}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/**
 * A tinted message box, announced by screen readers. In an `AuthLayout`, each new `arrival` (by
 * default, a danger's text), and the same one after a new `attempt`, is brought into view; focus
 * stays where it is.
 */
export function Notice({
  tone,
  text,
  arrival = tone === 'danger' ? text : '',
  attempt,
}: {
  tone: 'danger' | 'warning';
  text: string;
  arrival?: string;
  attempt?: number;
}) {
  const t = useTheme();
  const reveal = useContext(Reveal);
  const box = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (arrival && box.current) reveal?.(box.current);
  }, [arrival, attempt, reveal]);
  return (
    <View
      ref={box}
      accessible
      style={{
        backgroundColor: tone === 'danger' ? t.color.dangerTint : t.color.warningTint,
        borderRadius: t.radius.md,
        padding: t.space[3],
      }}
      accessibilityRole="alert"
    >
      <Text variant="bodyStrong" tone={tone}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 440, alignSelf: 'center' },
  action: { width: '100%', maxWidth: 440, alignSelf: 'center' },
});
