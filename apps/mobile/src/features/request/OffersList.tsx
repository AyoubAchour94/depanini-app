import type { CustomerOffer, TowRequest } from '@depanini/shared';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import { apiErrorText } from '@/api/errorText';
import { useAcceptOffer, useDeclineOffer, useOffers } from '@/api/towRequests';
import { RatingBadge } from '@/features/trip/RatingBadge';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme/theme';
import { Avatar } from '@/ui/Avatar';
import { BUTTON_SIDES, Button } from '@/ui/Button';
import { Divider } from '@/ui/Divider';
import { Num } from '@/ui/Num';
import { Pill } from '@/ui/Pill';
import { Text } from '@/ui/Text';
import { WidestWord } from '@/ui/WidestWord';
import { wordsOf } from '@/ui/lineBreaks';

import { confirmAccept } from './confirm';
import { useRequestStrings } from './strings';
import { truckTypeLabel } from './truck';

/**
 * What an open request shows first: "Waiting for drivers…" until offers come
 * in, then the drivers' offers in the order the API returns them (lowest fare
 * first). Every offer is compared on the same columns: who (rating and truck),
 * the fare, how far away.
 */
export function OffersList({ request, focused }: { request: TowRequest; focused: boolean }) {
  const t = useRequestStrings();
  const theme = useTheme();
  const offers = useOffers(request.id, { poll: focused });
  const accept = useAcceptOffer();
  const decline = useDeclineOffer();
  // The widest word of each button's title: with large text the buttons grow to hold theirs.
  const [declineWord, setDeclineWord] = useState(0);
  const [acceptWord, setAcceptWord] = useState(0);

  const onAccept = async (offer: CustomerOffer) => {
    if (!(await confirmAccept(offer.driver.fullName, offer.fare))) return;
    accept.mutate(offer.id);
  };

  const list = offers.data ?? [];
  const busy = accept.isPending || decline.isPending;
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={styles.header}>
        <Text variant="title" style={styles.title}>
          {list.length > 0 ? t.offersCount(list.length) : t.waitingForDrivers}
        </Text>
        <Text tone="muted">
          {t.yourFare} <Text variant="bodyStrong">{t.fareAmount(request.proposedFare)}</Text>
        </Text>
      </View>
      <Text tone="muted">{list.length > 0 ? t.offersHint : t.waitingHint}</Text>
      <WidestWord words={wordsOf(t.decline)} variant="button" onWidth={setDeclineWord} />
      <WidestWord words={wordsOf(t.accept)} variant="button" onWidth={setAcceptWord} />
      {offers.isError && !offers.data ? <Text tone="danger">{t.offersFailed}</Text> : null}
      {accept.isError ? (
        <Text tone="danger">
          {accept.error instanceof ApiError && accept.error.status === 409
            ? t.offerGone
            : apiErrorText(accept.error, t.acceptFailed)}
        </Text>
      ) : null}
      {decline.isError ? (
        <Text tone="danger">{apiErrorText(decline.error, t.declineFailed)}</Text>
      ) : null}
      {list.map((offer, i) => {
        const higher = offer.fare > request.proposedFare;
        const matches = offer.fare === request.proposedFare;
        return (
          <View key={offer.id} style={{ gap: theme.space[3] }}>
            {i > 0 ? <Divider /> : null}
            <OfferSummary offer={offer} matches={matches} higher={higher} />
            <View style={styles.actions}>
              <View
                testID="offer-decline"
                style={[styles.decline, { minWidth: declineWord + BUTTON_SIDES }]}
              >
                <Button
                  kind="secondary"
                  title={t.decline}
                  // By place: when the list changes, another driver's button takes it.
                  action={`decline ${i}`}
                  disabled={busy}
                  onPress={() => decline.mutate(offer.id)}
                />
              </View>
              <View
                testID="offer-accept"
                style={[styles.accept, { minWidth: acceptWord + BUTTON_SIDES }]}
              >
                <Button
                  title={t.accept}
                  action={`accept ${i}`}
                  disabled={busy}
                  onPress={() => void onAccept(offer)}
                />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Who offers (rating and truck), the fare and how far away. */
function OfferSummary({
  offer,
  matches,
  higher,
}: {
  offer: CustomerOffer;
  matches: boolean;
  higher: boolean;
}) {
  const t = useRequestStrings();
  const { t: tr } = useTranslation();
  // The widest word of the name and truck: with large text the price moves under them.
  const [word, setWord] = useState(0);
  const truck = truckTypeLabel(tr, offer.driver.truckType);
  return (
    <View>
      <View style={styles.row}>
        <Avatar name={offer.driver.fullName} size={48} />
        <View style={[styles.who, { flexBasis: word }]}>
          <View style={styles.nameRow}>
            <Text variant="bodyStrong" style={styles.name}>
              {offer.driver.fullName}
            </Text>
            {matches ? <Pill tone="success" label={t.yourFare} /> : null}
            {higher ? <Pill tone="warning" label={t.offerHigher} /> : null}
          </View>
          <View style={styles.meta}>
            {offer.driver.rating ? (
              <>
                <RatingBadge rating={offer.driver.rating} />
                <Text tone="muted"> · </Text>
              </>
            ) : null}
            <Text tone="muted">{truck}</Text>
          </View>
        </View>
        <View style={styles.price}>
          <Num size="small" value={offer.fare} unit="TND" tone={higher ? 'warning' : 'text'} />
          <Text variant="caption" tone="muted">
            {t.offerEta(offer.etaMin)}
          </Text>
        </View>
      </View>
      <WidestWord
        words={wordsOf(`${offer.driver.fullName} ${truck}`)}
        variant="bodyStrong"
        onWidth={setWord}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { flexShrink: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  // Its basis is its widest word, up to the whole row, where a longer one breaks.
  who: { flexGrow: 1, flexShrink: 1, maxWidth: '100%', gap: 2 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, maxWidth: '100%' },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  price: { alignItems: 'flex-end', marginStart: 'auto', gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  decline: { flex: 1 },
  accept: { flex: 2 },
});
