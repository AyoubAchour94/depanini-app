import { Linking, View } from 'react-native';
import { FALLBACK_LANGUAGE, i18n, Trans, useTranslation } from '@/i18n';

import { env } from '@/config/env';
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
  return (
    <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
      <Trans
        t={t}
        i18nKey="legal:consent"
        components={{
          terms: (
            <Text
              variant="caption"
              tone="brand"
              accessibilityRole="link"
              onPress={() => openLegalUrl(env.termsUrl)}
            />
          ),
          privacy: (
            <Text
              variant="caption"
              tone="brand"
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
