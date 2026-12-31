import path from 'node:path';

import { build, createServer } from 'vite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const EMULATOR_URL = 'http://auth-emulator.test:9099';
const API_URL = 'https://api.test';
const root = path.resolve(import.meta.dirname, '..');

beforeEach(() => {
  vi.stubEnv('VITE_AUTH_EMULATOR_URL', EMULATOR_URL);
  vi.stubEnv('VITE_API_URL', API_URL);
});

afterEach(() => vi.unstubAllEnvs());

it.each(['production', 'development'])(
  'builds the app without the Auth emulator address (mode %s)',
  async (mode) => {
    vi.stubEnv('NODE_ENV', 'production');
    const result = await build({ root, mode, logLevel: 'error', build: { write: false } });
    const files = [result].flat().flatMap((bundle) => ('output' in bundle ? bundle.output : []));
    const code = files.map((file) => (file.type === 'chunk' ? file.code : file.source)).join('\n');
    // The other settings do reach the bundle, so the check below looks in the right place.
    expect(code.includes(API_URL)).toBe(true);
    expect(code.includes('auth-emulator.test')).toBe(false);
  },
  120_000,
);

it('keeps the Auth emulator address in the dev server', async () => {
  const server = await createServer({
    root,
    logLevel: 'error',
    server: { middlewareMode: true, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const config = await server.transformRequest('/src/config.ts');
    expect(config?.code).toContain(EMULATOR_URL);
  } finally {
    await server.close();
  }
}, 60_000);
