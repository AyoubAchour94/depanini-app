// What a set of store pictures has to be: see targets.json, which records the
// stores' rules with their sources and the date they were read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pngHeader } from './png.mjs';

export const targets = JSON.parse(fs.readFileSync(new URL('./targets.json', import.meta.url)));

/**
 * The problems of the pictures under `root` (`<app>/<locale>/<device>/NN-name.png`),
 * an empty list when they are fine. `only` narrows it to what one run made.
 */
export function checkPictures(root, only = {}) {
  const base = root instanceof URL ? fileURLToPath(root) : root;
  const problems = [];
  for (const [app, names] of Object.entries(targets.screens)) {
    if (only.apps && !only.apps.includes(app)) continue;
    for (const locale of only.locales ?? targets.locales) {
      for (const device of targets.devices) {
        if (only.devices && !only.devices.includes(device.id)) continue;
        const folder = path.join(base, app, locale, device.id);
        const label = `${app}/${locale}/${device.id}`;
        const present = fs.existsSync(folder) ? fs.readdirSync(folder) : [];
        const expected = names.map((name) => `${name}.png`);
        for (const file of present.filter((f) => !expected.includes(f))) {
          problems.push(`${label}/${file} is not expected`);
        }
        for (const file of expected) {
          if (!present.includes(file)) {
            problems.push(`${label}/${file} is missing`);
            continue;
          }
          const data = fs.readFileSync(path.join(folder, file));
          const { width, height, depth, colorType } = pngHeader(data);
          if (width !== device.width || height !== device.height) {
            problems.push(
              `${label}/${file} is ${width}x${height}, not ${device.width}x${device.height}`,
            );
          }
          if (depth !== 8 || colorType !== 2) {
            problems.push(`${label}/${file} must be a 24-bit PNG without alpha`);
          }
          if (data.length > targets.maxBytes) {
            problems.push(
              `${label}/${file} is ${data.length} bytes, over the limit of ${targets.maxBytes}`,
            );
          }
        }
      }
    }
  }
  return problems;
}
