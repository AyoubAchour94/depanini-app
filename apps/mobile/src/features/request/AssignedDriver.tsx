import type { TowRequest } from '@depanini/shared';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { formatPhone } from '@/features/account/phone';
import { PlateText } from '@/features/profile/PlateText';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { Avatar } from '@/ui/Avatar';
import { Divider } from '@/ui/Divider';
import { Num } from '@/ui/Num';
import { RoundButton } from '@/ui/RoundButton';
import { Text } from '@/ui/Text';
import { WidestWord } from '@/ui/WidestWord';
import { unbroken, wordsOf } from '@/ui/lineBreaks';

import { useRequestStrings } from './strings';
import { truckTypeLabel } from './truck';

/**
 * Who is coming: avatar, name, truck and plate, a round Call button (none
 * once completed: the phone and plate are gone then) and the fare agreed,
 * paid in cash to the driver.
 */
export function AssignedDriver({ request }: { request: TowRequest }) {
  const t = useRequestStrings();
  const { t: tr } = useTranslation();
  const theme = useTheme();
  const { driver, agreedFare } = request;
  // The widths of the plate and of the name's widest word: where the call button leaves
  // less, the button moves under them.
  const [plateWidth, setPlateWidth] = useState(0);
  const [nameWidth, setNameWidth] = useState(0);
  if (!driver) return null;
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={styles.row}>
        <Avatar name={driver.fullName} size={56} />
        <View style={[styles.who, { flexBasis: Math.max(nameWidth, plateWidth + PLATE_SIDES) }]}>
          <Text variant="bodyStrong" style={styles.name}>
            {driver.fullName}
          </Text>
          <Text tone="muted">{truckTypeLabel(tr, driver.truckType)}</Text>
          {driver.plateNumber ? (
            <View
              style={[
                styles.plate,
                { borderColor: theme.color.plate, borderRadius: theme.radius.xs },
              ]}
            >
              <Text variant="label" style={{ color: theme.color.plate }}>
                <PlateText plate={driver.plateNumber} />
              </Text>
            </View>
          ) : null}
        </View>
        {driver.phone ? (
          <RoundButton
            tone="brand"
            accessibilityLabel={t.callPhone(formatPhone(driver.phone))}
            onPress={() => void Linking.openURL(`tel:${driver.phone}`)}
          >
            <Text variant="label" tone="onBrand">
              {t.callDriver}
            </Text>
          </RoundButton>
        ) : null}
      </View>
      <WidestWord words={wordsOf(driver.fullName)} variant="bodyStrong" onWidth={setNameWidth} />
      {driver.plateNumber ? (
        <WidestWord
          words={[unbroken(driver.plateNumber)]}
          variant="label"
          onWidth={setPlateWidth}
        />
      ) : null}
      {agreedFare ? (
        <>
          <Divider />
          <View style={styles.fareRow}>
            <Text tone="muted" style={styles.fareLabel}>
              {t.fareCashLabel}
            </Text>
            <Num size="small" value={agreedFare} unit="TND" />
          </View>
        </>
      ) : null}
    </View>
  );
}

const PLATE_BORDER = 1.5;
const PLATE_PADDING = 8;
/** What the plate's box adds to its text. */
const PLATE_SIDES = 2 * (PLATE_BORDER + PLATE_PADDING) + 1; // 1: a width measured in whole pixels

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  // Up to the whole row, where a longer word breaks.
  who: { flexGrow: 1, flexShrink: 1, maxWidth: '100%', gap: 2, alignItems: 'flex-start' },
  // Shrunk to its text, a box is otherwise as wide as the longest word.
  name: { maxWidth: '100%' },
  plate: {
    borderWidth: PLATE_BORDER,
    paddingHorizontal: PLATE_PADDING,
    paddingVertical: 2,
    marginTop: 2,
  },
  fareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  fareLabel: { flex: 1 },
});
