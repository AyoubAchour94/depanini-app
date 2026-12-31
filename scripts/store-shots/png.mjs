// The little of PNG that the store pictures need, with node's zlib: 8-bit RGB or
// RGBA, not interlaced (what Chromium writes). `optimisePng` is lossless: it drops
// the alpha channel (the App Store refuses it) and compresses harder.
import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Width, height, bit depth and colour type from the header. */
export function pngHeader(buffer) {
  if (buffer.length < 26 || !buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('not a PNG file');
  }
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    depth: buffer[24],
    colorType: buffer[25],
    interlace: buffer[28],
  };
}

function chunks(buffer) {
  const found = [];
  for (let at = 8; at < buffer.length;) {
    const length = buffer.readUInt32BE(at);
    found.push({
      type: buffer.toString('latin1', at + 4, at + 8),
      data: buffer.subarray(at + 8, at + 8 + length),
    });
    at += length + 12;
  }
  return found;
}

/** The "predictor" of filter types 0 to 4 for the byte with these neighbours. */
function predict(filter, left, up, upLeft) {
  if (filter === 0) return 0;
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  const p = left + up - upLeft;
  const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
  return a <= b && a <= c ? left : b <= c ? up : upLeft;
}

export function decodePng(buffer) {
  const { width, height, depth, colorType, interlace } = pngHeader(buffer);
  if (depth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
    throw new Error('only 8-bit RGB or RGBA, not interlaced');
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(
    Buffer.concat(
      chunks(buffer)
        .filter((c) => c.type === 'IDAT')
        .map((c) => c.data),
    ),
  );
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x;
      const left = x >= channels ? pixels[at - channels] : 0;
      const up = y > 0 ? pixels[at - stride] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[at - stride - channels] : 0;
      pixels[at] = (raw[y * (stride + 1) + 1 + x] + predict(filter, left, up, upLeft)) & 255;
    }
  }
  return { width, height, channels, pixels };
}

/** Filters each row with the type that leaves the smallest values, or all rows with `only`. */
function filterRows({ width, height, channels, pixels }, only) {
  const stride = width * channels;
  const out = Buffer.alloc((stride + 1) * height);
  const row = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    let best = Infinity;
    for (const filter of only === undefined ? [0, 1, 2, 3, 4] : [only]) {
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const at = y * stride + x;
        const left = x >= channels ? pixels[at - channels] : 0;
        const up = y > 0 ? pixels[at - stride] : 0;
        const upLeft = y > 0 && x >= channels ? pixels[at - stride - channels] : 0;
        row[x] = (pixels[at] - predict(filter, left, up, upLeft)) & 255;
        sum += row[x] < 128 ? row[x] : 256 - row[x];
      }
      if (sum >= best) continue;
      best = sum;
      out[y * (stride + 1)] = filter;
      row.copy(out, y * (stride + 1) + 1);
    }
  }
  return out;
}

function chunk(type, data) {
  const out = Buffer.alloc(data.length + 12);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(zlib.crc32(out.subarray(4, data.length + 8)), data.length + 8);
  return out;
}

export function encodePng(image) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header.set([8, image.channels === 4 ? 6 : 2, 0, 0, 0], 8);
  // Screens of flat colour compress best unfiltered, maps with per-row filters: keep the smaller.
  const [data] = [undefined, 0, 2]
    .map((only) => zlib.deflateSync(filterRows(image, only), { level: 9, memLevel: 9 }))
    .sort((a, b) => a.length - b.length);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', data),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function optimisePng(buffer) {
  const image = decodePng(buffer);
  if (image.channels === 3) {
    const smaller = encodePng(image);
    return smaller.length < buffer.length ? smaller : buffer;
  }
  const count = image.width * image.height;
  const rgb = Buffer.alloc(count * 3);
  for (let i = 0; i < count; i++) {
    if (image.pixels[i * 4 + 3] !== 255) throw new Error('the picture has transparent pixels');
    image.pixels.copy(rgb, i * 3, i * 4, i * 4 + 3);
  }
  return encodePng({ ...image, channels: 3, pixels: rgb });
}
