import fs from 'node:fs';
import path from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

// JSON, not ./src/variant/variants.ts: Expo's config loader only transpiles this file.
import VARIANTS from './src/variant/variants.json';

/**
 * One codebase, two apps. `APP_VARIANT` (user | driver) picks the identity;
 * it is set by the package.json scripts locally and by each eas.json profile.
 */
const variantName: string = process.env.APP_VARIANT ?? 'user';
if (variantName !== 'user' && variantName !== 'driver') {
  throw new Error(`APP_VARIANT must be "user" or "driver", got "${variantName}"`);
}
const variant = VARIANTS[variantName];

/** Paste the id printed by `eas init` here (README §2). Both variants share one EAS project. */
const EAS_PROJECT_ID: string | undefined = '3937cbee-f809-4e29-9246-9471f1785c0c';

/**
 * Firebase native config for this variant. On EAS the files come from file
 * environment variables (see CI.md); locally from `firebase/<variant>/`
 * (git-ignored, see README §3). Returns undefined when absent.
 */
function firebaseFile(envVar: string, fileName: string): string | undefined {
  const candidate = process.env[envVar] ?? `./firebase/${variant.variant}/${fileName}`;
  return fs.existsSync(path.resolve(__dirname, candidate)) ? candidate : undefined;
}

const suffix = variant.variant.toUpperCase();
const googleServicesJson = firebaseFile(`GOOGLE_SERVICES_JSON_${suffix}`, 'google-services.json');
const googleServiceInfoPlist = firebaseFile(
  `GOOGLE_SERVICE_INFO_PLIST_${suffix}`,
  'GoogleService-Info.plist',
);

// The Firebase config plugins fail the native build when the config file is
// missing, so they are only applied when both files exist. Without them the
// app still builds and runs; `initFirebase()` reports "not configured".
const firebaseConfigured = Boolean(googleServicesJson && googleServiceInfoPlist);

/**
 * The URL scheme Google returns to on iOS (the reversed client ID), from the variant's
 * `GoogleService-Info.plist`. Undefined without the file, or when it predates enabling Google
 * sign-in in Firebase and so has no client ID.
 */
function googleUrlScheme(): string | undefined {
  if (!googleServiceInfoPlist) return undefined;
  const plist = fs.readFileSync(path.resolve(__dirname, googleServiceInfoPlist), 'utf8');
  return /<key>REVERSED_CLIENT_ID<\/key>\s*<string>\s*(com\.googleusercontent\.apps\.[^<\s]+)/.exec(
    plist,
  )?.[1];
}
const iosUrlScheme = googleUrlScheme();

const locationUsage =
  'Depanini needs your location to find nearby tow trucks and show your position to drivers on the way.';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: variant.appName,
  slug: 'depanini',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: variant.scheme,
  userInterfaceStyle: 'automatic',
  // Localized iOS permission prompts (InfoPlist strings); the English text in this file is the fallback.
  locales: {
    en: './locales/en.json',
    fr: './locales/fr.json',
    ar: './locales/ar.json',
  },
  ios: {
    bundleIdentifier: variant.bundleId,
    // The capability must also be on for the bundle ID at Apple (README §3), or signing fails.
    usesAppleSignIn: true,
    googleServicesFile: googleServiceInfoPlist,
    // Standard encryption only (HTTPS/TLS); answers the export-compliance question at upload.
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      NSLocationWhenInUseUsageDescription: locationUsage,
    },
  },
  android: {
    package: variant.bundleId,
    googleServicesFile: googleServicesJson,
    permissions: ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION'],
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  // Web is a development convenience for UI checks (`pnpm web:user`), not a shipped target.
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-font',
    [
      'expo-splash-screen',
      {
        backgroundColor: variant.brandColor,
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    // Foreground location only: no "Always" prompt, no background-location permission.
    [
      'expo-location',
      {
        locationWhenInUsePermission: locationUsage,
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
        isIosBackgroundLocationEnabled: false,
      },
    ],
    // Driver documents: the camera and the photo library, only when the driver adds a page.
    [
      'expo-image-picker',
      {
        photosPermission: 'Depanini Driver needs your photos so you can upload your documents.',
        cameraPermission: 'Depanini Driver needs your camera so you can photograph your documents.',
        microphonePermission: false,
      },
    ],
    // Push: permission is only asked for at the moments the app picks (src/push/). The tint
    // is the variant's brand colour; `default` is the channel the API sends to.
    [
      'expo-notifications',
      {
        icon: './assets/images/android-icon-monochrome.png',
        color: variant.brandColor,
        defaultChannel: 'default',
      },
    ],
    // Error reporting (src/observability). Source maps are not uploaded yet (CI.md), so the
    // build must not try to: it has no auth token.
    ['@sentry/react-native/expo', { disableAutoUpload: true }],
    // Reads the secret RNMAPBOX_MAPS_DOWNLOAD_TOKEN from the environment at build time.
    '@rnmapbox/maps',
    ...(firebaseConfigured
      ? [
          '@react-native-firebase/app',
          '@react-native-firebase/auth',
          '@react-native-firebase/messaging',
        ]
      : []),
    // Google sign-in. Its iOS SDK must come from the same package manager as Firebase's (see
    // below), or the libraries they share are linked twice.
    [
      '@react-native-google-signin/google-signin',
      { iosDependencyManager: 'spm', ...(iosUrlScheme ? { iosUrlScheme } : {}) },
    ],
    // Sign in with Apple, with `ios.usesAppleSignIn` above.
    'expo-apple-authentication',
    // React Native Firebase uses Swift Package Manager on iOS, which needs dynamic frameworks. On
    // Android its Firebase SDK is compiled with Kotlin 2.4, which Expo SDK 58's default (2.2) can't read.
    [
      'expo-build-properties',
      { ios: { useFrameworks: 'dynamic' }, android: { kotlinVersion: '2.4.0' } },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    appVariant: variant.variant,
    firebaseConfigured,
    eas: EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined,
  },
});
