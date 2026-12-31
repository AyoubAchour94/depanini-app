// What a set of store pictures has to be: see targets.json, which records the
// stores' rules with their sources and the date they were read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { pngHeader } from './png.mjs';

export const targets = JSON.parse(fs.readFileSync(new URL('./targets.json', import.meta.url)));

/** What is wrong with one picture that must be `width` x `height`. */
function checkPicture(file, label, { width, height }) {
  if (!fs.existsSync(file)) return [`${label} is missing`];
  const data = fs.readFileSync(file);
  const header = pngHeader(data);
  const problems = [];
  if (header.width !== width || header.height !== height) {
    problems.push(`${label} is ${header.width}x${header.height}, not ${width}x${height}`);
  }
  if (header.depth !== 8 || header.colorType !== 2) {
    problems.push(`${label} must be a 24-bit PNG without alpha`);
  }
  if (data.length > targets.maxBytes) {
    problems.push(`${label} is ${data.length} bytes, over the limit of ${targets.maxBytes}`);
  }
  return problems;
}

/**
 * The problems of the pictures under `root` (`<app>/<locale>/<device>/NN-name.png`,
 * and the Play feature graphic in `<app>/<locale>/`), an empty list when they are
 * fine. `only` narrows it to what one run made.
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
          problems.push(...checkPicture(path.join(folder, file), `${label}/${file}`, device));
        }
      }
      if (only.banners ?? true) {
        const { file } = targets.featureGraphic;
        problems.push(
          ...checkPicture(
            path.join(base, app, locale, file),
            `${app}/${locale}/${file}`,
            targets.featureGraphic,
          ),
        );
      }
    }
  }
  return problems;
}
