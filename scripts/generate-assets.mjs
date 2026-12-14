#!/usr/bin/env node
/**
 * Generates WorkoutMaxxing's launcher icon, adaptive-icon layers, splash mark,
 * notification icon and favicon.
 *
 * The assets are *generated* rather than committed as binaries so that the
 * brand is defined in one place (the chevron geometry and the palette below)
 * and so the repository ships no artwork it does not own. Re-run after
 * changing the palette:
 *
 *     npm run assets:generate
 *
 * No image library is used: PNGs are encoded directly (zlib is in Node) and
 * shapes are rasterised by 4x4 supersampled signed-distance evaluation, which
 * is enough for a geometric mark and keeps the dependency list honest.
 */

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outDir = resolve(root, 'assets/images');

/* ------------------------------------------------------------------ */
/* Palette — mirrors src/constants/theme.ts                            */
/* ------------------------------------------------------------------ */

const BASE = [6, 9, 12];           // palette.base          #06090C
const SURFACE = [32, 39, 48];      // palette.surfaceRaised #202730
const ACCENT = [79, 216, 245];     // palette.accent        #4FD8F5
const ACCENT_DEEP = [47, 184, 214]; // palette.accentPressed #2FB8D6
const WHITE = [255, 255, 255];

/* ------------------------------------------------------------------ */
/* PNG encoding                                                        */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

/** Encode an RGBA byte array (width*height*4) as a PNG buffer. */
function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: truecolour with alpha
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // adaptive filtering
  ihdr[12] = 0; // no interlace

  // One filter byte (0 = none) per scanline.
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, y * stride + stride);
  }

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

/**
 * The WorkoutMaxxing mark: a single bold "W" chevron, drawn as four capsules
 * so the joins are naturally round. Coordinates are in a unit square with y
 * running downward.
 */
const W_POINTS = [
  [0.085, 0.2],
  [0.325, 0.82],
  [0.5, 0.455],
  [0.675, 0.82],
  [0.915, 0.2],
];
const W_HALF_WIDTH = 0.073;

/** Shortest distance from a point to a line segment. */
function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  let t = lengthSquared === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** Signed distance to the W stroke: negative inside. */
function wDistance(x, y) {
  let best = Infinity;
  for (let i = 0; i < W_POINTS.length - 1; i += 1) {
    const [ax, ay] = W_POINTS[i];
    const [bx, by] = W_POINTS[i + 1];
    best = Math.min(best, distanceToSegment(x, y, ax, ay, bx, by));
  }
  return best - W_HALF_WIDTH;
}

const SAMPLES = 4;
const SAMPLE_WEIGHT = 1 / (SAMPLES * SAMPLES);

/**
 * Coverage of the mark at a pixel, 0..1, by 4x4 supersampling.
 * `scale` shrinks the mark within the canvas; `offsetY` nudges it optically.
 */
function markCoverage(px, py, size, scale, offsetY = 0) {
  let covered = 0;
  for (let sy = 0; sy < SAMPLES; sy += 1) {
    for (let sx = 0; sx < SAMPLES; sx += 1) {
      const fx = (px + (sx + 0.5) / SAMPLES) / size;
      const fy = (py + (sy + 0.5) / SAMPLES) / size;
      // Map canvas space into the mark's unit square.
      const ux = (fx - 0.5) / scale + 0.5;
      const uy = (fy - 0.5 - offsetY) / scale + 0.5;
      if (wDistance(ux, uy) <= 0) covered += SAMPLE_WEIGHT;
    }
  }
  return covered;
}

const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];

const clamp01 = (value) => Math.max(0, Math.min(1, value));

/* ------------------------------------------------------------------ */
/* Renderers                                                           */
/* ------------------------------------------------------------------ */

/**
 * Full launcher icon: graphite field, a soft lime bloom in the upper right,
 * and the mark in a lime vertical gradient.
 */
function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const fx = x / size;
      const fy = y / size;

      // Background: subtle diagonal lift from near-black to charcoal.
      const diagonal = clamp01((fx * 0.55 + (1 - fy) * 0.65) / 1.2);
      let colour = mix(BASE, SURFACE, diagonal * 0.85);

      // Lime bloom, centred above the top-right corner.
      const bloom = Math.hypot(fx - 0.82, fy + 0.08);
      const bloomStrength = clamp01(1 - bloom / 0.72) ** 2.2;
      colour = mix(colour, ACCENT, bloomStrength * 0.17);

      // The mark itself, with a top-to-bottom lime gradient.
      const coverage = markCoverage(x, y, size, 0.66, -0.01);
      if (coverage > 0) {
        const markColour = mix(ACCENT, ACCENT_DEEP, clamp01(fy * 1.1));
        colour = mix(colour, markColour, coverage);
      }

      const offset = (y * size + x) * 4;
      rgba[offset] = colour[0];
      rgba[offset + 1] = colour[1];
      rgba[offset + 2] = colour[2];
      rgba[offset + 3] = 255;
    }
  }

  return encodePng(size, size, rgba);
}

/**
 * Transparent mark on its own. Used for the adaptive-icon foreground, the
 * splash and the favicon.
 *
 * `scale` is deliberately conservative for the adaptive foreground: Android
 * masks adaptive icons aggressively, and only the central ~66% of the layer is
 * guaranteed visible.
 */
function renderMark(size, { scale = 0.6, colour = ACCENT, gradient = true } = {}) {
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const coverage = markCoverage(x, y, size, scale);
      const offset = (y * size + x) * 4;
      if (coverage <= 0) continue;

      const shade = gradient ? mix(colour, ACCENT_DEEP, clamp01((y / size) * 1.1)) : colour;
      rgba[offset] = shade[0];
      rgba[offset + 1] = shade[1];
      rgba[offset + 2] = shade[2];
      rgba[offset + 3] = Math.round(coverage * 255);
    }
  }

  return encodePng(size, size, rgba);
}

/** Flat colour field, for the adaptive-icon background layer. */
function renderBackground(size) {
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const fx = x / size;
      const fy = y / size;
      const diagonal = clamp01((fx * 0.5 + (1 - fy) * 0.7) / 1.2);
      let colour = mix(BASE, SURFACE, diagonal * 0.9);

      const bloom = Math.hypot(fx - 0.8, fy + 0.05);
      colour = mix(colour, ACCENT, clamp01(1 - bloom / 0.75) ** 2.4 * 0.12);

      const offset = (y * size + x) * 4;
      rgba[offset] = colour[0];
      rgba[offset + 1] = colour[1];
      rgba[offset + 2] = colour[2];
      rgba[offset + 3] = 255;
    }
  }

  return encodePng(size, size, rgba);
}

/* ------------------------------------------------------------------ */
/* Output                                                              */
/* ------------------------------------------------------------------ */

mkdirSync(outDir, { recursive: true });

const files = [
  // Launcher icon (also used as the generic `icon`).
  ['icon.png', renderIcon(1024)],
  // Adaptive icon layers. Foreground is padded for Android's mask.
  ['android-icon-foreground.png', renderMark(1024, { scale: 0.5 })],
  ['android-icon-background.png', renderBackground(1024)],
  // Themed-icon layer: Android tints it, so it must be a white silhouette.
  ['android-icon-monochrome.png', renderMark(1024, { scale: 0.5, colour: WHITE, gradient: false })],
  // Splash mark, drawn on the splash background colour from app.json.
  ['splash-icon.png', renderMark(512, { scale: 0.74 })],
  // Android notification icons are masked to a white silhouette.
  ['notification-icon.png', renderMark(96, { scale: 0.68, colour: WHITE, gradient: false })],
  ['favicon.png', renderIcon(64)],
];

for (const [name, buffer] of files) {
  const target = resolve(outDir, name);
  writeFileSync(target, buffer);
  console.log(`${name.padEnd(32)} ${(buffer.length / 1024).toFixed(1)} KB`);
}

console.log(`\nWrote ${files.length} assets to ./assets/images`);
