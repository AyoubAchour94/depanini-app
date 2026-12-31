import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

import { checkPictures, targets } from './store-shots/check.mjs';
import { decodePng, encodePng, optimisePng } from './store-shots/png.mjs';

// The store pictures made by `pnpm store:shots`: their size, format, count and weight.

/** A tiny RGBA picture with a recognisable pattern. */
function sample(width, height, channels) {
  const pixels = Buffer.alloc(width * height * channels, 255);
  for (let i = 0; i < width * height; i++) {
    pixels[i * channels] = i % 251;
    pixels[i * channels + 1] = (i * 7) % 251;
    pixels[i * channels + 2] = (i * 13) % 251;
  }
  return { width, height, channels, pixels };
}

test('optimising drops the alpha channel and keeps every colour', () => {
  const rgba = sample(17, 9, 4);
  const out = decodePng(optimisePng(encodePng(rgba)));
  assert.equal(out.channels, 3);
  assert.deepEqual([out.width, out.height], [17, 9]);
  for (let i = 0; i < 17 * 9; i++) {
    assert.deepEqual(out.pixels.subarray(i * 3, i * 3 + 3), rgba.pixels.subarray(i * 4, i * 4 + 3));
  }
});

test('a picture with see-through pixels is refused, not flattened silently', () => {
  const rgba = sample(2, 2, 4);
  rgba.pixels[3] = 128;
  assert.throws(() => optimisePng(encodePng(rgba)), /transparent/);
});

test('optimising does not grow a picture', () => {
  const picture = encodePng(sample(200, 100, 3));
  assert.ok(optimisePng(picture).length <= picture.length);
  assert.ok(zlib.inflateSync); // zlib is all it needs: no image library
});

test('the sizes obey the limits of their store', () => {
  for (const device of targets.devices) {
    const store = targets.stores[device.store];
    assert.equal(device.width % device.scale, 0, `${device.id}: whole CSS width`);
    assert.equal(device.height % device.scale, 0, `${device.id}: whole CSS height`);
    if (store.maxSide) {
      assert.ok(Math.min(device.width, device.height) >= store.minSide);
      assert.ok(Math.max(device.width, device.height) <= store.maxSide);
      assert.ok(device.height / device.width <= store.maxRatio);
    }
    for (const names of Object.values(targets.screens)) {
      assert.ok(names.length >= 4 && names.length <= 6);
      assert.ok(names.length >= store.minCount && names.length <= store.maxCount);
    }
  }
});

/** Only the header is read for the size and the format. */
function writeHeader(file, { width, height }) {
  const header = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(header);
  header.writeUInt32BE(13, 8);
  header.write('IHDR', 12);
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  header.set([8, 2], 24);
  fs.writeFileSync(file, header);
}

function writeSet(dir, change = () => {}) {
  for (const [app, names] of Object.entries(targets.screens)) {
    for (const locale of targets.locales) {
      for (const device of targets.devices) {
        const folder = path.join(dir, app, locale, device.id);
        fs.mkdirSync(folder, { recursive: true });
        for (const name of names) writeHeader(path.join(folder, `${name}.png`), device);
      }
      const banner = path.join(dir, app, locale, targets.featureGraphic.file);
      writeHeader(banner, targets.featureGraphic);
    }
  }
  change(dir);
}

function inTempDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-shots-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('a complete set passes', () => {
  inTempDir((dir) => {
    writeSet(dir);
    assert.deepEqual(checkPictures(dir), []);
  });
});

test('a missing, extra, wrong-sized, see-through or heavy picture is reported', () => {
  inTempDir((dir) => {
    writeSet(dir, () => {
      const folder = path.join(dir, 'user', 'fr', 'android-phone');
      fs.rmSync(path.join(folder, '01-pickup.png'));
      fs.writeFileSync(path.join(folder, 'extra.png'), 'x');
      const size = fs.readFileSync(path.join(folder, '02-fare.png'));
      size.writeUInt32BE(100, 16);
      fs.writeFileSync(path.join(folder, '02-fare.png'), size);
      const alpha = fs.readFileSync(path.join(folder, '03-offers.png'));
      alpha[25] = 6;
      fs.writeFileSync(path.join(folder, '03-offers.png'), alpha);
      fs.appendFileSync(path.join(folder, '04-tracking.png'), Buffer.alloc(targets.maxBytes));
    });
    const problems = checkPictures(dir).join('\n');
    assert.match(problems, /01-pickup.png is missing/);
    assert.match(problems, /extra.png is not expected/);
    assert.match(problems, /02-fare.png is 100x2208/);
    assert.match(problems, /03-offers.png .*alpha/);
    assert.match(problems, /04-tracking.png .*bytes/);
  });
});

test('a feature graphic of the wrong size or missing is reported', () => {
  inTempDir((dir) => {
    writeSet(dir, () => {
      const { file } = targets.featureGraphic;
      writeHeader(path.join(dir, 'user', 'fr', file), { width: 1024, height: 512 });
      fs.rmSync(path.join(dir, 'driver', 'ar', file));
    });
    const problems = checkPictures(dir).join('\n');
    assert.match(problems, /user\/fr\/feature-graphic-DRAFT.png is 1024x512/);
    assert.match(problems, /driver\/ar\/feature-graphic-DRAFT.png is missing/);
    assert.equal(checkPictures(dir, { banners: false }).length, 0);
  });
});
