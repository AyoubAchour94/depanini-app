import type * as Notifications from 'expo-notifications';

/**
 * Notifications as `expo-notifications` hands them to JS for a push the API sends through FCM
 * (`notification` and `data`), for tests.
 *
 * iOS: FCM puts the `data` keys at the top level of the APNs payload, next to `aps` and its own
 * `gcm.*` and `google.*` keys, and expo fills `content.data` only from a `body` key:
 * https://firebase.google.com/docs/cloud-messaging/ios/receive-messages
 * https://github.com/expo/expo/blob/main/packages/expo-notifications/ios/ExpoNotifications/Notifications/NotificationRecords.swift
 *
 * Android: `content.data` is the FCM data map (foreground) or the launch intent's extras (tap):
 * https://firebase.google.com/docs/cloud-messaging/android/receive-messages
 * https://github.com/expo/expo/blob/main/packages/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/NotificationSerializer.java
 */

type Data = Record<string, string | undefined>;

interface Delivery {
  /** On iOS the `apns-collapse-id`, so pushes about the same thing share it; on Android unique. */
  identifier: string;
  date?: number;
}

export function iosNotification(data: Data, { identifier, date = 1_780_000_000 }: Delivery) {
  return {
    date,
    request: {
      identifier,
      content: { title: 'Depanini', body: 'Your driver is on the way.', data: null },
      trigger: {
        type: 'push',
        payload: {
          aps: {
            alert: { title: 'Depanini', body: 'Your driver is on the way.' },
            sound: 'default',
          },
          'gcm.message_id': `${date}000000`,
          'google.c.a.e': '1',
          'google.c.fid': 'fid-example',
          'google.c.sender.id': '123456789012',
          ...data,
        },
      },
    },
  } as unknown as Notifications.Notification;
}

/** A push that arrived while the app was open. */
export function androidNotification(data: Data, { identifier, date = 1_780_000_000 }: Delivery) {
  return {
    date,
    request: {
      identifier,
      content: { title: 'Depanini', body: 'Your driver is on the way.', data },
      trigger: { type: 'push', remoteMessage: { data } },
    },
  } as unknown as Notifications.Notification;
}

/** A tap on the notification Android itself showed while the app was in the background or closed. */
export function androidTappedNotification(data: Data, delivery: Delivery) {
  const extras = {
    'google.message_id': delivery.identifier,
    'google.sent_time': '1780000000',
    'google.delivered_priority': 'high',
    from: '123456789012',
    collapse_key: 'com.example.app',
    ...data,
  };
  return androidNotification(extras, delivery);
}

export function tapOf(
  notification: Notifications.Notification,
): Notifications.NotificationResponse {
  return { actionIdentifier: 'expo.modules.notifications.actions.DEFAULT', notification };
}
