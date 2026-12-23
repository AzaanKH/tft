/** An 8-bit grayscale image. */
export interface Gray {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Glyphs are compared at a fixed height, keeping their aspect ratio, centred in a fixed-width cell. */
export const CELL_W = 20;
export const CELL_H = 20;

/** Text and plate must differ by this much. HUD text dimmed by an open menu still clears it; an empty plate does not. */
const MIN_CONTRAST = 22;

/** Otsu's threshold: the gray level that best splits a region into dark and light, and how far apart the two are. */
export function threshold(image: Gray, box: Box): { level: number; contrast: number } {
  const histogram = new Uint32Array(256);
  for (let y = box.y; y < box.y + box.h; y += 1) {
    for (let x = box.x; x < box.x + box.w; x += 1) histogram[image.data[y * image.width + x]] += 1;
  }
  const total = box.w * box.h;
  let sum = 0;
  for (let v = 0; v < 256; v += 1) sum += v * histogram[v];
  let best = { level: 255, contrast: 0, score: 0 };
  let below = 0;
  let belowSum = 0;
  for (let v = 0; v < 255; v += 1) {
    below += histogram[v];
    belowSum += v * histogram[v];
    if (!below || below === total) continue;
    const contrast = (sum - belowSum) / (total - below) - belowSum / below;
    const score = below * (total - below) * contrast * contrast;
    if (score > best.score) best = { level: v, contrast, score };
  }
  return { level: best.level, contrast: best.contrast };
}

/**
 * Connected light shapes inside a region, left to right. Empty when the region
 * has no clear light-on-dark content. `brightest` keeps only pixels at least
 * that share of the lightest one, for text over something half as bright.
 */
export function segment(image: Gray, region: Box, brightest = 0): Box[] {
  const split = threshold(image, region);
  if (split.contrast < MIN_CONTRAST) return [];
  const { w, h } = region;
  let level = split.level;
  if (brightest) {
    let max = 0;
    for (let y = region.y; y < region.y + h; y += 1) {
      for (let x = region.x; x < region.x + w; x += 1) max = Math.max(max, image.data[y * image.width + x]);
    }
    level = Math.max(level, max * brightest);
  }
  const seen = new Uint8Array(w * h);
  const lit = (i: number) => image.data[(region.y + Math.floor(i / w)) * image.width + region.x + (i % w)] > level;
  const boxes: Box[] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start += 1) {
    if (seen[start] || !lit(start)) continue;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(h - 1, y + 1); ny += 1) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(w - 1, x + 1); nx += 1) {
          const n = ny * w + nx;
          if (!seen[n] && lit(n)) { seen[n] = 1; stack.push(n); }
        }
      }
    }
    boxes.push({ x: region.x + x0, y: region.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return boxes.sort((a, b) => a.x - b.x);
}

/** A glyph scaled to the comparison cell, with its own darkest and lightest pixels stretched to 0–255. */
export function normalize(image: Gray, box: Box): Uint8Array {
  const scale = box.h / CELL_H;
  const left = box.x + box.w / 2 - (CELL_W * scale) / 2;
  const cell = new Float32Array(CELL_W * CELL_H);
  let min = 255;
  let max = 0;
  const at = (x: number, y: number) => {
    // Outside the glyph's own box counts as plate, so neighbouring digits do not leak in.
    if (x < box.x - 1 || x > box.x + box.w || y < box.y || y >= box.y + box.h) return -1;
    return image.data[y * image.width + Math.min(image.width - 1, Math.max(0, x))];
  };
  for (let cy = 0; cy < CELL_H; cy += 1) {
    for (let cx = 0; cx < CELL_W; cx += 1) {
      const sx = left + (cx + 0.5) * scale - 0.5;
      const sy = Math.min(box.y + box.h - 1, Math.max(box.y, box.y + (cy + 0.5) * scale - 0.5));
      const x = Math.floor(sx);
      const y = Math.floor(sy);
      const [fx, fy] = [sx - x, sy - y];
      const y2 = Math.min(y + 1, box.y + box.h - 1);
      const corners = [at(x, y), at(x + 1, y), at(x, y2), at(x + 1, y2)];
      const v = corners.some((c) => c < 0) ? -1
        : (corners[0] * (1 - fx) + corners[1] * fx) * (1 - fy) + (corners[2] * (1 - fx) + corners[3] * fx) * fy;
      cell[cy * CELL_W + cx] = v;
      if (v >= 0) { min = Math.min(min, v); max = Math.max(max, v); }
    }
  }
  const range = Math.max(1, max - min);
  return Uint8Array.from(cell, (v) => (v < 0 ? 0 : Math.round(((v - min) / range) * 255)));
}

/** Root-mean-square difference between two cells: 0 is identical, 255 is opposite. */
export function distance(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum / a.length);
}
