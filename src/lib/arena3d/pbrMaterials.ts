/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Shared procedural PBR texture suite, outdoor coliseum PMREM environment generator,
 * soft volumetric smoke/dust/spark sprites, and non-destructive character PBR enhancer.
 *
 * Guarantees:
 * - Zero external asset / 404 dependencies.
 * - Headless Node safe (`DataTexture` fallbacks when `document` is unavailable).
 * - Proper color space (`SRGBColorSpace` for albedo/emissive, linear `NoColorSpace` for normal/roughness/AO).
 * - Safe reuse with capped mobile resolutions (<= 512px low-mem / <= 1024px desktop).
 */

export type CharacterMaterialClass = 'skin' | 'fabric' | 'leather' | 'metal' | 'gold' | 'wood' | 'hair';

export interface ArenaPbrMapSet {
  floorAlbedo: THREE.Texture;
  floorNormal: THREE.Texture;
  floorRoughness: THREE.Texture;
  wallAlbedo: THREE.Texture;
  wallNormal: THREE.Texture;
  wallRoughness: THREE.Texture;
  stoneDetailNormal: THREE.Texture;
  stoneDetailRoughness: THREE.Texture;
  woodAlbedo: THREE.Texture;
  woodNormal: THREE.Texture;
  smokePuffSprite: THREE.Texture;
  sparkSprite: THREE.Texture;
  sunSkyTexture: THREE.Texture;
  dispose: () => void;
}

export interface CharacterDetailMapSet {
  skinNormal: THREE.Texture;
  fabricNormal: THREE.Texture;
  fabricRoughness: THREE.Texture;
  leatherNormal: THREE.Texture;
  leatherRoughness: THREE.Texture;
  metalNormal: THREE.Texture;
  metalRoughness: THREE.Texture;
  hairNormal: THREE.Texture;
  glbMicroNormal: THREE.Texture;
}

function makeFallbackDataTexture(
  r: number,
  g: number,
  b: number,
  a: number,
  isColor: boolean,
): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash2D(x: number, y: number, seed = 17): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2D(x: number, y: number, period: number, seed = 17): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * valueNoise2D(u * freq, v * freq, freq, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Generates a tileable tangent-space normal map from a heightfield Float32Array (0..1).
 */
function buildNormalTextureFromHeight(
  heights: Float32Array,
  size: number,
  strength: number,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
): THREE.Texture {
  if (typeof document === 'undefined') {
    return makeFallbackDataTexture(128, 128, 255, 255, false);
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y + 1);
      const hU = sample(x, y - 1);
      let dx = (hL - hR) * strength;
      let dy = (hU - hD) * strength;
      let dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      dx *= invLen;
      dy *= invLen;
      dz *= invLen;
      const i = (y * size + x) * 4;
      data[i] = Math.round((dx * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((dy * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((dz * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildGrayTextureFromField(
  field: Float32Array,
  size: number,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 4,
): THREE.Texture {
  if (typeof document === 'undefined') {
    return makeFallbackDataTexture(180, 180, 180, 255, false);
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let i = 0; i < size * size; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    const p = i * 4;
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates weathered sandstone floor PBR triplet (albedo + normal + roughness)
 * preserving the iconic Bot_ brain coliseum concentric golden rings, ashlar stone seams,
 * rune ticks, and central winged crest emblem—now with erosion cracks, chipped edges, and dust grit.
 */
function buildSandstoneFloorPbr(
  size: number,
  anisotropy: number,
): {albedo: THREE.Texture; normal: THREE.Texture; roughness: THREE.Texture} {
  if (typeof document === 'undefined') {
    return {
      albedo: makeFallbackDataTexture(205, 162, 102, 255, true),
      normal: makeFallbackDataTexture(128, 128, 255, 255, false),
      roughness: makeFallbackDataTexture(200, 200, 200, 255, false),
    };
  }

  const s = size;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;

  const cx = s / 2;
  const cy = s / 2;
  const k = s / 512;

  // Base warm sun-baked sandstone radial gradient
  const grad = ctx.createRadialGradient(cx, cy, 14 * k, cx, cy, s * 0.52);
  grad.addColorStop(0, '#E8C284');
  grad.addColorStop(0.5, '#D3A666');
  grad.addColorStop(0.82, '#B98A4E');
  grad.addColorStop(1, '#8A5E31');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Subtle carved ashlar stone rings + tonal block variation
  const blocks = 16;
  const ringRadii = [0.145, 0.23, 0.34, 0.42, 0.47];
  for (let rIdx = 0; rIdx < ringRadii.length - 1; rIdx += 1) {
    const rIn = ringRadii[rIdx] * s;
    const rOut = ringRadii[rIdx + 1] * s;
    for (let b = 0; b < blocks; b += 1) {
      const a0 = (b / blocks) * Math.PI * 2 + (rIdx % 2) * (Math.PI / blocks);
      const a1 = a0 + (Math.PI * 2) / blocks;
      const shade = (hash2D(b, rIdx, 91) - 0.5) * 26;
      ctx.beginPath();
      ctx.arc(cx, cy, rOut, a0, a1);
      ctx.arc(cx, cy, rIn, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle =
        shade >= 0
          ? `rgba(255, 232, 184, ${(shade / 255) * 0.65})`
          : `rgba(82, 46, 18, ${(-shade / 255) * 0.65})`;
      ctx.fill();
    }
  }

  // Height & roughness canvas buffers seeded with sandstone grain + dust accumulation toward outer rim
  const pixelCanvas = ctx.getImageData(0, 0, s, s);
  const px = pixelCanvas.data;
  const hMap = new Float32Array(s * s);
  const rMap = new Float32Array(s * s);

  for (let y = 0; y < s; y += 1) {
    const v = y / s;
    const dy = (y - cy) / (s * 0.5);
    for (let x = 0; x < s; x += 1) {
      const u = x / s;
      const dx = (x - cx) / (s * 0.5);
      const dist = Math.hypot(dx, dy);
      const coarse = fbmTileable(u, v, 8, 3, 21);
      const fine = fbmTileable(u, v, 32, 2, 73);
      const dustEdge = Math.max(0, Math.min(1, (dist - 0.58) / 0.36));
      const idx = y * s + x;
      const p = idx * 4;

      const grainShift = (coarse - 0.5) * 32 + (fine - 0.5) * 18;
      // Dust lightens slightly & softens warm sandstone around perimeter
      px[p] = Math.max(0, Math.min(255, px[p] + grainShift + dustEdge * 10));
      px[p + 1] = Math.max(0, Math.min(255, px[p + 1] + grainShift * 0.85 + dustEdge * 8));
      px[p + 2] = Math.max(0, Math.min(255, px[p + 2] + grainShift * 0.68 + dustEdge * 4));

      hMap[idx] = 0.52 + (coarse - 0.5) * 0.28 + (fine - 0.5) * 0.14;
      rMap[idx] = 0.72 + (coarse - 0.5) * 0.18 + dustEdge * 0.16;
    }
  }
  ctx.putImageData(pixelCanvas, 0, 0);

  // Subtle carved concentric rings & mortar recesses (also stamped into height & roughness)
  const rings = [
    {r: s * 0.47, color: 'rgba(88, 52, 20, 0.84)', w: 7 * k, isGold: false},
    {r: s * 0.42, color: '#E2AC44', w: 5.5 * k, isGold: true},
    {r: s * 0.34, color: 'rgba(94, 56, 22, 0.68)', w: 3.5 * k, isGold: false},
    {r: s * 0.23, color: '#E6B248', w: 5 * k, isGold: true},
    {r: s * 0.145, color: 'rgba(94, 56, 22, 0.72)', w: 4 * k, isGold: false},
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.w;
    ctx.stroke();
  }

  // Radial ancient block seams
  ctx.strokeStyle = 'rgba(78, 46, 18, 0.54)';
  ctx.lineWidth = 2.4 * k;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (s * 0.145), cy + Math.sin(a) * (s * 0.145));
    ctx.lineTo(cx + Math.cos(a) * (s * 0.47), cy + Math.sin(a) * (s * 0.47));
    ctx.stroke();
  }

  // Subtle weathered stone cracks scattered organically
  ctx.strokeStyle = 'rgba(72, 42, 16, 0.46)';
  ctx.lineWidth = 1.5 * k;
  for (let c = 0; c < 18; c += 1) {
    const a = hash2D(c, 3, 211) * Math.PI * 2;
    let rx = cx + Math.cos(a) * (s * (0.17 + hash2D(c, 7, 211) * 0.28));
    let ry = cy + Math.sin(a) * (s * (0.17 + hash2D(c, 11, 211) * 0.28));
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    let dir = a + (hash2D(c, 13, 211) - 0.5) * 2.2;
    for (let seg = 0; seg < 4; seg += 1) {
      dir += (hash2D(c, seg + 20, 211) - 0.5) * 1.1;
      const step = (7 + hash2D(c, seg + 40, 211) * 12) * k;
      rx += Math.cos(dir) * step;
      ry += Math.sin(dir) * step;
      ctx.lineTo(rx, ry);
    }
    ctx.stroke();
  }

  // Decorative bronze rune ticks between outer rings
  ctx.fillStyle = '#D99E32';
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * (s * 0.38), cy + Math.sin(a) * (s * 0.38));
    ctx.rotate(a + Math.PI / 2);
    ctx.fillRect(-6 * k, -3.5 * k, 12 * k, 7 * k);
    ctx.restore();
  }

  // Central winged crest emblem (polished gold inlay)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#CE9228';
  ctx.strokeStyle = 'rgba(84, 48, 16, 0.88)';
  ctx.lineWidth = 3 * k;
  ctx.beginPath();
  ctx.moveTo(0, 46 * k);
  ctx.lineTo(-27 * k, -8 * k);
  ctx.lineTo(-50 * k, -22 * k);
  ctx.lineTo(-21 * k, -25 * k);
  ctx.lineTo(0, -50 * k);
  ctx.lineTo(21 * k, -25 * k);
  ctx.lineTo(50 * k, -22 * k);
  ctx.lineTo(27 * k, -8 * k);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FCD34D';
  ctx.beginPath();
  ctx.moveTo(0, 22 * k);
  ctx.lineTo(-12 * k, -8 * k);
  ctx.lineTo(0, -28 * k);
  ctx.lineTo(12 * k, -8 * k);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Stamp ring grooves, gold highlights, and seams into normal/roughness maps
  const finalPx = ctx.getImageData(0, 0, s, s).data;
  for (let y = 0; y < s; y += 1) {
    const dy = (y - cy) / (s * 0.5);
    for (let x = 0; x < s; x += 1) {
      const dx = (x - cx) / (s * 0.5);
      const dist = Math.hypot(dx, dy);
      const idx = y * s + x;
      const p = idx * 4;
      const lum = (finalPx[p] * 0.299 + finalPx[p + 1] * 0.587 + finalPx[p + 2] * 0.114) / 255;
      // Dark seams/cracks carve downward; bright gold inlays raise slightly & look glossier
      if (lum < 0.42) {
        hMap[idx] -= (0.42 - lum) * 0.95;
        rMap[idx] = Math.min(0.98, rMap[idx] + 0.14);
      } else if (finalPx[p] > 210 && finalPx[p + 1] > 160 && finalPx[p + 2] < 105 && dist < 0.44) {
        hMap[idx] += 0.16;
        rMap[idx] = 0.28; // Polished gold inlay
      }
    }
  }

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = anisotropy;
  albedo.needsUpdate = true;

  const normal = buildNormalTextureFromHeight(hMap, s, 4.2, 1, 1, anisotropy);
  const roughness = buildGrayTextureFromField(rMap, s, 1, 1, anisotropy);
  return {albedo, normal, roughness};
}

/**
 * Weathered ashlar sandstone wall PBR triplet with chipped stone edges, mortar recesses,
 * vertical rain/wind weathering streaks, and subtle dust pooling along bottom courses.
 */
function buildSandstoneWallPbr(
  size: number,
  anisotropy: number,
): {albedo: THREE.Texture; normal: THREE.Texture; roughness: THREE.Texture} {
  if (typeof document === 'undefined') {
    return {
      albedo: makeFallbackDataTexture(196, 152, 95, 255, true),
      normal: makeFallbackDataTexture(128, 128, 255, 255, false),
      roughness: makeFallbackDataTexture(215, 215, 215, 255, false),
    };
  }

  const s = Math.min(size, 512);
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const hMap = new Float32Array(s * s);
  const rMap = new Float32Array(s * s);

  const rows = 8;
  const cols = 4;
  const rowH = s / rows;
  const colW = s / cols;

  // Base recessed mortar
  ctx.fillStyle = '#6E4822';
  ctx.fillRect(0, 0, s, s);

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const seed = (r * 17 + (c + 2) * 31) & 1023;
      const tone = (hash2D(c + 2, r, 41) - 0.5) * 34;
      const warm = (hash2D(c + 2, r, 67) - 0.5) * 14;
      const bx = c * colW + offset + 3;
      const by = r * rowH + 3;
      const bw = colW - 6;
      const bh = rowH - 6;

      ctx.fillStyle = `rgb(${Math.round(202 + tone + warm)}, ${Math.round(158 + tone * 0.86)}, ${Math.round(98 + tone * 0.65)})`;
      ctx.fillRect(bx, by, bw, bh);

      // Subtle bevel highlight top-left & erosion shadow bottom-right
      ctx.fillStyle = 'rgba(255, 232, 188, 0.2)';
      ctx.fillRect(bx, by, bw, 3);
      ctx.fillStyle = 'rgba(72, 42, 16, 0.24)';
      ctx.fillRect(bx, by + bh - 4, bw, 4);

      // Chipped micro-fracture line across occasional blocks
      if (hash2D(seed, 5, 11) > 0.62) {
        ctx.strokeStyle = 'rgba(78, 46, 18, 0.4)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const sx = bx + hash2D(seed, 9, 13) * bw * 0.7;
        const sy = by + hash2D(seed, 12, 13) * bh * 0.5;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (hash2D(seed, 15, 13) - 0.3) * 18, sy + bh * 0.35);
        ctx.stroke();
      }
    }
  }

  const img = ctx.getImageData(0, 0, s, s);
  const px = img.data;
  for (let y = 0; y < s; y += 1) {
    const v = y / s;
    const dustBottom = Math.max(0, (v - 0.72) / 0.28) * 14;
    const rowIdx = Math.floor(y / rowH);
    const offset = (rowIdx % 2) * (colW * 0.5);
    const yInRow = y - rowIdx * rowH;

    for (let x = 0; x < s; x += 1) {
      const u = x / s;
      const noise = fbmTileable(u, v, 10, 3, 19);
      const streak = fbmTileable(u, v * 0.25, 16, 2, 53);
      const idx = y * s + x;
      const p = idx * 4;

      const xShifted = ((x - offset) % colW + colW) % colW;
      const inMortar = yInRow < 3 || yInRow > rowH - 3 || xShifted < 3 || xShifted > colW - 3;

      const delta = (noise - 0.5) * 30 - (streak > 0.62 ? (streak - 0.62) * 42 : 0) + dustBottom;
      px[p] = Math.max(0, Math.min(255, px[p] + delta));
      px[p + 1] = Math.max(0, Math.min(255, px[p + 1] + delta * 0.88));
      px[p + 2] = Math.max(0, Math.min(255, px[p + 2] + delta * 0.68));

      hMap[idx] = (inMortar ? 0.14 : 0.74) + (noise - 0.5) * 0.24;
      rMap[idx] = (inMortar ? 0.96 : 0.82) + (noise - 0.5) * 0.14;
    }
  }
  ctx.putImageData(img, 0, 0);

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(10, 2);
  albedo.anisotropy = anisotropy;
  albedo.needsUpdate = true;

  const normal = buildNormalTextureFromHeight(hMap, s, 5.2, 10, 2, anisotropy);
  const roughness = buildGrayTextureFromField(rMap, s, 10, 2, anisotropy);
  return {albedo, normal, roughness};
}

function buildWoodPbr(
  anisotropy: number,
): {albedo: THREE.Texture; normal: THREE.Texture} {
  if (typeof document === 'undefined') {
    return {
      albedo: makeFallbackDataTexture(92, 58, 33, 255, true),
      normal: makeFallbackDataTexture(128, 128, 255, 255, false),
    };
  }
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  const hMap = new Float32Array(s * s);
  for (let y = 0; y < s; y += 1) {
    const v = y / s;
    for (let x = 0; x < s; x += 1) {
      const u = x / s;
      const wave = Math.sin(u * Math.PI * 16 + fbmTileable(u, v, 6, 2, 11) * 4.5) * 0.5 + 0.5;
      const idx = y * s + x;
      const p = idx * 4;
      img.data[p] = Math.round(78 + wave * 34);
      img.data[p + 1] = Math.round(46 + wave * 22);
      img.data[p + 2] = Math.round(24 + wave * 12);
      img.data[p + 3] = 255;
      hMap[idx] = 0.35 + wave * 0.45;
    }
  }
  ctx.putImageData(img, 0, 0);
  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = anisotropy;
  albedo.needsUpdate = true;
  const normal = buildNormalTextureFromHeight(hMap, s, 3.0, 1, 1, anisotropy);
  return {albedo, normal};
}

/**
 * Multi-lobe soft volumetric smoke/dust cloud sprite (procedural fBM alpha).
 */
function buildSmokePuffSprite(): THREE.Texture {
  if (typeof document === 'undefined') {
    return makeFallbackDataTexture(255, 240, 215, 180, true);
  }
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(s, s);
  const px = img.data;
  for (let y = 0; y < s; y += 1) {
    const ny = (y / (s - 1)) * 2 - 1;
    for (let x = 0; x < s; x += 1) {
      const nx = (x / (s - 1)) * 2 - 1;
      const r = Math.hypot(nx, ny);
      const n = fbmTileable(x / s, y / s, 4, 4, 37);
      const n2 = fbmTileable(x / s, y / s, 8, 2, 83);
      const edgeFade = Math.max(0, 1 - Math.pow(Math.min(1, r / 0.96), 1.65));
      const density = Math.max(0, Math.min(1, edgeFade * (0.55 + n * 0.72 + n2 * 0.25)));
      // Warm rim-lit top hemisphere shading inside puff for volumetric depth
      const topLight = Math.max(0.58, Math.min(1.0, 0.84 - ny * 0.22 + (n - 0.5) * 0.22));
      const p = (y * s + x) * 4;
      px[p] = Math.round(topLight * 255);
      px[p + 1] = Math.round(topLight * 248);
      px[p + 2] = Math.round(topLight * 238);
      px[p + 3] = Math.round(Math.pow(density, 1.35) * 235);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSparkSprite(): THREE.Texture {
  if (typeof document === 'undefined') {
    return makeFallbackDataTexture(255, 240, 180, 255, true);
  }
  const s = 64;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 1, s / 2, s / 2, s / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.24, 'rgba(255,244,214,0.92)');
  g.addColorStop(0.58, 'rgba(255,205,120,0.42)');
  g.addColorStop(1.0, 'rgba(255,160,60,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rich sunlit coliseum equirectangular sky texture with solar corona & soft clouds.
 */
function buildSunlitColiseumSkyTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    return makeFallbackDataTexture(110, 168, 224, 255, true);
  }
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#1D4ED8');
  grad.addColorStop(0.28, '#2F79C7');
  grad.addColorStop(0.46, '#6EB4E8');
  grad.addColorStop(0.53, '#D8EAF6');
  grad.addColorStop(0.59, '#F7DFB3');
  grad.addColorStop(0.75, '#D7A86A');
  grad.addColorStop(1.0, '#7D5428');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Warm sun corona positioned to match directional sun key light direction
  const sunX = w * 0.62;
  const sunY = h * 0.29;
  const corona = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 175);
  corona.addColorStop(0.0, 'rgba(255, 252, 232, 0.96)');
  corona.addColorStop(0.14, 'rgba(255, 232, 168, 0.72)');
  corona.addColorStop(0.42, 'rgba(251, 191, 96, 0.24)');
  corona.addColorStop(1.0, 'rgba(251, 191, 96, 0.0)');
  ctx.fillStyle = corona;
  ctx.fillRect(0, 0, w, h);

  // Layered warm-lit clouds across mid-sky
  for (let i = 0; i < 34; i += 1) {
    const cx = (hash2D(i, 2, 131) * w) | 0;
    const cy = Math.round(h * (0.21 + hash2D(i, 5, 131) * 0.23));
    const rx = 44 + hash2D(i, 9, 131) * 95;
    const ry = 10 + hash2D(i, 13, 131) * 18;
    const cGrad = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
    cGrad.addColorStop(0, 'rgba(255, 248, 234, 0.56)');
    cGrad.addColorStop(1, 'rgba(232, 198, 164, 0.22)');
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an outdoor sunlit coliseum PMREM environment map so gold, bronze,
 * armor, and weapons reflect azure sky overhead, warm golden sun, and sandstone bounce below.
 */
export function buildOutdoorColiseumEnvMap(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(20, 24, 14);
  const skyTex = buildSunlitColiseumSkyTexture();
  const skyMat = new THREE.MeshBasicMaterial({map: skyTex, side: THREE.BackSide});
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  envScene.add(skyMesh);

  // Subtle sun highlight panel for crisp specular glints on gold & steel
  const sunGeo = new THREE.CircleGeometry(3.2, 16);
  const sunMat = new THREE.MeshBasicMaterial({color: new THREE.Color(2.4, 2.05, 1.4)});
  const sunDisk = new THREE.Mesh(sunGeo, sunMat);
  sunDisk.position.set(11, 12, 9);
  sunDisk.lookAt(0, 0, 0);
  envScene.add(sunDisk);

  // Cool sky rim lobe opposite the sun for clear hero edge separation
  const rimGeo = new THREE.PlaneGeometry(14, 6);
  const rimMat = new THREE.MeshBasicMaterial({color: new THREE.Color(0.85, 1.15, 1.55), side: THREE.DoubleSide});
  const rimPanel = new THREE.Mesh(rimGeo, rimMat);
  rimPanel.position.set(-12, 8, -11);
  rimPanel.lookAt(0, 0, 0);
  envScene.add(rimPanel);

  const rt = pmrem.fromScene(envScene, 0.035);
  skyGeo.dispose();
  skyMat.dispose();
  skyTex.dispose();
  sunGeo.dispose();
  sunMat.dispose();
  rimGeo.dispose();
  rimMat.dispose();
  pmrem.dispose();
  return rt;
}

/**
 * Generates an arena PBR texture set tailored to the device tier.
 * Caller disposes via `.dispose()` on unmount.
 */
export function createArenaPbrMaps(
  texSize: 512 | 1024,
  maxAnisotropy: number,
): ArenaPbrMapSet {
  const floor = buildSandstoneFloorPbr(texSize, maxAnisotropy);
  const wall = buildSandstoneWallPbr(texSize, maxAnisotropy);
  const wood = buildWoodPbr(maxAnisotropy);

  const stoneSize = 128;
  const stoneH = new Float32Array(stoneSize * stoneSize);
  const stoneR = new Float32Array(stoneSize * stoneSize);
  for (let y = 0; y < stoneSize; y += 1) {
    const v = y / stoneSize;
    for (let x = 0; x < stoneSize; x += 1) {
      const u = x / stoneSize;
      const n = fbmTileable(u, v, 8, 3, 29);
      const fine = fbmTileable(u, v, 24, 2, 71);
      const idx = y * stoneSize + x;
      stoneH[idx] = 0.5 + (n - 0.5) * 0.42 + (fine - 0.5) * 0.16;
      stoneR[idx] = 0.78 + (n - 0.5) * 0.18;
    }
  }
  const stoneDetailNormal = buildNormalTextureFromHeight(stoneH, stoneSize, 3.4, 2, 2, maxAnisotropy);
  const stoneDetailRoughness = buildGrayTextureFromField(stoneR, stoneSize, 2, 2, maxAnisotropy);

  const smokePuffSprite = buildSmokePuffSprite();
  const sparkSprite = buildSparkSprite();
  const sunSkyTexture = buildSunlitColiseumSkyTexture();

  const dispose = () => {
    floor.albedo.dispose();
    floor.normal.dispose();
    floor.roughness.dispose();
    wall.albedo.dispose();
    wall.normal.dispose();
    wall.roughness.dispose();
    stoneDetailNormal.dispose();
    stoneDetailRoughness.dispose();
    wood.albedo.dispose();
    wood.normal.dispose();
    smokePuffSprite.dispose();
    sparkSprite.dispose();
    sunSkyTexture.dispose();
  };

  return {
    floorAlbedo: floor.albedo,
    floorNormal: floor.normal,
    floorRoughness: floor.roughness,
    wallAlbedo: wall.albedo,
    wallNormal: wall.normal,
    wallRoughness: wall.roughness,
    stoneDetailNormal,
    stoneDetailRoughness,
    woodAlbedo: wood.albedo,
    woodNormal: wood.normal,
    smokePuffSprite,
    sparkSprite,
    sunSkyTexture,
    dispose,
  };
}

// --- Globally cached lightweight character micro-detail maps (tiny 128px, < 0.5 MB total) ---
let cachedCharMaps: CharacterDetailMapSet | null = null;

export function getSharedCharacterDetailMaps(): CharacterDetailMapSet {
  if (cachedCharMaps) return cachedCharMaps;
  const s = 128;

  const skinH = new Float32Array(s * s);
  const fabricH = new Float32Array(s * s);
  const fabricR = new Float32Array(s * s);
  const leatherH = new Float32Array(s * s);
  const leatherR = new Float32Array(s * s);
  const metalH = new Float32Array(s * s);
  const metalR = new Float32Array(s * s);
  const hairH = new Float32Array(s * s);
  const glbMicroH = new Float32Array(s * s);

  for (let y = 0; y < s; y += 1) {
    const v = y / s;
    for (let x = 0; x < s; x += 1) {
      const u = x / s;
      const idx = y * s + x;
      const nSkin = fbmTileable(u, v, 16, 2, 13);
      skinH[idx] = 0.5 + (nSkin - 0.5) * 0.14;

      // Cross-woven silk/cotton fabric weave
      const warp = Math.sin(u * Math.PI * 32) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 32) * 0.5 + 0.5;
      const weave = (x + y) % 4 < 2 ? warp * 0.65 + weft * 0.35 : weft * 0.65 + warp * 0.35;
      fabricH[idx] = 0.35 + weave * 0.45 + (nSkin - 0.5) * 0.08;
      fabricR[idx] = 0.72 + (1 - weave) * 0.18;

      // Pebbled leather
      const peb = fbmTileable(u, v, 12, 3, 47);
      leatherH[idx] = 0.45 + peb * 0.38;
      leatherR[idx] = 0.48 + (1 - peb) * 0.24;

      // Brushed armor metal
      const brush = fbmTileable(u * 0.35, v * 4.0, 8, 2, 59);
      metalH[idx] = 0.5 + (brush - 0.5) * 0.24;
      metalR[idx] = 0.24 + brush * 0.18;

      // Directional hair strands
      const strand = Math.sin(u * Math.PI * 40 + fbmTileable(u, v, 8, 2, 97) * 2.0) * 0.5 + 0.5;
      hairH[idx] = 0.3 + strand * 0.5;

      // Ultra-subtle universal micro-surface relief for baked GLB materials without normalMap
      glbMicroH[idx] = 0.5 + (fbmTileable(u, v, 14, 2, 103) - 0.5) * 0.2;
    }
  }

  cachedCharMaps = {
    skinNormal: buildNormalTextureFromHeight(skinH, s, 0.9, 3, 3, 2),
    fabricNormal: buildNormalTextureFromHeight(fabricH, s, 1.8, 4, 4, 2),
    fabricRoughness: buildGrayTextureFromField(fabricR, s, 4, 4, 2),
    leatherNormal: buildNormalTextureFromHeight(leatherH, s, 2.2, 3, 3, 2),
    leatherRoughness: buildGrayTextureFromField(leatherR, s, 3, 3, 2),
    metalNormal: buildNormalTextureFromHeight(metalH, s, 1.5, 3, 3, 2),
    metalRoughness: buildGrayTextureFromField(metalR, s, 3, 3, 2),
    hairNormal: buildNormalTextureFromHeight(hairH, s, 2.0, 3, 3, 2),
    glbMicroNormal: buildNormalTextureFromHeight(glbMicroH, s, 0.85, 5, 5, 2),
  };
  return cachedCharMaps;
}

/**
 * Shared procedural smoke/dust sprite accessor for character VFX modules.
 */
let cachedSmokeSprite: THREE.Texture | null = null;
export function getSharedSmokeSprite(): THREE.Texture {
  if (!cachedSmokeSprite) {
    cachedSmokeSprite = buildSmokePuffSprite();
  }
  return cachedSmokeSprite;
}

/**
 * Non-destructively calibrates PBR material response for any loaded GLB hero
 * (`bhima.glb`, `shri-ram.glb`, or future GLB characters) WITHOUT modifying disk files,
 * geometries, approved albedo colors, or skin weights.
 */
export function enhanceGlbCharacterMaterials(root: THREE.Group, heroId: string): void {
  const detailMaps = getSharedCharacterDetailMaps();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((raw) => {
      const mat = raw as THREE.MeshStandardMaterial;
      if (!mat || !('isMeshStandardMaterial' in mat)) return;

      // Materials carrying a metallicRoughnessMap use metalness=1, roughness=1 as glTF multipliers;
      // never classify them as bare gold/metal or clamp their roughness/metalness scalars.
      const hasMrTexture = Boolean(mat.roughnessMap || mat.metalnessMap);
      const isGoldWeaponMat =
        !hasMrTexture &&
        (/gold|arrow|kodanda|crown|ornament|trim/i.test(mat.name || '') || mat.metalness >= 0.72);

      if (heroId === 'shri-ram') {
        if (isGoldWeaponMat) {
          mat.envMapIntensity = 1.45;
          mat.roughness = Math.min(mat.roughness, 0.28);
          mat.metalness = Math.max(mat.metalness, 0.86);
        } else {
          // Preserve Shri Ram's authored normalMap and refine light response
          mat.envMapIntensity = 1.12;
          if (mat.normalMap) {
            mat.normalScale.set(1.12, 1.12);
          }
        }
      } else if (heroId === 'bhima') {
        // bhima.glb BakedMaterial ships without a normalMap; add subtle non-destructive micro-relief
        mat.envMapIntensity = 1.18;
        if (!mat.normalMap) {
          mat.normalMap = detailMaps.glbMicroNormal;
          mat.normalScale.set(0.32, 0.32);
        }
      } else {
        // Future GLB heroes inherit the same calibrated PBR response automatically
        mat.envMapIntensity = isGoldWeaponMat ? 1.4 : 1.15;
        if (!mat.normalMap) {
          mat.normalMap = isGoldWeaponMat ? detailMaps.metalNormal : detailMaps.glbMicroNormal;
          mat.normalScale.set(isGoldWeaponMat ? 0.55 : 0.32, isGoldWeaponMat ? 0.55 : 0.32);
        }
      }

      mat.needsUpdate = true;
    });
  });
}

/**
 * Applies material-class PBR micro-detail (normal/roughness) to procedural hero materials
 * (Vedic Automaton & non-GLB roster heroes) while preserving their exact approved colors.
 */
export function applyProceduralMaterialClass(
  mat: THREE.MeshStandardMaterial,
  cls: CharacterMaterialClass,
): THREE.MeshStandardMaterial {
  const maps = getSharedCharacterDetailMaps();
  switch (cls) {
    case 'skin':
      mat.normalMap = maps.skinNormal;
      mat.normalScale.set(0.28, 0.28);
      mat.roughness = 0.6;
      mat.metalness = 0.04;
      mat.envMapIntensity = 0.72;
      break;
    case 'fabric':
      mat.normalMap = maps.fabricNormal;
      mat.normalScale.set(0.5, 0.5);
      mat.roughnessMap = maps.fabricRoughness;
      mat.roughness = 0.92;
      mat.metalness = 0.04;
      mat.envMapIntensity = 0.65;
      break;
    case 'leather':
      mat.normalMap = maps.leatherNormal;
      mat.normalScale.set(0.6, 0.6);
      mat.roughnessMap = maps.leatherRoughness;
      mat.roughness = 0.78;
      mat.metalness = 0.1;
      mat.envMapIntensity = 0.85;
      break;
    case 'metal':
      mat.normalMap = maps.metalNormal;
      mat.normalScale.set(0.48, 0.48);
      mat.roughnessMap = maps.metalRoughness;
      mat.roughness = 0.46;
      mat.metalness = 0.78;
      mat.envMapIntensity = 1.38;
      break;
    case 'gold':
      mat.normalMap = maps.metalNormal;
      mat.normalScale.set(0.32, 0.32);
      mat.roughnessMap = maps.metalRoughness;
      mat.roughness = 0.3;
      mat.metalness = 0.92;
      mat.envMapIntensity = 1.55;
      break;
    case 'hair':
      mat.normalMap = maps.hairNormal;
      mat.normalScale.set(0.42, 0.42);
      mat.roughness = 0.68;
      mat.metalness = 0.08;
      mat.envMapIntensity = 0.8;
      break;
    case 'wood':
      mat.normalMap = maps.leatherNormal;
      mat.normalScale.set(0.36, 0.36);
      mat.roughness = 0.8;
      mat.metalness = 0.05;
      mat.envMapIntensity = 0.7;
      break;
  }
  mat.needsUpdate = true;
  return mat;
}
