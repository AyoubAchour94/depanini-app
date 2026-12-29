import { router } from 'expo-router';
import { useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useMe } from '@/api/me';
import { useSignOut } from '@/auth/useSignOut';
import { LegalSection } from '@/features/legal/LegalLinks';
import { profileFor } from '@/features/profile/onboarding';
import { describeTruck } from '@/features/profile/truck-types';
import { useRequestStrings } from '@/features/request/strings';
import { LANGUAGES, type LanguagePreference, useTranslation } from '@/i18n';
import { useLanguageSetting } from '@/i18n/language';
import { type ThemePreference, useTheme, useThemeSetting } from '@/theme/theme';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { ChoiceField } from '@/ui/ChoiceField';
import { Text } from '@/ui/Text';
import { WidestWord } from '@/ui/WidestWord';
import { variant } from '@/variant/variant';

import { formatPhone } from './phone';

/**
 * Lets a long email wrap before its "@" and dots instead of inside a word, by
 * putting a zero-width space there.
 */
const breakableEmail = (email: string) => email.replace(/[@.]/g, '\u200B$&');

/**
 * The signed-in account, this app's profile, and the appearance and language
 * settings. Sign-out and account deletion are pinned under the scrolling content.
 */
export function AccountScreen() {
  const { t: tr } = useTranslation();
  const requestStrings = useRequestStrings();
  const t = useTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const themeSetting = useThemeSetting();
  const languageSetting = useLanguageSetting();
  const me = useMe();
  const signOut = useSignOut();
  // The longest stretch of the email that a line cannot break.
  const [emailWidth, setEmailWidth] = useState(0);
  const profile = me.data ? profileFor(me.data, variant) : null;
  const driverProfile = variant.isDriverApp ? me.data?.driverProfile : null;
  const card = { backgroundColor: t.color.surface, borderRadius: t.radius.xl, padding: t.space[4] };

  const appearanceOptions: readonly { value: ThemePreference; label: string }[] = [
    { value: 'system', label: tr('account:appearance.system') },
    { value: 'light', label: tr('account:appearance.light') },
    { value: 'dark', label: tr('account:appearance.dark') },
  ];
  // Language names are written in their own language, so they are not translated.
  const languageOptions: readonly { value: LanguagePreference; label: string }[] = [
    { value: 'system', label: tr('account:language.system') },
    ...LANGUAGES.map(({ code, label }) => ({ value: code, label })),
  ];

  return (
    <View style={[styles.fill, { backgroundColor: t.color.background }]}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={{ padding: t.space[4], gap: t.space[4] }}
      >
        {/* An email too wide for the room beside the avatar moves under it. */}
        <View style={[card, styles.person, { gap: t.space[4] }]}>
          <Avatar name={profile?.fullName ?? me.data?.email ?? '?'} size={56} />
          {me.data?.email ? (
            <WidestWord
              // A line also breaks after a hyphen.
              words={breakableEmail(me.data.email).replaceAll('-', '-\u200B').split('\u200B')}
              variant={profile ? 'body' : 'heading'}
              onWidth={setEmailWidth}
            />
          ) : null}
          <View style={[styles.fill, { gap: t.space[1], minWidth: emailWidth }]}>
            {profile ? <Text variant="heading">{profile.fullName}</Text> : null}
            <Text variant={profile ? 'body' : 'heading'} tone={profile ? 'muted' : 'text'}>
              {me.data
                ? me.data.email
                  ? breakableEmail(me.data.email)
                  : tr('account:noEmail')
                : me.isError
                  ? tr('account:unavailable')
                  : '…'}
            </Text>
            {profile ? <Text tone="muted">{formatPhone(profile.phone)}</Text> : null}
            {driverProfile ? <Text tone="muted">{describeTruck(tr, driverProfile)}</Text> : null}
            {me.isError ? <Text tone="danger">{tr('account:loadFailed')}</Text> : null}
          </View>
        </View>
        {profile ? (
          <Button
            kind="secondary"
            title={tr('account:editDetails')}
            onPress={() => router.push('/profile')}
          />
        ) : null}
        <View style={[card, { gap: t.space[4] }]}>
          <ChoiceField
            reflow
            label={tr('account:appearance.label')}
            options={appearanceOptions}
            value={themeSetting.preference}
            onChange={themeSetting.setPreference}
          />
          <ChoiceField
            reflow
            label={tr('account:language.label')}
            options={languageOptions}
            value={languageSetting.preference}
            onChange={languageSetting.setPreference}
          />
        </View>
        {variant.isDriverApp ? null : (
          <Button
            kind="secondary"
            title={requestStrings.myRequests}
            onPress={() => router.push('/request/history')}
          />
        )}
        <LegalSection />
      </ScrollView>
      <View
        style={{
          paddingHorizontal: t.space[4],
          paddingTop: t.space[2],
          paddingBottom: Math.max(insets?.bottom ?? 0, t.space[2]),
          gap: t.space[2],
        }}
      >
        <Button
          size="big"
          kind="secondary"
          title={tr('account:signOut')}
          onPress={() => signOut.mutate()}
          loading={signOut.isPending}
        />
        {/* Stores require deletion to be easy to find, so it never scrolls out of sight. */}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/delete-account')}
          style={{ paddingVertical: t.space[3] }}
        >
          <Text variant="bodyStrong" tone="danger" style={styles.center}>
            {tr('account:deleteLink')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  person: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  center: { textAlign: 'center' },
});
