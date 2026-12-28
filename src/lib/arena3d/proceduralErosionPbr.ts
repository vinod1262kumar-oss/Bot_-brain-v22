/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Universal Procedural Erosion & PBR Material Pipeline for ALL Bot_ brain heroes
 * (present roster, newly designed Bhim G, uploaded GLB/GLTF models, and any future heroes).
 *
 * Implements:
 * 1. Multi-octave hydraulic/ridged/Voronoi procedural erosion heightfields.
 * 2. Full physically based texture triplets (albedo modulation / normal / roughness / metalness / AO).
 * 3. Geometry vertex erosion & crevice cavity AO shading (`applyProceduralErosionToGeometry`).
 * 4. `MeshPhysicalMaterial` surface classes with silk sheen, brushed anisotropic gold/metal,
 *    sweat-kissed warrior skin micro-pores, weathered leather, hair strands, gems, and eroded stone.
 *
 * Zero external file / 404 dependencies; safe in headless Node (`DataTexture` fallbacks);
 * globally cached lightweight maps with `SRGBColorSpace` for color and linear `NoColorSpace` for data.
 */

export type ErosionMaterialClass =
  | 'skin'
  | 'gold'
  | 'bronze'
  | 'iron'
  | 'fabric'
  | 'leather'
  | 'hair'
  | 'gem'
  | 'stone'
  | 'wood'
  | 'feather';

interface ErosionTextureTriplet {
  albedoMod: THREE.Texture;
  normal: THREE.Texture;
  roughness: THREE.Texture;
  metalness?: THREE.Texture;
  ao?: THREE.Texture;
}

const tripletCache = new Map<ErosionMaterialClass, ErosionTextureTriplet>();

function makeFallbackTex(r: number, g: number, b: number, isColor: boolean): THREE.DataTexture {
  const data = new Uint8Array([r, g, b, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// --- Deterministic Hash & Noise Primitives (Tileable 2D + 3D) ---
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smoothstep(x - xi);
  const fy = smoothstep(y - yi);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm2Tileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * tileableValueNoise(u * freq, v * freq, freq, seed + i * 37);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Ridged multifractal noise for sharp chipped edges, hammered metal crests, and erosion fractures.
 */
function ridgedFbm2Tileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let weight = 1.0;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i += 1) {
    const n = tileableValueNoise(u * freq, v * freq, freq, seed + i * 53);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal *= signal;
    signal *= weight;
    weight = Math.max(0.15, Math.min(1.0, signal * 1.8));
    sum += signal * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? Math.min(1, sum / norm) : 0;
}

/**
 * Tileable Voronoi cellular edge-distance field (hammered pits, stone cracks, leather pores).
 */
function voronoiTileable(u: number, v: number, cells: number, seed: number): {f1: number; edge: number} {
  const px = u * cells;
  const py = v * cells;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  let f1 = 10;
  let f2 = 10;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const cx = ((ix + dx) % cells + cells) % cells;
      const cy = ((iy + dy) % cells + cells) % cells;
      const rx = hash2(cx, cy, seed);
      const ry = hash2(cx, cy, seed + 101);
      const d = Math.hypot(ix + dx + rx - px, iy + dy + ry - py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return {f1: Math.min(1, f1), edge: Math.min(1, f2 - f1)};
}

function noise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const fz = smoothstep(z - iz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  const nx00 = lerp(n000, n100, fx);
  const nx10 = lerp(n010, n110, fx);
  const nx01 = lerp(n001, n101, fx);
  const nx11 = lerp(n011, n111, fx);
  return lerp(lerp(nx00, nx10, fy), lerp(nx01, nx11, fy), fz);
}

/**
 * 3D ridged multifractal erosion field for geometry vertices (weapons, armor rims, rocks, crowns).
 */
export function sampleErosion3D(x: number, y: number, z: number, freq: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let f = freq;
  let norm = 0;
  for (let o = 0; o < 3; o += 1) {
    const n = noise3D(x * f, y * f, z * f, seed + o * 41);
    const ridged = 1.0 - Math.abs(n * 2.0 - 1.0);
    sum += amp * (0.55 * n + 0.45 * ridged * ridged);
    norm += amp;
    amp *= 0.48;
    f *= 2.07;
  }
  return norm > 0 ? sum / norm : 0.5;
}

/**
 * Applies lightweight 2-pass hydraulic-erosion-inspired smoothing & channel carving on a heightfield.
 */
function erodeHeightfield(h: Float32Array, size: number, iterations: number, talus: number): Float32Array {
  const out = new Float32Array(h);
  const temp = new Float32Array(h.length);
  for (let it = 0; it < iterations; it += 1) {
    temp.set(out);
    for (let y = 0; y < size; y += 1) {
      const ym = ((y - 1 + size) % size) * size;
      const y0 = y * size;
      const yp = ((y + 1) % size) * size;
      for (let x = 0; x < size; x += 1) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const c = out[y0 + x];
        const neighbors = [out[y0 + xm], out[y0 + xp], out[ym + x], out[yp + x]];
        let maxDiff = 0;
        let avgDiff = 0;
        for (let k = 0; k < 4; k += 1) {
          const d = c - neighbors[k];
          if (d > maxDiff) maxDiff = d;
          avgDiff += d;
        }
        // Thermal erosion softens sharp cliffs while carving micro-channels where runoff concentrates
        if (maxDiff > talus) {
          temp[y0 + x] = c - (maxDiff - talus) * 0.28;
        } else if (avgDiff < -talus * 0.45) {
          temp[y0 + x] = Math.min(1, c + 0.008);
        }
      }
    }
    out.set(temp);
  }
  return out;
}

function buildNormalCanvasTex(
  h: Float32Array,
  size: number,
  strength: number,
  repeat: [number, number],
  anisotropy: number,
): THREE.Texture {
  if (typeof document === 'undefined') return makeFallbackTex(128, 128, 255, false);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const sample = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hU = sample(x, y - 1);
      const hD = sample(x, y + 1);
      let dx = (hL - hR) * strength;
      let dy = (hU - hD) * strength;
      let dz = 1.0;
      const inv = 1.0 / Math.hypot(dx, dy, dz);
      dx *= inv;
      dy *= inv;
      dz *= inv;
      const i = (y * size + x) * 4;
      d[i] = Math.round((dx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((dy * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((dz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildLinearFieldTex(
  field: Float32Array,
  size: number,
  repeat: [number, number],
  anisotropy: number,
): THREE.Texture {
  if (typeof document === 'undefined') return makeFallbackTex(190, 190, 190, false);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i += 1) {
    const v = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    const p = i * 4;
    d[p] = v;
    d[p + 1] = v;
    d[p + 2] = v;
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildColorModTex(
  rArr: Float32Array,
  gArr: Float32Array,
  bArr: Float32Array,
  size: number,
  repeat: [number, number],
  anisotropy: number,
): THREE.Texture {
  if (typeof document === 'undefined') return makeFallbackTex(255, 255, 255, true);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i += 1) {
    const p = i * 4;
    d[p] = Math.max(0, Math.min(255, Math.round(rArr[i] * 255)));
    d[p + 1] = Math.max(0, Math.min(255, Math.round(gArr[i] * 255)));
    d[p + 2] = Math.max(0, Math.min(255, Math.round(bArr[i] * 255)));
    d[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates and caches a complete procedural erosion PBR texture set for any surface class.
 * Every map is kept at 256×256 for crisp grazing-angle realism on both desktop and mobile.
 */
export function getErosionTextureTriplet(cls: ErosionMaterialClass): ErosionTextureTriplet {
  const existing = tripletCache.get(cls);
  if (existing) return existing;

  const size = 256;
  const anisotropy = 4;
  const n = size * size;
  const h = new Float32Array(n);
  const rField = new Float32Array(n);
  const mField = new Float32Array(n);
  const aoField = new Float32Array(n);
  const cR = new Float32Array(n);
  const cG = new Float32Array(n);
  const cB = new Float32Array(n);

  let repeat: [number, number] = [2, 2];
  let normalStrength = 2.4;
  let useMetal = false;
  let useAo = true;
  let erosionIters = 2;

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const i = y * size + x;

      if (cls === 'gold' || cls === 'bronze' || cls === 'iron') {
        repeat = [2.5, 2.5];
        normalStrength = cls === 'iron' ? 3.4 : 2.6;
        useMetal = true;
        erosionIters = 2;
        const vor = voronoiTileable(u, v, cls === 'iron' ? 14 : 18, cls === 'gold' ? 19 : 37);
        const ridge = ridgedFbm2Tileable(u, v, 8, 3, cls === 'gold' ? 71 : 97);
        const brush = fbm2Tileable(u * 0.25, v * 4.0, 12, 2, 131);
        const scratch = Math.pow(ridgedFbm2Tileable(u * 1.5, v * 0.35, 16, 2, 157), 2.5);
        // Hammered dimples + worn ridges + battle scratches + crevice patina
        const height = 0.55 + (vor.f1 - 0.5) * 0.34 + (ridge - 0.5) * 0.24 + (brush - 0.5) * 0.14 - scratch * 0.22;
        h[i] = Math.max(0, Math.min(1, height));
        const cavity = Math.max(0, Math.min(1, (0.62 - h[i]) * 2.1));
        aoField[i] = 1.0 - cavity * 0.42;
        const wornEdge = Math.max(0, Math.min(1, (h[i] - 0.58) * 2.4));

        if (cls === 'gold') {
          // Aged royal temple gold: dark bronze-umber oxidation in hammered recesses, gleaming bright ridges
          cR[i] = 0.99 - cavity * 0.28 + wornEdge * 0.04;
          cG[i] = 0.95 - cavity * 0.38 + wornEdge * 0.05;
          cB[i] = 0.86 - cavity * 0.48 + wornEdge * 0.08;
          rField[i] = 0.22 + cavity * 0.42 + brush * 0.12 - wornEdge * 0.08;
          mField[i] = 0.96 - cavity * 0.24;
        } else if (cls === 'bronze') {
          // Weathered antique bronze with subtle olive-dark patina in cavities
          cR[i] = 0.96 - cavity * 0.36;
          cG[i] = 0.93 - cavity * 0.32;
          cB[i] = 0.86 - cavity * 0.28;
          rField[i] = 0.28 + cavity * 0.44 + brush * 0.12;
          mField[i] = 0.92 - cavity * 0.28;
        } else {
          // Forged gunmetal / battle-eroded iron with sharp chipped silver highlights
          cR[i] = 0.92 - cavity * 0.34 + scratch * 0.14;
          cG[i] = 0.93 - cavity * 0.34 + scratch * 0.14;
          cB[i] = 0.96 - cavity * 0.32 + scratch * 0.15;
          rField[i] = 0.32 + cavity * 0.42 - scratch * 0.16;
          mField[i] = 0.9 - cavity * 0.28;
        }
      } else if (cls === 'skin') {
        repeat = [3, 3];
        normalStrength = 1.65;
        erosionIters = 1;
        // Organic skin pores + subtle muscular striation + warm micro-tonal variation
        const pores = voronoiTileable(u, v, 36, 11);
        const macro = fbm2Tileable(u, v, 6, 3, 29);
        const micro = fbm2Tileable(u, v, 24, 2, 67);
        const height = 0.52 + (macro - 0.5) * 0.2 + (micro - 0.5) * 0.12 - (1 - pores.f1) * 0.08;
        h[i] = Math.max(0, Math.min(1, height));
        // Subtle warm ochre & rose micro-variation so skin looks alive and sunlit, never plastic
        cR[i] = 0.98 + (macro - 0.5) * 0.09;
        cG[i] = 0.94 + (macro - 0.5) * 0.08 - (1 - pores.f1) * 0.03;
        cB[i] = 0.91 + (macro - 0.5) * 0.06 - (1 - pores.f1) * 0.04;
        rField[i] = 0.48 + (1 - macro) * 0.22 + (1 - pores.f1) * 0.08;
        aoField[i] = 0.88 + pores.f1 * 0.12;
      } else if (cls === 'fabric') {
        repeat = [4, 4];
        normalStrength = 2.6;
        erosionIters = 1;
        // Cross-woven silk brocade + wind-dust wear streaks + faint gold-thread shimmer
        const warp = Math.sin(u * Math.PI * 48) * 0.5 + 0.5;
        const weft = Math.sin(v * Math.PI * 48) * 0.5 + 0.5;
        const weave = ((x >> 1) + (y >> 1)) % 2 === 0 ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
        const wear = fbm2Tileable(u, v, 8, 3, 43);
        const crease = ridgedFbm2Tileable(u * 0.7, v * 1.4, 6, 2, 89);
        h[i] = Math.max(0, Math.min(1, 0.36 + weave * 0.42 + (wear - 0.5) * 0.18 - crease * 0.12));
        cR[i] = 0.9 + weave * 0.12 - (wear > 0.65 ? (wear - 0.65) * 0.35 : 0);
        cG[i] = 0.9 + weave * 0.12 - (wear > 0.65 ? (wear - 0.65) * 0.34 : 0);
        cB[i] = 0.92 + weave * 0.1 - (wear > 0.65 ? (wear - 0.65) * 0.3 : 0);
        rField[i] = 0.66 + (1 - weave) * 0.22 + crease * 0.1;
        aoField[i] = 0.74 + weave * 0.26 - crease * 0.1;
      } else if (cls === 'leather') {
        repeat = [3, 3];
        normalStrength = 3.1;
        erosionIters = 2;
        const grain = voronoiTileable(u, v, 24, 59);
        const scuff = ridgedFbm2Tileable(u, v, 10, 3, 107);
        h[i] = Math.max(0, Math.min(1, 0.44 + grain.edge * 0.38 - (scuff > 0.68 ? (scuff - 0.68) * 0.5 : 0)));
        const worn = scuff > 0.66 ? 1 : 0;
        cR[i] = 0.88 + grain.edge * 0.16 + worn * 0.1;
        cG[i] = 0.84 + grain.edge * 0.14 + worn * 0.08;
        cB[i] = 0.8 + grain.edge * 0.12 + worn * 0.06;
        rField[i] = 0.46 + (1 - grain.edge) * 0.34 + worn * 0.14;
        aoField[i] = 0.68 + grain.edge * 0.32;
      } else if (cls === 'hair') {
        repeat = [3, 2];
        normalStrength = 2.8;
        erosionIters = 0;
        const wave = fbm2Tileable(u, v, 6, 2, 113) * 0.18;
        const strand = Math.sin((u + wave) * Math.PI * 56) * 0.5 + 0.5;
        const fine = Math.sin((u + wave * 0.5) * Math.PI * 112) * 0.5 + 0.5;
        h[i] = 0.28 + strand * 0.52 + fine * 0.18;
        cR[i] = 0.82 + strand * 0.22;
        cG[i] = 0.8 + strand * 0.22;
        cB[i] = 0.82 + strand * 0.22;
        rField[i] = 0.42 + (1 - strand) * 0.36;
        aoField[i] = 0.62 + strand * 0.38;
      } else if (cls === 'stone') {
        repeat = [2, 2];
        normalStrength = 4.6;
        erosionIters = 3;
        const vor = voronoiTileable(u, v, 10, 149);
        const ridge = ridgedFbm2Tileable(u, v, 8, 4, 173);
        const strata = Math.sin(v * Math.PI * 14 + fbm2Tileable(u, v, 4, 2, 199) * 3.0) * 0.12;
        const crack = vor.edge < 0.07 ? (0.07 - vor.edge) / 0.07 : 0;
        h[i] = Math.max(0, Math.min(1, 0.56 + (ridge - 0.5) * 0.42 + strata - crack * 0.48));
        const cav = Math.max(0, 0.58 - h[i]) * 1.9;
        cR[i] = 0.96 - cav * 0.36;
        cG[i] = 0.94 - cav * 0.34;
        cB[i] = 0.9 - cav * 0.32;
        rField[i] = 0.72 + cav * 0.24 + (1 - ridge) * 0.14;
        aoField[i] = Math.max(0.32, 1.0 - cav * 0.6 - crack * 0.45);
      } else if (cls === 'wood') {
        repeat = [2, 3];
        normalStrength = 3.0;
        erosionIters = 1;
        const rings = Math.sin(u * Math.PI * 22 + fbm2Tileable(u, v, 6, 3, 211) * 5.2) * 0.5 + 0.5;
        const split = Math.pow(ridgedFbm2Tileable(u * 2, v * 0.3, 10, 2, 223), 3.0);
        h[i] = Math.max(0, Math.min(1, 0.4 + rings * 0.42 - split * 0.28));
        cR[i] = 0.88 + rings * 0.18 - split * 0.3;
        cG[i] = 0.84 + rings * 0.16 - split * 0.3;
        cB[i] = 0.78 + rings * 0.12 - split * 0.28;
        rField[i] = 0.64 + (1 - rings) * 0.26 + split * 0.15;
        aoField[i] = 0.68 + rings * 0.32 - split * 0.35;
      } else if (cls === 'feather') {
        repeat = [2, 2];
        normalStrength = 2.4;
        erosionIters = 0;
        const barb = Math.sin((u * 1.6 + Math.abs(v - 0.5) * 2.2) * Math.PI * 26) * 0.5 + 0.5;
        h[i] = 0.35 + barb * 0.5;
        cR[i] = 0.86 + barb * 0.18;
        cG[i] = 0.9 + barb * 0.14;
        cB[i] = 0.88 + barb * 0.16;
        rField[i] = 0.46 + (1 - barb) * 0.28;
        aoField[i] = 0.72 + barb * 0.28;
      } else {
        // gem
        repeat = [1, 1];
        normalStrength = 1.1;
        erosionIters = 0;
        useAo = false;
        const facets = voronoiTileable(u, v, 8, 251);
        h[i] = 0.45 + facets.edge * 0.45;
        cR[i] = 0.95 + facets.edge * 0.08;
        cG[i] = 0.96 + facets.edge * 0.08;
        cB[i] = 1.0;
        rField[i] = 0.06 + (1 - facets.edge) * 0.08;
        aoField[i] = 1.0;
      }
    }
  }

  const finalH = erosionIters > 0 ? erodeHeightfield(h, size, erosionIters, 0.05) : h;

  const triplet: ErosionTextureTriplet = {
    albedoMod: buildColorModTex(cR, cG, cB, size, repeat, anisotropy),
    normal: buildNormalCanvasTex(finalH, size, normalStrength, repeat, anisotropy),
    roughness: buildLinearFieldTex(rField, size, repeat, anisotropy),
    metalness: useMetal ? buildLinearFieldTex(mField, size, repeat, anisotropy) : undefined,
    ao: useAo ? buildLinearFieldTex(aoField, size, repeat, anisotropy) : undefined,
  };
  tripletCache.set(cls, triplet);
  return triplet;
}

/**
 * Creates a physically realistic `MeshPhysicalMaterial` enhanced with procedural erosion maps.
 * Caller owns disposal of the material (cached textures are shared and never disposed per-hero).
 */
export function createHeroErosionPbrMaterial(
  cls: ErosionMaterialClass,
  baseHex: string,
  overrides: Partial<THREE.MeshPhysicalMaterialParameters> = {},
): THREE.MeshPhysicalMaterial {
  const tex = getErosionTextureTriplet(cls);
  const params: THREE.MeshPhysicalMaterialParameters = {
    color: new THREE.Color(baseHex),
    map: tex.albedoMod,
    normalMap: tex.normal,
    roughnessMap: tex.roughness,
  };

  switch (cls) {
    case 'skin':
      params.normalScale = new THREE.Vector2(0.45, 0.45);
      params.roughness = 0.72;
      params.metalness = 0.03;
      params.clearcoat = 0.16; // Subtle natural sunlit skin sheen / sweat glint
      params.clearcoatRoughness = 0.46;
      params.sheen = 0.24; // Subtle warm subsurface scattering approximation
      params.sheenColor = new THREE.Color('#D97757');
      params.sheenRoughness = 0.68;
      params.envMapIntensity = 0.85;
      break;
    case 'gold':
      params.metalnessMap = tex.metalness;
      params.metalness = 0.96;
      params.roughness = 0.82; // Multiplied by roughnessMap (~0.18..0.62)
      params.normalScale = new THREE.Vector2(0.75, 0.75);
      params.anisotropy = 0.7;
      params.anisotropyRotation = 0.4;
      params.clearcoat = 0.15;
      params.clearcoatRoughness = 0.28;
      params.envMapIntensity = 1.65;
      break;
    case 'bronze':
      params.metalnessMap = tex.metalness;
      params.metalness = 0.92;
      params.roughness = 0.88;
      params.normalScale = new THREE.Vector2(0.88, 0.88);
      params.anisotropy = 0.58;
      params.envMapIntensity = 1.45;
      break;
    case 'iron':
      params.metalnessMap = tex.metalness;
      params.metalness = 0.9;
      params.roughness = 0.86;
      params.normalScale = new THREE.Vector2(1.05, 1.05);
      params.anisotropy = 0.55;
      params.envMapIntensity = 1.38;
      break;
    case 'fabric':
      params.normalScale = new THREE.Vector2(0.72, 0.72);
      params.roughness = 0.96;
      params.metalness = 0.04;
      params.sheen = 0.76; // Royal silk micro-fiber grazing sheen
      params.sheenColor = new THREE.Color('#F5E2B8');
      params.sheenRoughness = 0.54;
      params.envMapIntensity = 0.72;
      break;
    case 'leather':
      params.normalScale = new THREE.Vector2(0.85, 0.85);
      params.roughness = 0.88;
      params.metalness = 0.08;
      params.clearcoat = 0.12;
      params.clearcoatRoughness = 0.52;
      params.envMapIntensity = 0.85;
      break;
    case 'hair':
      params.normalScale = new THREE.Vector2(0.78, 0.78);
      params.roughness = 0.76;
      params.metalness = 0.06;
      params.sheen = 0.45;
      params.sheenColor = new THREE.Color('#3F3630');
      params.sheenRoughness = 0.4;
      params.envMapIntensity = 0.92;
      break;
    case 'gem':
      params.normalScale = new THREE.Vector2(0.28, 0.28);
      params.roughness = 0.1;
      params.metalness = 0.1;
      params.ior = 1.77;
      params.clearcoat = 1.0;
      params.clearcoatRoughness = 0.06;
      params.envMapIntensity = 1.85;
      break;
    case 'stone':
      params.normalScale = new THREE.Vector2(1.15, 1.15);
      params.roughness = 0.94;
      params.metalness = 0.04;
      params.envMapIntensity = 0.78;
      break;
    case 'wood':
      params.normalScale = new THREE.Vector2(0.78, 0.78);
      params.roughness = 0.9;
      params.metalness = 0.04;
      params.envMapIntensity = 0.72;
      break;
    case 'feather':
      params.normalScale = new THREE.Vector2(0.75, 0.75);
      params.roughness = 0.78;
      params.metalness = 0.14;
      params.iridescence = 0.65;
      params.iridescenceIOR = 1.45;
      params.envMapIntensity = 1.15;
      break;
  }

  return new THREE.MeshPhysicalMaterial({...params, ...overrides});
}

/**
 * Non-destructively applies 3D procedural erosion vertex displacement AND crevice cavity AO
 * vertex colors onto any procedural BufferGeometry (mace head, armor plates, rocks, flutes, crowns).
 */
export function applyProceduralErosionToGeometry<T extends THREE.BufferGeometry>(
  geometry: T,
  options: {
    amplitude?: number;
    frequency?: number;
    seed?: number;
    cavityAo?: boolean;
    cavityStrength?: number;
    verticalWearBias?: number;
  } = {},
): T {
  const amplitude = options.amplitude ?? 0.008;
  const frequency = options.frequency ?? 12.0;
  const seed = options.seed ?? 41;
  const cavityAo = options.cavityAo ?? true;
  const cavityStrength = options.cavityStrength ?? 0.34;
  const verticalWearBias = options.verticalWearBias ?? 0;

  const pos = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos) return geometry;
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const nrm = geometry.getAttribute('normal') as THREE.BufferAttribute;

  const colors = cavityAo ? new Float32Array(pos.count * 3) : null;
  let minY = Infinity;
  let maxY = -Infinity;
  if (verticalWearBias !== 0) {
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const ySpan = Math.max(0.001, maxY - minY);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);

    const e = sampleErosion3D(x, y, z, frequency, seed);
    const wearMask =
      verticalWearBias !== 0 ? 0.5 + 0.5 * ((y - minY) / ySpan) * verticalWearBias : 1.0;
    const disp = (e - 0.5) * 2.0 * amplitude * wearMask;

    pos.setXYZ(i, x + nx * disp, y + ny * disp, z + nz * disp);

    if (colors) {
      // Darken eroded pits/crevices naturally for crisp game-engine depth
      const ao = Math.max(0.45, Math.min(1.06, 1.0 - Math.max(0, 0.56 - e) * cavityStrength * 2.0));
      colors[i * 3] = ao;
      colors[i * 3 + 1] = ao * 0.99;
      colors[i * 3 + 2] = ao * 0.97;
    }
  }

  pos.needsUpdate = true;
  if (colors) {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Ensures any hero mesh (present, newly sculpted, or future character) gets consistent
 * procedural erosion normal/roughness micro-detail and crisp shadow/reflection response.
 */
export function applyUniversalGlbErosionEnhancement(
  root: THREE.Object3D,
  heroId: string,
): void {
  const goldTex = getErosionTextureTriplet('gold');
  const stoneTex = getErosionTextureTriplet('stone');
  const skinTex = getErosionTextureTriplet('skin');

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((raw) => {
      const mat = raw as THREE.MeshStandardMaterial & THREE.MeshPhysicalMaterial;
      if (!mat || !('isMeshStandardMaterial' in mat)) return;

      const hasMrMap = Boolean(mat.roughnessMap || mat.metalnessMap);
      const name = (mat.name || '').toLowerCase();
      const isGoldOrMetal =
        !hasMrMap &&
        (/gold|brass|bronze|crown|armor|kodanda|arrow|gada|chakra|sword|axe|spear|ornament|trim/i.test(name) ||
          mat.metalness >= 0.68);
      const isSkin = !hasMrMap && /skin|face|body|hand|head/i.test(name);

      if (isGoldOrMetal) {
        if (!mat.normalMap) {
          mat.normalMap = goldTex.normal;
          mat.normalScale.set(0.55, 0.55);
        }
        mat.envMapIntensity = heroId === 'shri-ram' ? 1.5 : 1.45;
        mat.roughness = Math.min(mat.roughness, 0.3);
        mat.metalness = Math.max(mat.metalness, 0.86);
      } else if (isSkin) {
        if (!mat.normalMap) {
          mat.normalMap = skinTex.normal;
          mat.normalScale.set(0.32, 0.32);
        }
        mat.envMapIntensity = 1.05;
      } else {
        if (!mat.normalMap) {
          mat.normalMap = stoneTex.normal;
          mat.normalScale.set(0.24, 0.24);
        }
        mat.envMapIntensity = 1.16;
      }
      mat.needsUpdate = true;
    });
  });
}
