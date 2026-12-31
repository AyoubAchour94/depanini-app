#!/usr/bin/env node
// `pnpm store:shots`: the App Store and Google Play pictures of both apps, in
// every language and size of store-shots/targets.json, from the web build.
//
// It starts the Auth emulator and the two Expo web apps on their own ports, runs
// e2e/web/store-screenshots.spec.ts once per language and size, drops the alpha
// channel, compresses without loss, checks the result, draws contact sheets and
// stops what it started. It also draws the Play feature graphics (drafts) from the
// Android pictures. No API and no database: the browser answers the API.
//
// Needs EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN (a public `pk.` token) in the
// environment. The token stays in this process and the test browser: the apps
// are started with a placeholder.
//
//   --out <dir>      default docs/store/screenshots (git-ignored)
//   --sheets <dir>   contact sheets; a full run writes them to docs/store/contact-sheets
//   --lang fr        --app user|driver        --device iphone-medium
//   --stub-map       a plain background instead of Mapbox (while working on the screens)

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { drawBanners } from './store-shots/banner.mjs';
import { checkPictures, targets } from './store-shots/check.mjs';
import { optimisePng } from './store-shots/png.mjs';
import { contactSheets } from './store-shots/sheets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORTS = {
  emulator: Number(process.env.STORE_SHOTS_EMULATOR_PORT ?? 9164),
  hub: Number(process.env.STORE_SHOTS_HUB_PORT ?? 4464),
  logging: Number(process.env.STORE_SHOTS_LOGGING_PORT ?? 4564),
  user: Number(process.env.STORE_SHOTS_USER_PORT ?? 8164),
  driver: Number(process.env.STORE_SHOTS_DRIVER_PORT ?? 8165),
  // Nothing listens here: the test browser answers the API itself.
  api: Number(process.env.STORE_SHOTS_API_PORT ?? 3164),
};

const { values: options } = parseArgs({
  options: {
    out: { type: 'string', default: path.join(root, 'docs/store/screenshots') },
    sheets: { type: 'string' },
    lang: { type: 'string', multiple: true, default: targets.locales },
    app: { type: 'string', multiple: true, default: Object.keys(targets.screens) },
    device: { type: 'string', multiple: true, default: targets.devices.map((d) => d.id) },
    'stub-map': { type: 'boolean', default: false },
  },
});
const out = path.resolve(options.out);
const devices = targets.devices.filter((d) => options.device.includes(d.id));
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'depanini-store-shots-'));
const children = [];

const log = (message) => console.log(`[store:shots] ${message}`);

function stopAll() {
  for (const child of children.splice(0)) {
    if (child.exitCode !== null) continue;
    // The whole tree: pnpm and Expo start node processes that outlive their parent.
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
    } else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
    }
  }
}

function fail(message) {
  console.error(`\n[store:shots] ${message}`);
  stopAll();
  process.exit(1);
}

process.on('SIGINT', () => fail('interrupted'));

const isListening = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ host: 'localhost', port });
    socket.once('connect', () => {
      socket.end();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

async function waitFor(port, label, child, logFile) {
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline && child.exitCode === null) {
    if (await isListening(port)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  fail(`${label} did not start on port ${port}.\n${fs.readFileSync(logFile, 'utf8').slice(-3000)}`);
}

/** `pnpm` is a .cmd on Windows, so it goes through the shell. */
const command = (parts) => parts.map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(' ');

function start(name, parts, { cwd, env }) {
  const logFile = path.join(work, `${name}.log`);
  const stream = fs.openSync(logFile, 'w');
  const child = spawn(command(parts), {
    cwd,
    env,
    shell: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', stream, stream],
  });
  children.push(child);
  return { child, logFile };
}

async function main() {
  const token = process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '';
  if (!options['stub-map'] && !token.startsWith('pk.')) {
    fail('Set EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN to a public (pk.) Mapbox token, or pass --stub-map.');
  }
  for (const [name, port] of Object.entries(PORTS)) {
    if (await isListening(port)) fail(`Port ${port} (${name}) is taken.`);
  }

  const built = spawnSync(command(['pnpm', '--filter', '@depanini/shared', 'build']), {
    cwd: root,
    shell: true,
    stdio: 'ignore',
  });
  if (built.status !== 0) fail('Could not build packages/shared.');

  const config = path.join(work, 'firebase.json');
  fs.writeFileSync(
    config,
    JSON.stringify({
      emulators: {
        auth: { port: PORTS.emulator },
        hub: { port: PORTS.hub },
        logging: { port: PORTS.logging },
        ui: { enabled: false },
      },
    }),
  );
  const emulator = start(
    'emulator',
    [
      'pnpm',
      'dlx',
      'firebase-tools@15.34.0',
      'emulators:start',
      '--only',
      'auth',
      '--project',
      'depanini-dev',
      '--config',
      config,
    ],
    { cwd: work, env: process.env },
  );

  const appEnv = {
    ...process.env,
    // Only what is set here: a developer's .env could point at real services.
    EXPO_NO_DOTENV: '1',
    CI: '1',
    BROWSER: 'none',
    EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN: 'pk.store-shots',
    EXPO_PUBLIC_WEB_API_URL: `http://localhost:${PORTS.api}`,
    EXPO_PUBLIC_WEB_AUTH_EMULATOR_URL: `http://localhost:${PORTS.emulator}`,
    EXPO_PUBLIC_FIREBASE_WEB_CONFIG: JSON.stringify({
      apiKey: 'fake-api-key',
      authDomain: 'depanini-dev.firebaseapp.com',
      projectId: 'depanini-dev',
      appId: '1:1:web:1',
    }),
    EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '',
    EXPO_PUBLIC_APPLE_SIGN_IN: '0',
    EXPO_PUBLIC_SENTRY_DSN: '',
  };
  const web = options.app.map((app) => ({
    app,
    ...start(`web-${app}`, ['pnpm', 'exec', 'expo', 'start', '--web', '--port', `${PORTS[app]}`], {
      cwd: path.join(root, 'apps/mobile'),
      env: { ...appEnv, APP_VARIANT: app },
    }),
  }));

  await waitFor(PORTS.emulator, 'The Auth emulator', emulator.child, emulator.logFile);
  for (const { app, child, logFile } of web) {
    await waitFor(PORTS[app], `The ${app} web app`, child, logFile);
  }
  log('emulator and web apps are up');

  for (const locale of options.lang) {
    for (const device of devices) {
      const raw = path.join(work, 'raw', locale, device.id);
      log(`${locale}, ${device.id}`);
      const run = spawnSync(
        command([
          'pnpm',
          'exec',
          'playwright',
          'test',
          '-c',
          'playwright.store.config.ts',
          ...(options.app.length === 1
            ? ['-g', `${options.app[0] === 'user' ? 'customer' : 'driver'} pictures`]
            : []),
        ]),
        {
          cwd: root,
          shell: true,
          stdio: 'inherit',
          env: {
            ...process.env,
            E2E_STORE_SHOTS_DIR: raw,
            E2E_STORE_SHOTS_SCALE: `${device.scale}`,
            E2E_SHOTS_VIEWPORT: `${device.width / device.scale}x${device.height / device.scale}`,
            E2E_LOCALE: locale,
            E2E_SHOTS_API_URL: `http://localhost:${PORTS.api}`,
            E2E_CUSTOMER_URL: `http://localhost:${PORTS.user}`,
            E2E_DRIVER_URL: `http://localhost:${PORTS.driver}`,
            ...(options['stub-map'] ? { E2E_SHOTS_MAP_STUB: '1' } : {}),
          },
        },
      );
      if (run.status !== 0) fail(`The pictures for ${locale}, ${device.id} failed.`);
      for (const app of options.app) {
        const folder = path.join(out, app, locale, device.id);
        fs.rmSync(folder, { recursive: true, force: true });
        fs.mkdirSync(folder, { recursive: true });
        for (const name of targets.screens[app]) {
          const png = fs.readFileSync(path.join(raw, app, `${name}.png`));
          fs.writeFileSync(path.join(folder, `${name}.png`), optimisePng(png));
        }
      }
    }
  }
  stopAll();

  const made = { apps: options.app, locales: options.lang, devices: devices.map((d) => d.id) };
  // The feature graphic shows a real screen, taken from the Android pictures.
  made.banners = made.devices.includes('android-phone');
  if (made.banners) await drawBanners(out, made);
  const problems = checkPictures(out, made);
  if (problems.length) fail(problems.join('\n'));
  const full =
    !options['stub-map'] &&
    made.banners &&
    made.devices.length === targets.devices.length &&
    made.apps.length === Object.keys(targets.screens).length &&
    made.locales.length === targets.locales.length;
  const sheets =
    options.sheets ?? (full ? path.join(root, 'docs/store/contact-sheets') : undefined);
  if (sheets) await contactSheets(out, path.resolve(sheets), made);
  let bytes = 0;
  for (const file of fs.readdirSync(out, { recursive: true })) {
    if (file.endsWith('.png')) bytes += fs.statSync(path.join(out, file)).size;
  }
  log(`done: ${out} (${(bytes / 1024 / 1024).toFixed(1)} MiB)`);
  fs.rmSync(work, { recursive: true, force: true });
}

main().catch((error) => fail(error.stack ?? String(error)));
