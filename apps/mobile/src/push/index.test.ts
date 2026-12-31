import { getToken, onTokenRefresh } from '@react-native-firebase/messaging';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { deleteDevice, putDevice } from '@/api/devices';

import {
  configurePush,
  registerForPush,
  setPushAccount,
  setPushUser,
  subscribePushTaps,
  unregisterPush,
  watchPushToken,
} from '.';
import {
  androidNotification,
  androidTappedNotification,
  iosNotification,
  tapOf,
} from './payloadFixtures';

jest.mock('@/api/devices', () => ({
  putDevice: jest.fn(async () => undefined),
  deleteDevice: jest.fn(async () => undefined),
}));

const notifications = jest.mocked(Notifications);
const fcmToken = jest.mocked(getToken);
const refresh = jest.mocked(onTokenRefresh);
const device = Device as { isDevice: boolean };
const put = jest.mocked(putDevice);
const del = jest.mocked(deleteDevice);

// The module remembers users and tokens, so every test signs in as someone new.
let counter = 0;
function signIn() {
  const uid = `uid-${++counter}`;
  setPushUser(uid);
  return uid;
}

const granted = { granted: true, canAskAgain: true } as Notifications.NotificationPermissionsStatus;
const denied = { granted: false, canAskAgain: true } as Notifications.NotificationPermissionsStatus;

beforeEach(() => {
  jest.clearAllMocks();
  device.isDevice = true;
  notifications.getPermissionsAsync.mockResolvedValue(denied);
  notifications.requestPermissionsAsync.mockResolvedValue(denied);
  fcmToken.mockResolvedValue('fcm-1');
  notifications.getLastNotificationResponse.mockReturnValue(null);
});

describe('registerForPush', () => {
  it('asks for permission and registers the token', async () => {
    signIn();
    notifications.requestPermissionsAsync.mockResolvedValue(granted);

    await registerForPush();

    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith({ token: 'fcm-1', platform: 'ios', appVariant: 'user' });
  });

  it('reads the FCM token only after permission is granted, with one prompt', async () => {
    signIn();
    const order: string[] = [];
    notifications.requestPermissionsAsync.mockImplementationOnce(async () => {
      order.push('permission');
      return granted;
    });
    fcmToken.mockImplementationOnce(async () => {
      order.push('token');
      return 'fcm-1';
    });

    await registerForPush();

    expect(order).toEqual(['permission', 'token']);
    expect(notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('registers with the platform of the phone', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    const original = Platform.OS;
    Platform.OS = 'android';
    try {
      await registerForPush();
    } finally {
      Platform.OS = original;
    }
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ platform: 'android' }));
  });

  it('does not ask again when permission was already granted', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);

    await registerForPush();

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('registers nothing when permission is denied', async () => {
    signIn();

    await registerForPush();

    expect(fcmToken).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('only registers silently, without asking, when told not to prompt', async () => {
    signIn();
    await registerForPush({ prompt: false });
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();

    notifications.getPermissionsAsync.mockResolvedValue(granted);
    await registerForPush({ prompt: false });
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('asks only once per user, however often it is triggered', async () => {
    signIn();
    await registerForPush();
    await registerForPush();
    expect(notifications.getPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('does not ask when the OS no longer lets the app ask', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as Notifications.NotificationPermissionsStatus);

    await registerForPush();

    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('skips simulators', async () => {
    signIn();
    device.isDevice = false;

    await registerForPush();

    expect(notifications.getPermissionsAsync).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('does nothing when nobody is signed in', async () => {
    setPushUser(null);
    await registerForPush();
    expect(notifications.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('does not send a token the API already has', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    await registerForPush({ prompt: false });
    await registerForPush({ prompt: false });
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('never throws when the push service or the API fails', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    put.mockRejectedValueOnce(new Error('offline'));

    await expect(registerForPush({ prompt: false })).resolves.toBeUndefined();

    // Not remembered, so the next trigger sends it again.
    await registerForPush({ prompt: false });
    expect(put).toHaveBeenCalledTimes(2);
  });
});

describe('watchPushToken', () => {
  function listener() {
    const unsubscribe = jest.fn();
    refresh.mockReturnValue(unsubscribe);
    const stop = watchPushToken();
    const [, callback] = refresh.mock.calls[0]!;
    return { callback, stop, unsubscribe };
  }
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it('registers a refreshed token', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    const { callback, stop, unsubscribe } = listener();

    callback('fcm-2');
    await flush();

    expect(put).toHaveBeenCalledWith(expect.objectContaining({ token: 'fcm-2' }));
    stop();
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('ignores a new token without permission or a signed-in user', async () => {
    signIn();
    const { callback } = listener();
    callback('fcm-3');
    await flush();
    expect(put).not.toHaveBeenCalled();

    setPushUser(null);
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    callback('fcm-3');
    await flush();
    expect(put).not.toHaveBeenCalled();
  });
});

describe('unregisterPush', () => {
  it('deletes the token the user registered', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    await registerForPush({ prompt: false });

    await unregisterPush();

    expect(del).toHaveBeenCalledWith('fcm-1');
  });

  it('looks the token up when this run never registered one', async () => {
    signIn();
    notifications.getPermissionsAsync.mockResolvedValue(granted);
    fcmToken.mockResolvedValue('fcm-old');

    await unregisterPush();

    expect(del).toHaveBeenCalledWith('fcm-old');
  });

  it('does nothing without a token, and swallows failures', async () => {
    signIn();
    await unregisterPush();
    expect(del).not.toHaveBeenCalled();

    notifications.getPermissionsAsync.mockResolvedValue(granted);
    del.mockRejectedValueOnce(new Error('offline'));
    await expect(unregisterPush()).resolves.toBeUndefined();
  });

  it('gives up waiting for a slow API', async () => {
    jest.useFakeTimers();
    try {
      signIn();
      notifications.getPermissionsAsync.mockResolvedValue(granted);
      del.mockReturnValueOnce(new Promise(() => {}));
      const done = unregisterPush();
      await jest.advanceTimersByTimeAsync(3_100);
      await expect(done).resolves.toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('configurePush', () => {
  const requestId = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
  const accountId = '3e8f1d6a-2b4c-4d5e-8f70-91a2b3c4d5e6';
  const otherId = '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f';
  const listed = {
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  };
  const hidden = { ...listed, shouldShowList: false };

  /** What the phone does with a push that arrives while the app is open. */
  function arrive(data: unknown) {
    configurePush();
    const [handler] = notifications.setNotificationHandler.mock.calls.at(-1)!;
    return handler!.handleNotification({
      request: { identifier: 'n', content: { data } },
    } as Notifications.Notification);
  }

  afterEach(() => setPushAccount(undefined));

  it('shows pushes in the list only while the app is open', async () => {
    setPushAccount(accountId);
    await expect(
      arrive({ kind: 'trip_stage', requestId, recipientId: accountId }),
    ).resolves.toEqual(listed);
  });

  it('does not list a push for another account, or for anyone while signed out', async () => {
    const data = { kind: 'trip_stage', requestId, recipientId: otherId };
    setPushAccount(accountId);
    await expect(arrive(data)).resolves.toEqual(hidden);
    setPushAccount(null);
    await expect(arrive(data)).resolves.toEqual(hidden);
  });

  it('lists a push when it cannot tell who it is for, or who is here yet', async () => {
    setPushAccount(accountId);
    await expect(arrive({ kind: 'trip_stage', requestId })).resolves.toEqual(listed);
    await expect(arrive(undefined)).resolves.toEqual(listed);
    setPushAccount(undefined);
    await expect(arrive({ kind: 'trip_stage', requestId, recipientId: otherId })).resolves.toEqual(
      listed,
    );
  });

  it('creates the default channel on Android only', () => {
    configurePush();
    expect(notifications.setNotificationChannelAsync).not.toHaveBeenCalled();

    const original = Platform.OS;
    Platform.OS = 'android';
    try {
      configurePush();
    } finally {
      Platform.OS = original;
    }
    expect(notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'default',
      expect.objectContaining({ importance: 5 }),
    );
  });

  it('never asks for permission', () => {
    configurePush();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('subscribePushTaps', () => {
  const requestId = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
  const response = (identifier: string, data: unknown) =>
    ({
      notification: { request: { identifier, content: { data } } },
    }) as Notifications.NotificationResponse;
  const onTap = jest.fn();

  beforeEach(() => onTap.mockClear());

  it('reports a tap while the app is running', () => {
    subscribePushTaps(onTap);
    const [callback] = notifications.addNotificationResponseReceivedListener.mock.calls[0]!;

    callback(response('tap-1', { kind: 'offer_received', requestId }));

    expect(onTap).toHaveBeenCalledWith({ kind: 'offer_received', requestId });
  });

  it('reports the tap that opened the app from closed, once', () => {
    notifications.getLastNotificationResponse.mockReturnValue(
      response('cold-1', { kind: 'offer_accepted', requestId }),
    );

    subscribePushTaps(onTap);
    expect(onTap).toHaveBeenCalledWith({ kind: 'offer_accepted', requestId });

    // The listener may report the same notification again.
    const [callback] = notifications.addNotificationResponseReceivedListener.mock.calls[0]!;
    callback(response('cold-1', { kind: 'offer_accepted', requestId }));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('ignores data it does not understand', () => {
    subscribePushTaps(onTap);
    const [callback] = notifications.addNotificationResponseReceivedListener.mock.calls[0]!;

    callback(response('bad-1', { kind: 'unknown', requestId }));
    callback(response('bad-2', { kind: 'trip_stage', requestId: 'not-a-uuid' }));
    callback(response('bad-3', undefined));

    expect(onTap).not.toHaveBeenCalled();
  });

  it('stops listening when unsubscribed', () => {
    const subscription = { remove: jest.fn() };
    notifications.addNotificationResponseReceivedListener.mockReturnValue(subscription);

    subscribePushTaps(onTap)();

    expect(subscription.remove).toHaveBeenCalled();
  });
});

describe('push data as each platform delivers it', () => {
  const requestId = '7b0c8f2e-5d1a-4c3b-9e6f-2a1b3c4d5e6f';
  const accountId = '3e8f1d6a-2b4c-4d5e-8f70-91a2b3c4d5e6';
  const otherId = '5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f';
  const data = { kind: 'trip_stage', requestId, recipientId: accountId };
  const onTap = jest.fn();
  // Each notification gets its own identifier: the module remembers what it has routed.
  let sent = 0;
  const delivery = () => ({ identifier: `delivery-${++sent}` });
  const original = Platform.OS;

  beforeEach(() => onTap.mockClear());
  afterEach(() => {
    Platform.OS = original;
    setPushAccount(undefined);
  });

  /** Taps a notification while the app is running (in front or in the background). */
  function tap(...taps: Notifications.Notification[]) {
    subscribePushTaps(onTap);
    const [callback] = notifications.addNotificationResponseReceivedListener.mock.calls.at(-1)!;
    for (const notification of taps) callback(tapOf(notification));
  }

  /** Opens the app from closed with a tap. */
  function coldStart(notification: Notifications.Notification) {
    notifications.getLastNotificationResponse.mockReturnValue(tapOf(notification));
    subscribePushTaps(onTap);
  }

  /** Whether a push that arrives while the app is open goes to the notification list. */
  async function listed(notification: Notifications.Notification) {
    configurePush();
    const [handler] = notifications.setNotificationHandler.mock.calls.at(-1)!;
    return (await handler!.handleNotification(notification)).shouldShowList;
  }

  describe.each([
    ['ios', iosNotification, iosNotification],
    ['android', androidNotification, androidTappedNotification],
  ] as const)('on %s', (os, inForeground, tapped) => {
    beforeEach(() => {
      Platform.OS = os;
    });

    it('reads a tap that opened the app', () => {
      coldStart(tapped(data, delivery()));
      expect(onTap).toHaveBeenCalledWith(data);
    });

    it('reads a tap on a running app, without the keys that are not ours', () => {
      tap(tapped({ ...data, offerId: otherId }, delivery()));
      expect(onTap.mock.calls).toStrictEqual([[{ ...data, offerId: otherId }]]);
    });

    it('reads who a push in the foreground is for', async () => {
      setPushAccount(accountId);
      await expect(listed(inForeground(data, delivery()))).resolves.toBe(true);
      setPushAccount(otherId);
      await expect(listed(inForeground(data, delivery()))).resolves.toBe(false);
    });

    it.each([
      ['no data of ours', {}],
      ['an unknown kind', { kind: 'unknown', requestId }],
      ['a malformed id', { kind: 'trip_stage', requestId: 'not-a-uuid' }],
    ])('ignores a payload with %s', async (_, bad) => {
      tap(tapped(bad, delivery()));
      expect(onTap).not.toHaveBeenCalled();
      setPushAccount(accountId);
      await expect(listed(inForeground(bad, delivery()))).resolves.toBe(true);
    });
  });

  it('ignores an iOS notification with neither data nor a payload', () => {
    const empty = (trigger: unknown) =>
      ({
        request: { ...delivery(), content: { data: null }, trigger },
      }) as unknown as Notifications.Notification;

    tap(empty(null), empty({ type: 'push' }), empty({ type: 'push', payload: null }));

    expect(onTap).not.toHaveBeenCalled();
  });

  it('takes `content.data` before the iOS payload when it holds our data', () => {
    const notification = iosNotification({ ...data, kind: 'offer_received' }, delivery());
    notification.request.content.data = data;

    tap(notification);

    expect(onTap).toHaveBeenCalledWith(data);
  });

  // iOS names a remote notification after its `apns-collapse-id`, which all pushes about one
  // trip share:
  // https://developer.apple.com/documentation/usernotifications/unnotificationrequest/identifier
  it('reports a later iOS push that has the same identifier as an earlier one', () => {
    const identifier = `trip:${requestId}`;
    const enRoute = iosNotification(data, { identifier, date: 1_780_000_100 });
    const arrived = iosNotification(data, { identifier, date: 1_780_000_200 });

    tap(enRoute, enRoute, arrived);

    expect(onTap).toHaveBeenCalledTimes(2);
  });
});
