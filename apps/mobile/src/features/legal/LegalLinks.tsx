import { Linking, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { FALLBACK_LANGUAGE, i18n, Trans, useTranslation } from '@/i18n';

import { env } from '@/config/env';
import { useDirection } from '@/i18n/direction';
import { useTheme } from '@/theme/theme';
import { Button } from '@/ui/Button';
import { Text } from '@/ui/Text';

/**
 * Opens a legal page in the browser (`expo-web-browser` is not a dependency, so `Linking`), in the
 * language of the app's texts. The language is read at the tap, not at render: the React Compiler
 * can keep an old handler after a language change.
 */
export function openLegalUrl(address: string) {
  const url = address.replaceAll('{lang}', i18n.resolvedLanguage ?? FALLBACK_LANGUAGE);
  Linking.openURL(url).catch(() => undefined);
}

/** "By creating an account you accept the Terms and the Privacy policy", the two names tappable. */
export function TermsConsent() {
  // `Trans` does not follow language changes itself. Passing it `t` also gives the React
  // Compiler a value that changes with the language, so it does not reuse the old sentence.
  const { t } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const direction = useDirection();
  // Each link takes a finger's 44. A phone takes a tap on a link anywhere in its line, so the
  // lines are that far apart (the text scale multiplies them); links on two lines can't overlap.
  const lineHeight = Math.max(theme.type.caption.lineHeight, TOUCH / fontScale);
  // A browser takes it on the text and its padding only, which moves nothing. The Arabic font's
  // text is taller, so it needs less to reach 44 without running into the next line's link.
  const padding = { paddingVertical: direction === 'rtl' ? 12.5 : 14 };
  const link = [{ lineHeight }, Platform.OS === 'web' && [styles.webLink, padding]];
  return (
    <Text variant="caption" tone="muted" style={[styles.consent, { lineHeight }]}>
      <Trans
        t={t}
        i18nKey="legal:consent"
        components={{
          terms: (
            <Text
              variant="caption"
              tone="brand"
              style={link}
              accessibilityRole="link"
              onPress={() => openLegalUrl(env.termsUrl)}
            />
          ),
          privacy: (
            <Text
              variant="caption"
              tone="brand"
              style={link}
              accessibilityRole="link"
              onPress={() => openLegalUrl(env.privacyUrl)}
            />
          ),
        }}
      />
    </Text>
  );
}

/** The Account screen's "Legal" section. */
export function LegalSection() {
  const { t: tr } = useTranslation();
  const t = useTheme();
  return (
    <View style={{ gap: t.space[2] }}>
      <Text variant="bodyStrong" tone="muted">
        {tr('legal:section')}
      </Text>
      <Button
        kind="secondary"
        title={tr('legal:terms')}
        onPress={() => openLegalUrl(env.termsUrl)}
      />
      <Button
        kind="secondary"
        title={tr('legal:privacy')}
        onPress={() => openLegalUrl(env.privacyUrl)}
      />
    </View>
  );
}

const TOUCH = 44;

const styles = StyleSheet.create({
  // The space the far apart lines leave above and below is taken from the gaps around them.
  consent: { textAlign: 'center', marginVertical: -8 },
  // Above the plain text of the next line, which would otherwise take some of the taps.
  webLink: { position: 'relative' },
});
