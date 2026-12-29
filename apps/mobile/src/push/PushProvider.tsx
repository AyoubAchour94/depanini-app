import type { NearbyRequest, PushData } from '@depanini/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, useSegments } from 'expo-router';
import { type ReactNode, useEffect, useRef } from 'react';

import { JOB_KEY, NEARBY_KEY } from '@/api/driver';
import { useMe } from '@/api/me';
import { useAuth } from '@/auth/AuthProvider';
import { hasProfileFor } from '@/features/profile/onboarding';
import { variant } from '@/variant/variant';

import { registerForPush, setPushUser, subscribePushTaps, watchPushToken } from '.';
import { pushRoute } from './routing';

/**
 * The screens in front of the app (see the root layout). Each redirects home once its guard
 * closes, and that redirect would replace a screen opened from here at the same moment.
 */
const GATE_SCREENS = new Set([
  'sign-in',
  'sign-up',
  'forgot-password',
  'loading-account',
  'onboarding',
]);

/** A tapped notification waiting for its screen. */
interface PendingTap {
  data: PushData;
  /** Who was signed in when it was tapped; null while the saved session was still loading. */
  uid: string | null;
}

/**
 * Connects the app to push while someone is signed in: registers the token
 * when permission was already granted, keeps it fresh, and opens the right
 * screen when a notification is tapped. A tap that arrives before the account
 * and profile are loaded (the app was closed) waits for them and for the router
 * to leave the screens in front of the app. It opens only for the person it was
 * tapped for: a tap made while signed out opens nothing. Asking for permission
 * is not done here: see `registerForPush` and where it is called.
 */
export function PushProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const auth = useAuth();
  const uid = auth.status === 'signed-in' ? auth.user.uid : null;
  const signedOut = auth.status === 'signed-out';
  const me = useMe();
  const accountLoaded = Boolean(uid && me.data);
  const segments: string[] = useSegments();
  const inApp = !GATE_SCREENS.has(segments[0] ?? '');
  const ready = Boolean(uid && me.data && hasProfileFor(me.data, variant) && inApp);
  const pending = useRef<PendingTap | null>(null);
  const readyRef = useRef(false);

  useEffect(() => {
    setPushUser(uid);
    if (!uid) return;
    return watchPushToken();
  }, [uid]);

  // Once the account exists on the API, register silently if the person already allowed pushes.
  useEffect(() => {
    if (accountLoaded) void registerForPush({ prompt: false });
  }, [accountLoaded, uid]);

  useEffect(() => {
    const open = () => {
      if (!pending.current || !readyRef.current) return;
      const { data } = pending.current;
      pending.current = null;
      const href = pushRoute(data, {
        isDriverApp: variant.isDriverApp,
        hasNearbyRequest: (id) =>
          Boolean(
            queryClient
              .getQueryData<NearbyRequest[]>(NEARBY_KEY)
              ?.some((request) => request.id === id),
          ),
        hasJob: Boolean(queryClient.getQueryData(JOB_KEY)),
      });
      if (href) router.navigate(href);
    };
    readyRef.current = ready;
    const waiting = pending.current;
    if (waiting) {
      // A tap meant for someone who has since signed out is not for the next person.
      const otherUser = waiting.uid !== null && waiting.uid !== uid;
      if (signedOut || otherUser) pending.current = null;
      // One from a cold start belongs to the session that was restored.
      else waiting.uid = uid;
    }
    open();
    return subscribePushTaps((data) => {
      if (signedOut) return;
      pending.current = { data, uid };
      open();
    });
  }, [ready, uid, signedOut, queryClient]);

  return children;
}
