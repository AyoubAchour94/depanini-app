import { Platform } from 'react-native';

const NATIVE_URL = 'http://10.0.2.2:9099';
const WEB_URL = 'http://localhost:9099';

describe('the Auth emulator address', () => {
  const env = process.env;
  const dev = __DEV__;

  beforeEach(() => {
    process.env = {
      ...env,
      EXPO_PUBLIC_AUTH_EMULATOR_URL: NATIVE_URL,
      EXPO_PUBLIC_WEB_AUTH_EMULATOR_URL: WEB_URL,
    };
  });

  afterEach(() => {
    process.env = env;
    setDev(dev);
    jest.restoreAllMocks();
  });

  function setDev(value: boolean) {
    (globalThis as { __DEV__?: boolean }).__DEV__ = value;
  }

  /** What a build of this kind reads; the values are fixed when the module loads. */
  function emulatorUrl(os: typeof Platform.OS, isDev: boolean): string | undefined {
    let url: string | undefined;
    jest.isolateModules(() => {
      const isolated = jest.requireActual<typeof import('react-native')>('react-native');
      jest.replaceProperty(isolated.Platform, 'OS', os);
      setDev(isDev);
      url = jest.requireActual<typeof import('./env')>('./env').env.authEmulatorUrl;
    });
    return url;
  }

  it.each([
    ['android', NATIVE_URL],
    ['ios', NATIVE_URL],
    ['web', WEB_URL],
  ] as const)('is used in development but never in a release build on %s', (os, url) => {
    expect(emulatorUrl(os, true)).toBe(url);
    expect(emulatorUrl(os, false)).toBeUndefined();
  });

  it('ignores the address web shares with native in a release build too', () => {
    process.env = { ...env, EXPO_PUBLIC_AUTH_EMULATOR_URL: NATIVE_URL };
    expect(emulatorUrl('web', true)).toBe(NATIVE_URL);
    expect(emulatorUrl('web', false)).toBeUndefined();
  });
});

describe('the legal page addresses', () => {
  const env = process.env;

  afterEach(() => {
    process.env = env;
  });

  function urls(privacy?: string, terms?: string) {
    process.env = { ...env, EXPO_PUBLIC_PRIVACY_URL: privacy, EXPO_PUBLIC_TERMS_URL: terms };
    let read: string[] = [];
    jest.isolateModules(() => {
      const { privacyUrl, termsUrl } = jest.requireActual<typeof import('./env')>('./env').env;
      read = [privacyUrl, termsUrl];
    });
    return read;
  }

  const DEFAULTS = [
    'https://ayoubachour94.github.io/depanini-app/legal/privacy-{lang}/',
    'https://ayoubachour94.github.io/depanini-app/legal/terms-{lang}/',
  ];

  it('default to the GitHub Pages of the reader’s language', () => {
    expect(urls()).toEqual(DEFAULTS);
    expect(urls('', 'not an address')).toEqual(DEFAULTS);
  });

  it.each([
    ['https://example.com/privacy', 'https://example.com/terms'],
    ['https://example.com/{lang}/privacy', 'https://example.com/terms?lang={lang}'],
  ])('can be overridden with %s', (privacy, terms) => {
    expect(urls(privacy, terms)).toEqual([privacy, terms]);
  });
});
