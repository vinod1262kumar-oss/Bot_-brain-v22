import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssetFormat,
  AssetManifestEntry,
  AssetManifestResponse,
  AssetTextureRef,
  AssetValidationReport,
  BuiltinHeroAssetStatus,
} from '../src/lib/assetManifest';

export const ASSET_LIMITS = {
  maxModelBytes: 50 * 1024 * 1024, // 50 MiB per 3D model file
  maxImageBytes: 15 * 1024 * 1024, // 15 MiB per image/texture file
  maxTextureDimension: 8192,
  maxBundleFiles: 24,
} as const;

export const ASSETS_BASE_DIR = path.resolve(process.cwd(), '.data', 'assets');
const MODELS_DIR = path.resolve(ASSETS_BASE_DIR, 'models');
const IMAGES_DIR = path.resolve(ASSETS_BASE_DIR, 'images');
const MANIFEST_PATH = path.resolve(ASSETS_BASE_DIR, 'manifest.json');

const SAFE_ID_RE = /^[A-Za-z0-9_-]{3,80}$/;
const SAFE_HERO_ID_RE = /^[a-z0-9-]{2,50}$/;
const SAFE_COMPANION_EXT_RE = /\.(bin|png|jpe?g|webp)$/i;
const DANGEROUS_EXT_RE = /\.(html?|xhtml|svg|xml|js|mjs|cjs|ts|php|py|sh|bat|cmd|exe|dll|so|dylib|wasm|jar|zip|rar|7z|tar|gz)$/i;

export const BUILTIN_HERO_MODEL_PATHS: Record<string, string> = {
  'shri-ram': 'assets/models/heroes/shri-ram.glb',
  'shri-krishna': 'assets/models/heroes/shri-krishna.glb',
  hanuman: 'assets/models/heroes/hanuman.glb',
  lakshmana: 'assets/models/heroes/lakshmana.glb',
  arjuna: 'assets/models/heroes/arjuna.glb',
  bhima: 'assets/characters/bhima.glb',
  karna: 'assets/models/heroes/karna.glb',
  bhishma: 'assets/models/heroes/bhishma.glb',
  ghatotkacha: 'assets/models/heroes/ghatotkacha.glb',
  ravana: 'assets/models/heroes/ravana.glb',
  duryodhana: 'assets/models/heroes/duryodhana.glb',
  yudhishthira: 'assets/models/heroes/yudhishthira.glb',
  indrajit: 'assets/models/heroes/indrajit.glb',
  sugriva: 'assets/models/heroes/sugriva.glb',
  angada: 'assets/models/heroes/angada.glb',
  parashurama: 'assets/models/heroes/parashurama.glb',
  dronacharya: 'assets/models/heroes/dronacharya.glb',
  kumbhakarna: 'assets/models/heroes/kumbhakarna.glb',
  jatayu: 'assets/models/heroes/jatayu.glb',
  vibhishana: 'assets/models/heroes/vibhishana.glb',
};

export const MIME_BY_EXT: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

function ensureStorageDirs(): void {
  fs.mkdirSync(MODELS_DIR, {recursive: true});
  fs.mkdirSync(IMAGES_DIR, {recursive: true});
}

export function isSafeAssetId(value: string): boolean {
  return SAFE_ID_RE.test(value);
}

export function isSafeHeroId(value: string): boolean {
  return SAFE_HERO_ID_RE.test(value);
}

export function sanitizeUploadFilename(raw: string, fallback = 'asset'): string {
  const base = path.posix.basename(String(raw || '').replace(/\\/g, '/'));
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.{2,}/g, '.').trim();
  const safe = cleaned.replace(/^\.+/, '');
  return (safe || fallback).slice(0, 140);
}

export function sanitizeRelativeSubpath(raw: string): string | null {
  if (!raw || raw.includes('\0')) return null;
  const decoded = raw.replace(/\\/g, '/').trim();
  if (!decoded || decoded.startsWith('/') || /^[A-Za-z]:/.test(decoded)) return null;
  const parts = decoded.split('/').filter(Boolean);
  if (parts.length === 0 || parts.length > 4) return null;
  const cleanParts: string[] = [];
  for (const part of parts) {
    if (part === '.' || part === '..') return null;
    const clean = part.replace(/[^A-Za-z0-9._-]/g, '_');
    if (!clean || clean === '.' || clean === '..') return null;
    cleanParts.push(clean);
  }
  return cleanParts.join('/');
}

export function resolveConfinedPath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const candidate = path.resolve(resolvedBase, ...segments);
  if (candidate !== resolvedBase && !candidate.startsWith(resolvedBase + path.sep)) {
    throw new Error('Resolved path escapes allowed storage directory.');
  }
  return candidate;
}

export function atomicWriteFile(filePath: string, data: Buffer | string): number {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, {recursive: true});
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  try {
    fs.writeFileSync(tmpPath, buf);
    const stat = fs.statSync(tmpPath);
    if (!stat.isFile() || stat.size !== buf.length) {
      throw new Error(`Incomplete write detected (${stat.size} != ${buf.length} bytes).`);
    }
    fs.renameSync(tmpPath, filePath);
    return stat.size;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function getMimeTypeForFilename(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

export function resolveStaticAssetFile(relPath: string): string | null {
  if (!relPath || relPath.includes('\0')) return null;
  const normalized = relPath.replace(/^\/+/, '').replace(/\\/g, '/');
  if (normalized.includes('..')) return null;
  const bases =
    process.env.NODE_ENV !== 'production'
      ? [path.resolve(process.cwd(), 'public'), path.resolve(process.cwd(), 'dist')]
      : [path.resolve(process.cwd(), 'dist'), path.resolve(process.cwd(), 'public')];
  for (const base of bases) {
    try {
      const candidate = resolveConfinedPath(base, normalized);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // skip invalid
    }
  }
  return null;
}

export function parseImageMetadata(
  buffer: Buffer,
  originalName = '',
): {
  ok: true;
  format: 'png' | 'jpg' | 'webp';
  mimeType: string;
  ext: 'png' | 'jpg' | 'webp';
  width: number;
  height: number;
  hasAlpha: boolean;
} | {ok: false; error: string} {
  if (!buffer || buffer.length < 12) {
    return {ok: false, error: 'Image file is empty or too small to be valid.'};
  }
  const lower = originalName.toLowerCase();
  if (DANGEROUS_EXT_RE.test(lower)) {
    return {ok: false, error: 'Unsupported or disallowed file extension. Use PNG, JPEG, or WebP.'};
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    const chunkType = buffer.subarray(12, 16).toString('ascii');
    if (chunkType !== 'IHDR') {
      return {ok: false, error: 'PNG file is missing a valid IHDR header.'};
    }
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    const colorType = buffer[25] ?? 2;
    const hasAlpha = colorType === 4 || colorType === 6 || buffer.includes(Buffer.from('tRNS', 'ascii'));
    if (width <= 0 || height <= 0) {
      return {ok: false, error: 'PNG image reports invalid zero dimensions.'};
    }
    if (width > ASSET_LIMITS.maxTextureDimension || height > ASSET_LIMITS.maxTextureDimension) {
      return {
        ok: false,
        error: `PNG dimensions (${width}x${height}) exceed maximum ${ASSET_LIMITS.maxTextureDimension}px limit.`,
      };
    }
    return {ok: true, format: 'png', mimeType: 'image/png', ext: 'png', width, height, hasAlpha};
  }

  // JPEG: FF D8 FF ... SOFn marker
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    let offset = 2;
    let width = 0;
    let height = 0;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const segLen = buffer.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > buffer.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segLen >= 7) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
        break;
      }
      offset += 2 + segLen;
    }
    if (width <= 0 || height <= 0) {
      return {ok: false, error: 'JPEG image is corrupted or missing frame dimensions.'};
    }
    if (width > ASSET_LIMITS.maxTextureDimension || height > ASSET_LIMITS.maxTextureDimension) {
      return {
        ok: false,
        error: `JPEG dimensions (${width}x${height}) exceed maximum ${ASSET_LIMITS.maxTextureDimension}px limit.`,
      };
    }
    return {ok: true, format: 'jpg', mimeType: 'image/jpeg', ext: 'jpg', width, height, hasAlpha: false};
  }

  // WebP: RIFF <size> WEBP + VP8 / VP8L / VP8X
  if (
    buffer.length >= 20 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    const chunk = buffer.subarray(12, 16).toString('ascii');
    let width = 0;
    let height = 0;
    let hasAlpha = false;
    if (chunk === 'VP8X' && buffer.length >= 30) {
      const flags = buffer[20];
      hasAlpha = Boolean(flags & 0x10);
      width = 1 + buffer.readUIntLE(24, 3);
      height = 1 + buffer.readUIntLE(27, 3);
    } else if (chunk === 'VP8L' && buffer.length >= 25 && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      width = (bits & 0x3fff) + 1;
      height = ((bits >> 14) & 0x3fff) + 1;
      hasAlpha = Boolean((bits >> 28) & 1);
    } else if (chunk === 'VP8 ' && buffer.length >= 30) {
      if (buffer[23] === 0x9d && buffer[24] === 0x01 && buffer[25] === 0x2a) {
        width = buffer.readUInt16LE(26) & 0x3fff;
        height = buffer.readUInt16LE(28) & 0x3fff;
      }
    }
    if (width <= 0 || height <= 0) {
      return {ok: false, error: 'WebP image header is invalid or missing dimensions.'};
    }
    if (width > ASSET_LIMITS.maxTextureDimension || height > ASSET_LIMITS.maxTextureDimension) {
      return {
        ok: false,
        error: `WebP dimensions (${width}x${height}) exceed maximum ${ASSET_LIMITS.maxTextureDimension}px limit.`,
      };
    }
    return {ok: true, format: 'webp', mimeType: 'image/webp', ext: 'webp', width, height, hasAlpha};
  }

  return {
    ok: false,
    error: 'Invalid image binary signature. Only genuine PNG, JPEG, and WebP files are accepted.',
  };
}

interface GltfJsonShape {
  asset?: {version?: string};
  meshes?: unknown[];
  skins?: Array<{joints?: number[]}>;
  materials?: Array<{name?: string}>;
  animations?: Array<{name?: string}>;
  buffers?: Array<{uri?: string; byteLength?: number}>;
  images?: Array<{uri?: string; mimeType?: string; bufferView?: number; name?: string}>;
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

function isDangerousUri(uri: string): boolean {
  const trimmed = uri.trim();
  if (/^(https?|ftp|file|javascript|vbscript):/i.test(trimmed)) return true;
  if (trimmed.startsWith('//')) return true;
  if (trimmed.includes('..') || trimmed.includes('\0')) return true;
  return false;
}

export function validateGlbBuffer(buffer: Buffer): {
  ok: boolean;
  report: AssetValidationReport;
  details: string;
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const report: AssetValidationReport = {
    format: 'glb',
    meshCount: 0,
    skinnedMeshCount: 0,
    boneCount: 0,
    materialCount: 0,
    animationNames: [],
    textureRefs: [],
    bufferRefs: [],
    extensionsUsed: [],
    extensionsRequired: [],
    warnings,
    errors,
  };

  if (!buffer || buffer.length < 12) {
    errors.push(`GLB payload too short (${buffer?.length ?? 0} bytes; minimum 12 bytes).`);
    return {ok: false, report, details: errors[0]};
  }

  const magic = buffer.readUInt32LE(0);
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);

  if (magic !== 0x46546c67) {
    errors.push(`Invalid GLB magic header (0x${magic.toString(16)}; expected 0x46546c67 "glTF").`);
    return {ok: false, report, details: errors[0]};
  }
  if (version !== 2) {
    errors.push(`Unsupported GLB version ${version} (expected version 2).`);
    return {ok: false, report, details: errors[0]};
  }
  if (declaredLength !== buffer.length) {
    if (declaredLength > buffer.length) {
      errors.push(`GLB file is truncated (${buffer.length} bytes on disk, header declares ${declaredLength}).`);
    } else {
      warnings.push(`GLB has ${buffer.length - declaredLength} trailing bytes beyond declared header length.`);
    }
  }
  if (errors.length > 0) {
    return {ok: false, report, details: errors.join(' ')};
  }

  if (buffer.length < 20) {
    errors.push('GLB is missing its primary JSON chunk header.');
    return {ok: false, report, details: errors[0]};
  }

  const jsonChunkLen = buffer.readUInt32LE(12);
  const jsonChunkType = buffer.readUInt32LE(16);
  if (jsonChunkType !== 0x4e4f534a) {
    errors.push(`First GLB chunk is not JSON (type 0x${jsonChunkType.toString(16)}).`);
    return {ok: false, report, details: errors[0]};
  }
  if (20 + jsonChunkLen > buffer.length) {
    errors.push(`GLB JSON chunk overflows file bounds (${20 + jsonChunkLen} > ${buffer.length}).`);
    return {ok: false, report, details: errors[0]};
  }

  let gltf: GltfJsonShape;
  try {
    const jsonText = buffer.subarray(20, 20 + jsonChunkLen).toString('utf8');
    gltf = JSON.parse(jsonText) as GltfJsonShape;
  } catch (err) {
    errors.push(`GLB JSON chunk failed to parse: ${err instanceof Error ? err.message : String(err)}`);
    return {ok: false, report, details: errors[0]};
  }

  return populateGltfReport(gltf, report, 'glb', new Map());
}

export function validateGltfJsonBuffer(
  buffer: Buffer,
  companionMap: Map<string, {buffer: Buffer; mimeType: string; sizeBytes: number; safeName: string}>,
): {
  ok: boolean;
  report: AssetValidationReport;
  details: string;
} {
  const errors: string[] = [];
  const report: AssetValidationReport = {
    format: 'gltf',
    meshCount: 0,
    skinnedMeshCount: 0,
    boneCount: 0,
    materialCount: 0,
    animationNames: [],
    textureRefs: [],
    bufferRefs: [],
    extensionsUsed: [],
    extensionsRequired: [],
    warnings: [],
    errors,
  };

  if (!buffer || buffer.length === 0) {
    errors.push('GLTF JSON file is empty.');
    return {ok: false, report, details: errors[0]};
  }

  let gltf: GltfJsonShape;
  try {
    gltf = JSON.parse(buffer.toString('utf8')) as GltfJsonShape;
  } catch (err) {
    errors.push(`Invalid GLTF JSON syntax: ${err instanceof Error ? err.message : String(err)}`);
    return {ok: false, report, details: errors[0]};
  }

  if (!gltf || typeof gltf !== 'object' || Array.isArray(gltf)) {
    errors.push('GLTF root must be a JSON object.');
    return {ok: false, report, details: errors[0]};
  }
  if (!gltf.asset || gltf.asset.version !== '2.0') {
    errors.push(`Unsupported GLTF asset.version "${gltf.asset?.version ?? 'missing'}" (expected "2.0").`);
    return {ok: false, report, details: errors[0]};
  }

  return populateGltfReport(gltf, report, 'gltf', companionMap);
}

function findCompanion(
  companionMap: Map<string, {buffer: Buffer; mimeType: string; sizeBytes: number; safeName: string}>,
  uri: string,
) {
  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    // keep raw
  }
  const normalized = sanitizeRelativeSubpath(decoded);
  if (normalized && companionMap.has(normalized.toLowerCase())) {
    return companionMap.get(normalized.toLowerCase())!;
  }
  const base = path.posix.basename(decoded.replace(/\\/g, '/')).toLowerCase();
  if (companionMap.has(base)) {
    return companionMap.get(base)!;
  }
  return null;
}

function populateGltfReport(
  gltf: GltfJsonShape,
  report: AssetValidationReport,
  format: 'glb' | 'gltf',
  companionMap: Map<string, {buffer: Buffer; mimeType: string; sizeBytes: number; safeName: string}>,
): {
  ok: boolean;
  report: AssetValidationReport;
  details: string;
} {
  const errors = report.errors || (report.errors = []);
  const warnings = report.warnings || (report.warnings = []);
  const meshCount = Array.isArray(gltf.meshes) ? gltf.meshes.length : 0;
  const skins = Array.isArray(gltf.skins) ? gltf.skins : [];
  const boneSet = new Set<number>();
  for (const skin of skins) {
    if (Array.isArray(skin.joints)) {
      skin.joints.forEach((j) => boneSet.add(j));
    }
  }
  const animationNames = Array.isArray(gltf.animations)
    ? gltf.animations.map((a, idx) => (a.name && a.name.trim() ? a.name.trim() : `animation_${idx}`))
    : [];
  const materials = Array.isArray(gltf.materials) ? gltf.materials : [];
  const extensionsUsed = Array.isArray(gltf.extensionsUsed) ? gltf.extensionsUsed : [];
  const extensionsRequired = Array.isArray(gltf.extensionsRequired) ? gltf.extensionsRequired : [];

  report.format = format;
  report.meshCount = meshCount;
  report.skinnedMeshCount = skins.length;
  report.boneCount = boneSet.size;
  report.materialCount = materials.length;
  report.animationNames = animationNames;
  report.extensionsUsed = extensionsUsed;
  report.extensionsRequired = extensionsRequired;

  if (meshCount === 0) {
    errors.push(`Parsed ${format.toUpperCase()} contains zero meshes.`);
  }

  const bufferRefs: NonNullable<AssetValidationReport['bufferRefs']> = [];
  for (const buf of gltf.buffers || []) {
    if (!buf.uri) {
      bufferRefs.push({uri: '(embedded binary chunk)', embedded: true, present: true, sizeBytes: buf.byteLength});
      continue;
    }
    if (buf.uri.startsWith('data:')) {
      bufferRefs.push({uri: 'data:...', embedded: true, present: true, sizeBytes: buf.byteLength});
      continue;
    }
    if (isDangerousUri(buf.uri)) {
      errors.push(`Disallowed external buffer URI "${buf.uri}". Upload local companion .bin files instead.`);
      bufferRefs.push({uri: buf.uri, embedded: false, present: false});
      continue;
    }
    const found = findCompanion(companionMap, buf.uri);
    if (found) {
      bufferRefs.push({uri: buf.uri, embedded: false, present: true, sizeBytes: found.sizeBytes});
    } else {
      errors.push(`Missing referenced external buffer "${buf.uri}". Include it alongside the .gltf upload.`);
      bufferRefs.push({uri: buf.uri, embedded: false, present: false});
    }
  }
  report.bufferRefs = bufferRefs;

  const textureRefs: AssetTextureRef[] = [];
  for (const img of gltf.images || []) {
    if (typeof img.bufferView === 'number' && !img.uri) {
      textureRefs.push({
        uri: img.name || `embedded_texture_${img.bufferView}`,
        mimeType: img.mimeType,
        embedded: true,
        present: true,
      });
      continue;
    }
    if (!img.uri) continue;
    if (img.uri.startsWith('data:')) {
      textureRefs.push({
        uri: img.name || 'data-uri-texture',
        mimeType: img.mimeType,
        embedded: true,
        present: true,
      });
      continue;
    }
    if (isDangerousUri(img.uri)) {
      errors.push(`Disallowed external texture URI "${img.uri}". Upload PNG/JPEG/WebP textures in the bundle.`);
      textureRefs.push({uri: img.uri, mimeType: img.mimeType, embedded: false, present: false});
      continue;
    }
    const found = findCompanion(companionMap, img.uri);
    if (found) {
      textureRefs.push({
        uri: img.uri,
        mimeType: found.mimeType,
        sizeBytes: found.sizeBytes,
        embedded: false,
        present: true,
      });
    } else {
      errors.push(`Missing referenced texture "${img.uri}". Include this image alongside the .gltf upload.`);
      textureRefs.push({uri: img.uri, mimeType: img.mimeType, embedded: false, present: false});
    }
  }
  report.textureRefs = textureRefs;

  if (extensionsRequired.includes('KHR_draco_mesh_compression')) {
    warnings.push('Uses Draco compression; ensure client decoder access is available.');
  }

  const ok = errors.length === 0;
  const details = ok
    ? `Valid ${format.toUpperCase()}: ${meshCount} mesh(es), ${boneSet.size} bone(s), ${materials.length} material(s), ${animationNames.length} animation(s), ${textureRefs.length} texture(s).`
    : errors.join(' ');
  return {ok, report, details};
}

function loadManifestUnsafe(): AssetManifestEntry[] {
  ensureStorageDirs();
  if (!fs.existsSync(MANIFEST_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as {entries?: AssetManifestEntry[]};
    return Array.isArray(raw.entries) ? raw.entries : [];
  } catch {
    return [];
  }
}

function saveManifestUnsafe(entries: AssetManifestEntry[]): void {
  ensureStorageDirs();
  atomicWriteFile(MANIFEST_PATH, JSON.stringify({version: 1, updatedAt: new Date().toISOString(), entries}, null, 2));
}

export function listCustomAssets(ownerId?: string): AssetManifestEntry[] {
  const all = loadManifestUnsafe();
  return all.filter((entry) => {
    if (!ownerId) return false;
    return entry.ownerId === ownerId;
  });
}

export function findCustomAssetById(assetId: string): AssetManifestEntry | null {
  if (!isSafeAssetId(assetId)) return null;
  const all = loadManifestUnsafe();
  return all.find((entry) => entry.assetId === assetId) ?? null;
}

export function getCustomAssetFilePath(
  kind: 'model' | 'image',
  assetId: string,
  filename: string,
): {filePath: string; entry: AssetManifestEntry} | null {
  if (!isSafeAssetId(assetId)) return null;
  const safeSubpath = sanitizeRelativeSubpath(filename);
  if (!safeSubpath) return null;
  const entry = findCustomAssetById(assetId);
  if (!entry || entry.kind !== kind) return null;

  try {
    if (kind === 'image') {
      const target = resolveConfinedPath(IMAGES_DIR, safeSubpath);
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        return {filePath: target, entry};
      }
      return null;
    }
    const modelDir = resolveConfinedPath(MODELS_DIR, assetId);
    const target = resolveConfinedPath(modelDir, safeSubpath);
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      return {filePath: target, entry};
    }
    return null;
  } catch {
    return null;
  }
}

export function storeUploadedModelBundle(params: {
  ownerId: string;
  characterId: string;
  files: Array<{originalname: string; mimetype: string; buffer: Buffer}>;
  relativePaths?: string[];
}): {ok: true; entry: AssetManifestEntry; deduplicated: boolean} | {ok: false; status: number; error: string; report?: AssetValidationReport} {
  ensureStorageDirs();
  const {ownerId, characterId, files, relativePaths = []} = params;
  if (!isSafeHeroId(characterId)) {
    return {ok: false, status: 400, error: 'Invalid character ID format.'};
  }
  if (!files.length) {
    return {ok: false, status: 400, error: 'No 3D model files received. Upload a .glb or .gltf file.'};
  }

  // Reject dangerous extensions right away
  for (const f of files) {
    if (DANGEROUS_EXT_RE.test(f.originalname)) {
      return {ok: false, status: 400, error: `Disallowed file type "${sanitizeUploadFilename(f.originalname)}".`};
    }
    if (!f.buffer || f.buffer.length === 0) {
      return {ok: false, status: 400, error: `File "${sanitizeUploadFilename(f.originalname)}" is empty.`};
    }
    if (f.buffer.length > ASSET_LIMITS.maxModelBytes) {
      return {
        ok: false,
        status: 413,
        error: `File "${sanitizeUploadFilename(f.originalname)}" exceeds ${Math.round(ASSET_LIMITS.maxModelBytes / (1024 * 1024))} MB limit.`,
      };
    }
  }

  const primaryCandidates = files.filter((f) => /\.(glb|gltf)$/i.test(f.originalname));
  if (primaryCandidates.length !== 1) {
    return {
      ok: false,
      status: 400,
      error:
        primaryCandidates.length === 0
          ? 'Include exactly one .glb or .gltf model file.'
          : 'Upload only one primary .glb or .gltf model file per request.',
    };
  }

  const primaryIdx = files.indexOf(primaryCandidates[0]);
  const primary = primaryCandidates[0];
  const primaryExt = path.extname(primary.originalname).toLowerCase() === '.gltf' ? 'gltf' : 'glb';
  const primarySafeName = sanitizeUploadFilename(primary.originalname, `model.${primaryExt}`);

  // Build companion map for .gltf external .bin & textures
  const companionMap = new Map<
    string,
    {buffer: Buffer; mimeType: string; sizeBytes: number; safeName: string; relPath: string}
  >();
  const companionList: Array<{buffer: Buffer; mimeType: string; sizeBytes: number; safeName: string; relPath: string}> = [];

  for (let i = 0; i < files.length; i += 1) {
    if (i === primaryIdx) continue;
    const f = files[i];
    if (!SAFE_COMPANION_EXT_RE.test(f.originalname)) {
      return {
        ok: false,
        status: 400,
        error: `Unsupported companion file "${sanitizeUploadFilename(f.originalname)}". Allowed: .bin, .png, .jpg, .jpeg, .webp.`,
      };
    }
    const rawRel = relativePaths[i] || f.originalname;
    const relPath = sanitizeRelativeSubpath(rawRel) || sanitizeUploadFilename(f.originalname, 'companion.bin');
    let mimeType = getMimeTypeForFilename(relPath);
    if (/\.(png|jpe?g|webp)$/i.test(relPath)) {
      const imgCheck = parseImageMetadata(f.buffer, relPath);
      if (!imgCheck.ok) {
        return {ok: false, status: 400, error: `Texture "${relPath}": ${imgCheck.error}`};
      }
      mimeType = imgCheck.mimeType;
    }
    const item = {
      buffer: f.buffer,
      mimeType,
      sizeBytes: f.buffer.length,
      safeName: sanitizeUploadFilename(f.originalname, 'companion.bin'),
      relPath,
    };
    companionList.push(item);
    companionMap.set(relPath.toLowerCase(), item);
    companionMap.set(item.safeName.toLowerCase(), item);
  }

  // Validate primary model structure & integrity
  const validation =
    primaryExt === 'glb' ? validateGlbBuffer(primary.buffer) : validateGltfJsonBuffer(primary.buffer, companionMap);

  if (!validation.ok) {
    return {
      ok: false,
      status: 400,
      error: validation.details,
      report: validation.report,
    };
  }

  // Compute deterministic bundle SHA-256 for deduplication
  const hash = crypto.createHash('sha256');
  hash.update(primary.buffer);
  for (const c of [...companionList].sort((a, b) => a.relPath.localeCompare(b.relPath))) {
    hash.update(c.relPath);
    hash.update(c.buffer);
  }
  const bundleHash = hash.digest('hex');

  const existingEntries = loadManifestUnsafe();
  const duplicate = existingEntries.find(
    (e) => e.ownerId === ownerId && e.kind === 'model' && e.characterId === characterId && e.sha256 === bundleHash,
  );
  if (duplicate) {
    const existingPath = getCustomAssetFilePath('model', duplicate.assetId, path.posix.basename(duplicate.modelUrl || ''));
    if (existingPath) {
      return {ok: true, entry: duplicate, deduplicated: true};
    }
  }

  const assetId = `mdl_${crypto.randomBytes(8).toString('hex')}`;
  const modelDir = resolveConfinedPath(MODELS_DIR, assetId);
  fs.mkdirSync(modelDir, {recursive: true});

  const savedCompanions: Array<{name: string; url: string; mimeType: string; sizeBytes: number}> = [];
  let totalBytes = 0;

  try {
    // Write companion files first so relative paths match .gltf URIs
    for (const c of companionList) {
      const target = resolveConfinedPath(modelDir, c.relPath);
      const written = atomicWriteFile(target, c.buffer);
      totalBytes += written;
      savedCompanions.push({
        name: c.relPath,
        url: `/api/assets/files/model/${assetId}/${c.relPath}`,
        mimeType: c.mimeType,
        sizeBytes: written,
      });
    }

    const primaryTarget = resolveConfinedPath(modelDir, primarySafeName);
    const writtenPrimary = atomicWriteFile(primaryTarget, primary.buffer);
    totalBytes += writtenPrimary;
  } catch (err) {
    try {
      fs.rmSync(modelDir, {recursive: true, force: true});
    } catch {
      // ignore cleanup
    }
    return {
      ok: false,
      status: 500,
      error: `Failed to persist 3D model on server: ${err instanceof Error ? err.message : 'write error'}.`,
    };
  }

  const modelUrl = `/api/assets/files/model/${assetId}/${primarySafeName}`;
  const now = new Date().toISOString();
  const entry: AssetManifestEntry = {
    assetId,
    characterId,
    kind: 'model',
    format: primaryExt,
    source: 'custom',
    originalFileName: primarySafeName,
    mimeType: primaryExt === 'glb' ? 'model/gltf-binary' : 'model/gltf+json',
    sizeBytes: totalBytes,
    sha256: bundleHash,
    modelUrl,
    publicUrl: modelUrl,
    textureRefs: (validation.report.textureRefs || []).map((t) => t.uri),
    animationRefs: validation.report.animationNames || [],
    companionFiles: savedCompanions,
    uploadStatus: 'ready',
    validationStatus: 'valid',
    validationDetails: validation.details,
    validationReport: validation.report,
    ownerId,
    createdAt: now,
    updatedAt: now,
  };

  // Replace previous custom model reference for the same owner+characterId only in manifest
  // (keep older binary files untouched on disk unless explicitly deleted via DELETE endpoint)
  const nextEntries = [
    entry,
    ...existingEntries.filter((e) => !(e.ownerId === ownerId && e.kind === 'model' && e.characterId === characterId && e.assetId === assetId)),
  ];
  saveManifestUnsafe(nextEntries);

  return {ok: true, entry, deduplicated: false};
}

export function storeUploadedImage(params: {
  ownerId: string;
  characterId: string;
  file: {originalname: string; mimetype: string; buffer: Buffer};
}): {ok: true; entry: AssetManifestEntry; deduplicated: boolean} | {ok: false; status: number; error: string} {
  ensureStorageDirs();
  const {ownerId, characterId, file} = params;
  if (!isSafeHeroId(characterId)) {
    return {ok: false, status: 400, error: 'Invalid character ID format.'};
  }
  if (!file || !file.buffer || file.buffer.length === 0) {
    return {ok: false, status: 400, error: 'No image file received. Upload PNG, JPEG, or WebP.'};
  }
  if (file.buffer.length > ASSET_LIMITS.maxImageBytes) {
    return {
      ok: false,
      status: 413,
      error: `Image exceeds ${Math.round(ASSET_LIMITS.maxImageBytes / (1024 * 1024))} MB limit.`,
    };
  }

  const parsed = parseImageMetadata(file.buffer, file.originalname);
  if (!parsed.ok) {
    return {ok: false, status: 400, error: parsed.error};
  }

  const hash = sha256Hex(file.buffer);
  const existingEntries = loadManifestUnsafe();
  const duplicate = existingEntries.find(
    (e) => e.ownerId === ownerId && e.kind === 'image' && e.characterId === characterId && e.sha256 === hash,
  );
  if (duplicate) {
    const fileName = path.posix.basename(duplicate.publicUrl || '');
    if (fileName && getCustomAssetFilePath('image', duplicate.assetId, fileName)) {
      return {ok: true, entry: duplicate, deduplicated: true};
    }
  }

  const assetId = `img_${crypto.randomBytes(8).toString('hex')}`;
  const storedName = `${assetId}.${parsed.ext}`;
  const target = resolveConfinedPath(IMAGES_DIR, storedName);
  let written = 0;
  try {
    written = atomicWriteFile(target, file.buffer);
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error: `Failed to persist image on server: ${err instanceof Error ? err.message : 'write error'}.`,
    };
  }

  const publicUrl = `/api/assets/files/image/${assetId}/${storedName}`;
  const safeOriginal = sanitizeUploadFilename(file.originalname, `image.${parsed.ext}`);
  const now = new Date().toISOString();
  const entry: AssetManifestEntry = {
    assetId,
    characterId,
    kind: 'image',
    format: parsed.format,
    source: 'custom',
    originalFileName: safeOriginal,
    mimeType: parsed.mimeType,
    sizeBytes: written,
    sha256: hash,
    previewImageUrl: publicUrl,
    publicUrl,
    textureRefs: [],
    animationRefs: [],
    uploadStatus: 'ready',
    validationStatus: 'valid',
    validationDetails: `Valid ${parsed.format.toUpperCase()} (${parsed.width}x${parsed.height}${parsed.hasAlpha ? ', alpha transparency preserved' : ''}).`,
    validationReport: {
      format: parsed.format,
      width: parsed.width,
      height: parsed.height,
      hasAlpha: parsed.hasAlpha,
      warnings: [],
      errors: [],
    },
    ownerId,
    createdAt: now,
    updatedAt: now,
  };

  saveManifestUnsafe([entry, ...existingEntries]);
  return {ok: true, entry, deduplicated: false};
}

export function deleteCustomAsset(ownerId: string, assetId: string): {ok: true} | {ok: false; status: number; error: string} {
  if (!isSafeAssetId(assetId)) {
    return {ok: false, status: 400, error: 'Invalid asset ID.'};
  }
  const all = loadManifestUnsafe();
  const target = all.find((e) => e.assetId === assetId);
  if (!target) {
    return {ok: false, status: 404, error: 'Custom asset not found.'};
  }
  if (target.ownerId !== ownerId) {
    return {ok: false, status: 403, error: 'You do not have permission to delete this asset.'};
  }

  try {
    if (target.kind === 'model') {
      const dir = resolveConfinedPath(MODELS_DIR, assetId);
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, {recursive: true, force: true});
      }
    } else {
      const fileName = path.posix.basename(target.publicUrl || '');
      if (fileName) {
        const imgPath = resolveConfinedPath(IMAGES_DIR, fileName);
        if (fs.existsSync(imgPath)) fs.unlinkSync(imgPath);
      }
    }
  } catch {
    return {ok: false, status: 500, error: 'Could not delete asset files from server storage.'};
  }

  saveManifestUnsafe(all.filter((e) => e.assetId !== assetId));
  return {ok: true};
}

export function buildAssetManifestResponse(ownerId?: string): AssetManifestResponse {
  const customAssets = ownerId ? listCustomAssets(ownerId) : [];

  const builtinHeroes: BuiltinHeroAssetStatus[] = Object.entries(BUILTIN_HERO_MODEL_PATHS).map(
    ([characterId, relModelPath]) => {
      const modelUrl = `/${relModelPath}`;
      const diskFile = resolveStaticAssetFile(relModelPath);

      let modelStatus: BuiltinHeroAssetStatus['modelStatus'] = 'missing';
      let modelValidationStatus: BuiltinHeroAssetStatus['modelValidationStatus'] = 'pending';
      let modelSizeBytes = 0;
      let modelDetails = `Missing on server disk (${modelUrl}).`;
      let animations: string[] = [];

      if (diskFile) {
        try {
          const stat = fs.statSync(diskFile);
          modelSizeBytes = stat.size;
          const buf = fs.readFileSync(diskFile);
          const check = validateGlbBuffer(buf);
          if (check.ok) {
            modelStatus = 'ready';
            modelValidationStatus = 'valid';
            modelDetails = check.details;
            animations = check.report.animationNames || [];
          } else {
            modelStatus = 'error';
            modelValidationStatus = 'invalid';
            modelDetails = check.details;
          }
        } catch (err) {
          modelStatus = 'error';
          modelValidationStatus = 'invalid';
          modelDetails = `Could not inspect file on server: ${err instanceof Error ? err.message : 'read error'}`;
        }
      }

      const previewPath = `assets/characters/${characterId}-front.png`;
      const cardPath = `assets/characters/${characterId}-card.png`;
      const artPath = `assets/characters/${characterId}-art.png`;

      const latestCustomModel =
        customAssets.find((a) => a.kind === 'model' && a.characterId === characterId) || null;
      const latestCustomImage =
        customAssets.find((a) => a.kind === 'image' && a.characterId === characterId) || null;

      return {
        characterId,
        modelPath: modelUrl,
        modelUrl,
        modelStatus,
        modelValidationStatus,
        modelSizeBytes,
        modelDetails,
        animations,
        previewImagePath: `/${previewPath}`,
        previewImageStatus: resolveStaticAssetFile(previewPath) ? 'ready' : 'missing',
        cardImagePath: `/${cardPath}`,
        cardImageStatus: resolveStaticAssetFile(cardPath) ? 'ready' : 'missing',
        artImagePath: `/${artPath}`,
        artImageStatus: resolveStaticAssetFile(artPath) ? 'ready' : 'missing',
        customModel: latestCustomModel,
        customImage: latestCustomImage,
      };
    },
  );

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    limits: {...ASSET_LIMITS},
    builtinHeroes,
    customAssets,
  };
}
