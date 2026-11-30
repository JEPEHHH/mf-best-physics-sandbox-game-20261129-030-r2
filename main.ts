// Physics Sandbox entry point for the make.fun "best physics sandbox game" bounty.
// Node 22, standard library only, nothing installed, no network, no key.
// Hands the game in: copies game/ and screenshots/ into the output directory, centres
// every screenshot on the cover band anyway, and writes the entry's dossier with the
// vendored make.fun library. MAKEFUN_OUTPUT_DIR stands in for the grader's /output.
// Both runs write the same bytes: the cropping and the PNG encoder are deterministic.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const bandWidth = 1280;
const bandHeight = 480;

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

/** Copy the shots by hand so each one is centred on the cover band first. */
function handInScreenshots() {
  const source = join(here, 'screenshots');
  if (!existsSync(source)) return;
  for (const name of readdirSync(source).sort()) {
    const bytes = readFileSync(join(source, name));
    writeFileSync(join(out, 'screenshots', name), band(bytes, bandWidth, bandHeight) ?? bytes);
  }
}

/** A PNG already the band's shape is kept untouched; another shape is banded. */
function band(bytes, width, height) {
  const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (!png) return null;
  const imageWidth = bytes.readUInt32BE(16);
  const imageHeight = bytes.readUInt32BE(20);
  if (imageWidth === width && imageHeight === height) return null;
  const rows = decodeRgb(bytes, imageWidth, imageHeight);
  if (!rows) return null;
  const top = Math.max(0, Math.floor((imageHeight - height) / 2));
  const lines = Math.min(height, imageHeight);
  const columns = new Uint32Array(width);
  for (let x = 0; x < width; x += 1) columns[x] = Math.min(imageWidth - 1, Math.floor((x * imageWidth) / width));
  const pixels = Buffer.alloc(width * lines * 3);
  for (let y = 0; y < lines; y += 1) {
    const source = (top + Math.min(lines - 1, Math.floor((y * lines) / height))) * imageWidth * 3;
    const target = y * width * 3;
    for (let x = 0; x < width; x += 1) {
      const from = source + columns[x] * 3;
      pixels[target + x * 3] = rows[from];
      pixels[target + x * 3 + 1] = rows[from + 1];
      pixels[target + x * 3 + 2] = rows[from + 2];
    }
  }
  return encodePng(pixels, width, lines);
}

/** Decode an 8-bit PNG to RGB rows; returns null for a shape this reader skips. */
function decodeRgb(bytes, width, height) {
  let offset = 8;
  let channels = 0;
  const data = [];
  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const kind = bytes.toString('ascii', offset + 4, offset + 8);
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    offset += length + 12;
    if (kind === 'IHDR') {
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6)) return null;
      channels = body[9] === 6 ? 4 : 3;
    } else if (kind === 'IDAT') {
      data.push(Buffer.from(body));
    } else if (kind === 'IEND') {
      break;
    }
  }
  if (!channels) return null;
  const stride = width * channels;
  const packed = Buffer.concat(data);
  const rows = Buffer.alloc(height * width * (channels === 4 ? 3 : 1) * (channels === 4 ? 1 : 3));
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const filter = packed[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? rows[y * stride + x - channels] : 0;
      const up = y > 0 ? rows[(y - 1) * stride + x] : 0;
      const corner = x >= channels && y > 0 ? rows[(y - 1) * stride + x - channels] : 0;
      const value = packed[y * (stride + 1) + 1 + x];
      if (filter === 1) rows[y * stride + x] = (value + left) & 0xff;
      else if (filter === 2) rows[y * stride + x] = (value + up) & 0xff;
      else if (filter === 3) rows[y * stride + x] = (value + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) rows[y * stride + x] = (value + paeth(left, up, corner)) & 0xff;
      else rows[y * stride + x] = value;
    }
    for (let x = 0; x < width; x += 1) {
      const from = y * stride + x * channels;
      const to = (y * width + x) * 3;
      rgb[to] = rows[from];
      rgb[to + 1] = rows[from + 1];
      rgb[to + 2] = rows[from + 2];
    }
  }
  return rgb;
}

function paeth(a, b, c) {
  const guess = a + b - c;
  const pa = Math.abs(guess - a);
  const pb = Math.abs(guess - b);
  const pc = Math.abs(guess - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** PNG writer whose deflate stream is stored blocks only, so output never varies. */
function encodePng(pixels, width, height) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', storedDeflate(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function chunk(kind, body) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length, 0);
  const typed = Buffer.concat([Buffer.from(kind, 'ascii'), body]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(typed), 0);
  return Buffer.concat([head, typed, tail]);
}

const crcLookup = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) value = crcLookup[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function storedDeflate(data) {
  const parts = [Buffer.from([0x78, 0x01])];
  for (let start = 0; start < data.length; start += 65535) {
    const block = data.subarray(start, start + 65535);
    const head = Buffer.alloc(5);
    head[0] = start + 65535 >= data.length ? 1 : 0;
    head.writeUInt16LE(block.length, 1);
    head.writeUInt16LE(~block.length & 0xffff, 3);
    parts.push(head, block);
  }
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(adler32(data), 0);
  parts.push(tail);
  return Buffer.concat(parts);
}

function adler32(data) {
  let low = 1;
  let high = 0;
  for (const byte of data) {
    low = (low + byte) % 65521;
    high = (high + low) % 65521;
  }
  return ((high << 16) | low) >>> 0;
}

handInScreenshots();

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: buildDossier refused this entry: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

const entryRecord = 'best-physics-sandbox-game-20261129-0300\nphysics-sandbox\n';
writeFileSync(join(out, 'entry.txt'), entryRecord);
