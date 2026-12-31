import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { ExpoConfig } from 'expo/config';

import { ANDROID_CHANNEL_ID } from './src/push';

const PLUGIN = '@react-native-google-signin/google-signin';
const SCHEME = 'com.googleusercontent.apps.123-test';

const plist = (entries: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>${entries}</dict></plist>`;

describe('app.config', () => {
  const env = process.env;
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'depanini-config-'));
    process.env = { ...env };
  });

  afterEach(() => {
    process.env = env;
    fs.rmSync(dir, { recursive: true });
  });

  /** The config of a variant, with this GoogleService-Info.plist (or none). */
  function configFor(variant: 'user' | 'driver', contents?: string) {
    const file = path.join(dir, `${variant}.plist`);
    if (contents !== undefined) fs.writeFileSync(file, contents);
    process.env.APP_VARIANT = variant;
    process.env[`GOOGLE_SERVICE_INFO_PLIST_${variant.toUpperCase()}`] = file;
    let config!: ExpoConfig;
    jest.isolateModules(() => {
      config = (require('./app.config') as typeof import('./app.config')).default({
        config: {},
      } as Parameters<typeof import('./app.config').default>[0]);
    });
    return config;
  }

  /** A plugin's options. */
  const pluginOptions = (config: ExpoConfig, name: string) =>
    config.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === name)?.[1];

  /** The Google plugin's options. */
  const googlePlugin = (...args: Parameters<typeof configFor>) =>
    pluginOptions(configFor(...args), PLUGIN);

  it.each(['user', 'driver'] as const)('has Sign in with Apple in the %s variant', (variant) => {
    const config = configFor(variant);
    expect(config.ios?.usesAppleSignIn).toBe(true);
    expect(config.plugins).toContain('expo-apple-authentication');
  });

  it.each(['user', 'driver'] as const)("takes the %s variant's URL scheme", (variant) => {
    const scheme = `${SCHEME}-${variant}`;
    expect(
      googlePlugin(
        variant,
        plist(`<key>REVERSED_CLIENT_ID</key>\n\t<string>${scheme}</string><key>X</key><true/>`),
      ),
    ).toEqual({ iosDependencyManager: 'spm', iosUrlScheme: scheme });
  });

  it.each([
    ['the file is missing', undefined],
    ['the file has no client ID', plist('<key>GOOGLE_APP_ID</key><string>1:2:ios:3</string>')],
  ])('still evaluates when %s', (_name, contents) => {
    expect(googlePlugin('user', contents)).toEqual({ iosDependencyManager: 'spm' });
  });

  // React Native Firebase 27's Android SDK is compiled with a newer Kotlin than Expo's default;
  // without this only a native build fails.
  it.each(['user', 'driver'] as const)('builds the %s variant with Kotlin 2.4', (variant) => {
    expect(pluginOptions(configFor(variant), 'expo-build-properties')).toMatchObject({
      android: { kotlinVersion: '2.4.0' },
    });
  });

  // `expo-notifications` and `@react-native-firebase/messaging` both write the default channel
  // into the Android manifest, and the merge fails unless the two values are the same.
  it.each(['user', 'driver'] as const)(
    'gives both libraries the channel the %s app creates',
    (variant) => {
      expect(pluginOptions(configFor(variant), 'expo-notifications')).toMatchObject({
        defaultChannel: ANDROID_CHANNEL_ID,
      });
      // The whole file: every other key switches some Firebase behaviour.
      expect(JSON.parse(fs.readFileSync(path.join(__dirname, 'firebase.json'), 'utf8'))).toEqual({
        'react-native': { messaging_android_notification_channel_id: ANDROID_CHANNEL_ID },
      });
    },
  );

  // A renamed key would be ignored, and the library would write its empty default again.
  it('uses a firebase.json key that React Native Firebase reads', () => {
    const library = path.dirname(require.resolve('@react-native-firebase/messaging/package.json'));
    expect(fs.readFileSync(path.join(library, 'android', 'build.gradle'), 'utf8')).toContain(
      "getStringValue('messaging_android_notification_channel_id'",
    );
  });
});
