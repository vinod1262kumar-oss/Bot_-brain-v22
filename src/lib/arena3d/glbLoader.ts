/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {enhanceGlbCharacterMaterials} from '@/src/lib/arena3d/pbrMaterials';

export interface WeaponSocketConfig {
  boneNames: string[];
  localPos: [number, number, number];
  localRot: [number, number, number];
  scale: number;
  kind: 'gada' | 'bow' | 'quiver' | 'chakra' | 'sword' | 'trident';
}

export interface CharacterGlbConfig {
  heroId: string;
  glbPath: string;
  scaleFactor: number;
  rotationY: number; // Radian offset applied around character centerline
  positionOffset?: [number, number, number];
  localCenterOffset?: [number, number, number]; // Applied before rotation & scale to center hips at X=0, Z=0
  autoGround?: boolean; // Shifts model inside pivot so rest min.y sits flush at y = 0
  autoNormalizeBounds?: boolean; // Non-destructively scales arbitrary uploaded models to ~2.0m height and centers X/Z
  format?: 'glb' | 'gltf';
  isCustomUpload?: boolean;
  requiredGlb?: boolean; // True when hero must never degrade into a primitive sphere/capsule silhouette
  suppressFallbackWeapon?: boolean; // Never attach primitive fallback weapon when weapon is baked into mesh
  gadaRigidRepair?: boolean; // Non-destructive runtime re-weight of verified Bhima Gada vertices to mixamorig:RightHand
  chunkedRangeFetch?: boolean; // Fetch via 8 MiB HTTP Range chunks to avoid 32 MiB proxy response limits
  secondaryBones?: string[];
  weaponSockets?: {
    rightHand?: WeaponSocketConfig;
    leftHand?: WeaponSocketConfig;
    back?: WeaponSocketConfig;
  };
  clipMapping: {
    idle?: string;
    walk?: string;
    run?: string;
    intro?: string;
    bow_aim?: string;
    attack_basic?: string;
    attack_super?: string;
    superpower_1?: string;
    superpower_2?: string;
    superpower_3?: string;
    jump?: string;
    landing?: string;
    defend?: string;
    hit?: string;
    victory?: string;
    defeat?: string;
  };
}

const DEFAULT_CLIP_MAPPING: CharacterGlbConfig['clipMapping'] = {
  idle: 'idle',
  walk: 'walk',
  run: 'run',
  intro: 'intro',
  bow_aim: 'bow_aim',
  attack_basic: 'attack_basic',
  attack_super: 'attack_super',
  superpower_1: 'superpower_1',
  superpower_2: 'superpower_2',
  superpower_3: 'superpower_3',
  jump: 'jump',
  landing: 'landing',
  defend: 'defend',
  hit: 'hit',
  victory: 'victory',
  defeat: 'defeat',
};

export const ONE_SHOT_ANIM_STATES = new Set([
  'intro',
  'attack_basic',
  'attack_super',
  'superpower_1',
  'superpower_2',
  'superpower_3',
  'jump',
  'landing',
  'hit',
  'defeat',
]);

export const REQUIRED_ANIMATION_STATES = [
  'idle',
  'walk',
  'run',
  'intro',
  'attack_basic',
  'attack_super',
  'superpower_1',
  'superpower_2',
  'jump',
  'defend',
  'hit',
  'victory',
  'defeat',
] as const;

const RIGHT_HAND_BONES = [
  'Hand_R_Weapon',
  'mixamorig:RightHand',
  'mixamorigRightHand',
  'RightHand',
  'Hand_R',
  'hand_r',
];
const LEFT_HAND_BONES = [
  'Hand_L_Weapon',
  'mixamorig:LeftHand',
  'mixamorigLeftHand',
  'LeftHand',
  'Hand_L',
  'hand_l',
];
const BACK_SOCKET_BONES = [
  'Back_Quiver',
  'mixamorig:Spine2',
  'mixamorigSpine2',
  'Spine2',
  'Chest',
  'Spine1',
  'torso',
];

export const CHARACTER_GLB_MANIFEST: Record<string, CharacterGlbConfig> = {
  'shri-ram': {
    heroId: 'shri-ram',
    glbPath: '/assets/models/heroes/shri-ram.glb',
    scaleFactor: 1.0,
    rotationY: 0,
    autoGround: true,
    requiredGlb: true,
    suppressFallbackWeapon: true, // Kodanda_Bow & Kodanda_Arrow are baked in shri-ram.glb
    chunkedRangeFetch: false, // 5.82 MiB mobile-optimized GLB loads cleanly in a single binary fetch
    secondaryBones: ['Hair', 'Uttariya', 'Dhoti'],
    weaponSockets: {
      leftHand: {
        boneNames: LEFT_HAND_BONES,
        localPos: [0.02, 0.04, 0.03],
        localRot: [0, 0, 0],
        scale: 1.0,
        kind: 'bow',
      },
      back: {
        boneNames: BACK_SOCKET_BONES,
        localPos: [-0.15, 0.14, -0.14],
        localRot: [0, 0, -0.35],
        scale: 1.0,
        kind: 'quiver',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  'shri-krishna': {
    heroId: 'shri-krishna',
    glbPath: '/assets/models/heroes/shri-krishna.glb',
    scaleFactor: 1.0,
    rotationY: 0,
    secondaryBones: ['Hair', 'PeacockFeather', 'Pitambari', 'Uttariya'],
    weaponSockets: {
      rightHand: {
        boneNames: RIGHT_HAND_BONES,
        localPos: [0, 0.06, 0.12],
        localRot: [0, 0, 0],
        scale: 1.0,
        kind: 'chakra',
      },
      back: {
        boneNames: BACK_SOCKET_BONES,
        localPos: [0.14, 0.1, -0.16],
        localRot: [0, 0, -0.32],
        scale: 0.95,
        kind: 'quiver',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  hanuman: {
    heroId: 'hanuman',
    glbPath: '/assets/models/heroes/hanuman.glb',
    scaleFactor: 1.05,
    rotationY: 0,
    secondaryBones: ['Tail', 'Hair', 'Dhoti'],
    weaponSockets: {
      rightHand: {
        boneNames: RIGHT_HAND_BONES,
        localPos: [0, 0.03, 0.05],
        localRot: [Math.PI * 0.42, 0, 0],
        scale: 1.05,
        kind: 'gada',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  lakshmana: {
    heroId: 'lakshmana',
    glbPath: '/assets/models/heroes/lakshmana.glb',
    scaleFactor: 0.98,
    rotationY: 0,
    secondaryBones: ['Hair', 'Dhoti'],
    weaponSockets: {
      leftHand: {
        boneNames: LEFT_HAND_BONES,
        localPos: [0.02, 0.04, 0.03],
        localRot: [0, 0, 0],
        scale: 0.98,
        kind: 'bow',
      },
      back: {
        boneNames: BACK_SOCKET_BONES,
        localPos: [0.15, 0.11, -0.17],
        localRot: [0, 0, -0.35],
        scale: 0.98,
        kind: 'quiver',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  arjuna: {
    heroId: 'arjuna',
    glbPath: '/assets/models/heroes/arjuna.glb',
    scaleFactor: 1.0,
    rotationY: 0,
    secondaryBones: ['Hair', 'Sash', 'Dhoti'],
    weaponSockets: {
      leftHand: {
        boneNames: LEFT_HAND_BONES,
        localPos: [0.02, 0.04, 0.03],
        localRot: [0, 0, 0],
        scale: 1.02,
        kind: 'bow',
      },
      back: {
        boneNames: BACK_SOCKET_BONES,
        localPos: [0.16, 0.12, -0.18],
        localRot: [0, 0, -0.35],
        scale: 1.0,
        kind: 'quiver',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  bhima: {
    heroId: 'bhima',
    glbPath: '/assets/characters/bhima.glb',
    scaleFactor: 2.02, // Raw GLB height is 0.9901m -> ~2.00m hero stature
    rotationY: (55 * Math.PI) / 180, // Corrects raw -54.4° rest / -52.9° run / -59.8° walk yaw toward +Z
    localCenterOffset: [-0.185, 0, 0.02], // Centers mixamorig:Hips (0.178..0.21, y, -0.02) over target ring
    autoGround: true,
    requiredGlb: false, // Uses our custom-designed sculpted 3D Bhim G unless a custom GLB is uploaded
    suppressFallbackWeapon: true, // Gada is baked inside output_unwrapped; never add duplicate primitive mace
    gadaRigidRepair: true, // Non-destructive runtime rigid re-weight to mixamorig:RightHand
    chunkedRangeFetch: true, // Original bhima.glb is 32.82 MiB (> 32 MiB HTTP/1.1 proxy cap)
    secondaryBones: ['Bone_013', 'Bone_016', 'Bone_019', 'Bone_022', 'Bone_025'],
    weaponSockets: {
      rightHand: {
        boneNames: ['mixamorig:RightHand', 'mixamorigRightHand'],
        localPos: [0, 0.03, 0],
        localRot: [0, 0, 0],
        scale: 1.0,
        kind: 'gada',
      },
    },
    clipMapping: {
      // Only genuinely imported clips present in public/assets/characters/bhima.glb
      walk: 'Walking',
      run: 'Running',
    },
  },
  karna: {
    heroId: 'karna',
    glbPath: '/assets/models/heroes/karna.glb',
    scaleFactor: 1.02,
    rotationY: 0,
    secondaryBones: ['Cape', 'Hair', 'Dhoti'],
    weaponSockets: {
      leftHand: {
        boneNames: LEFT_HAND_BONES,
        localPos: [0.02, 0.04, 0.03],
        localRot: [0, 0, 0],
        scale: 1.02,
        kind: 'bow',
      },
      back: {
        boneNames: BACK_SOCKET_BONES,
        localPos: [0.16, 0.12, -0.18],
        localRot: [0, 0, -0.35],
        scale: 1.0,
        kind: 'quiver',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  bhishma: {
    heroId: 'bhishma',
    glbPath: '/assets/models/heroes/bhishma.glb',
    scaleFactor: 1.04,
    rotationY: 0,
    secondaryBones: ['Cape', 'Hair', 'Beard'],
    weaponSockets: {
      leftHand: {
        boneNames: LEFT_HAND_BONES,
        localPos: [0.02, 0.04, 0.03],
        localRot: [0, 0, 0],
        scale: 1.04,
        kind: 'bow',
      },
      back: {
        boneNames: BACK_SOCKET_BONES,
        localPos: [0.16, 0.12, -0.18],
        localRot: [0, 0, -0.35],
        scale: 1.0,
        kind: 'quiver',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  ghatotkacha: {
    heroId: 'ghatotkacha',
    glbPath: '/assets/models/heroes/ghatotkacha.glb',
    scaleFactor: 1.16,
    rotationY: 0,
    secondaryBones: ['Cape', 'Hair', 'Dhoti'],
    weaponSockets: {
      rightHand: {
        boneNames: RIGHT_HAND_BONES,
        localPos: [0, 0.03, 0.05],
        localRot: [Math.PI * 0.42, 0, 0],
        scale: 1.08,
        kind: 'gada',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
  ravana: {
    heroId: 'ravana',
    glbPath: '/assets/models/heroes/ravana.glb',
    scaleFactor: 1.08,
    rotationY: 0,
    secondaryBones: ['Cape', 'Hair', 'Robes'],
    weaponSockets: {
      rightHand: {
        boneNames: RIGHT_HAND_BONES,
        localPos: [0, 0.04, 0.06],
        localRot: [Math.PI * 0.42, 0, 0],
        scale: 1.05,
        kind: 'sword',
      },
    },
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  },
};

export interface GadaRepairResult {
  applied: boolean;
  reweightedCrossVerts: number;
  reweightedSeamVerts: number;
  totalReweightedVerts: number;
  targetBoneName: string;
  reason?: string;
}

export interface CachedGlbEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  gadaRepair?: GadaRepairResult;
  textureMaxDim?: number;
}

export interface GlbLoadFailure {
  stage: string;
  detail: string;
  path?: string;
  missing: boolean;
  failedAtMs: number;
}

const glbCache = new Map<string, CachedGlbEntry>();
const glbLoadPromises = new Map<string, Promise<CachedGlbEntry | null>>();
const glbFailureCache = new Map<string, GlbLoadFailure>();
const customGlbOverrides = new Map<string, CharacterGlbConfig>();

export function getEffectiveHeroGlbConfig(heroId: string): CharacterGlbConfig | undefined {
  return customGlbOverrides.get(heroId) ?? CHARACTER_GLB_MANIFEST[heroId];
}

export function setCustomHeroAssetOverride(
  heroId: string,
  opts: {modelUrl: string; format: 'glb' | 'gltf'; originalFileName?: string},
): void {
  const base = CHARACTER_GLB_MANIFEST[heroId];
  const cfg: CharacterGlbConfig = {
    heroId,
    glbPath: opts.modelUrl,
    scaleFactor: 1.0,
    rotationY: 0,
    autoGround: true,
    autoNormalizeBounds: true,
    format: opts.format,
    isCustomUpload: true,
    requiredGlb: true,
    suppressFallbackWeapon: true,
    chunkedRangeFetch: false,
    secondaryBones: base?.secondaryBones,
    weaponSockets: base?.weaponSockets,
    clipMapping: {...DEFAULT_CLIP_MAPPING},
  };
  customGlbOverrides.set(heroId, cfg);
  glbCache.delete(heroId);
  glbLoadPromises.delete(heroId);
  glbFailureCache.delete(heroId);
}

export function clearCustomHeroAssetOverride(heroId: string): void {
  if (!customGlbOverrides.has(heroId)) return;
  customGlbOverrides.delete(heroId);
  glbCache.delete(heroId);
  glbLoadPromises.delete(heroId);
  glbFailureCache.delete(heroId);
}

export function isRequiredGlbHero(heroId: string): boolean {
  return Boolean(getEffectiveHeroGlbConfig(heroId)?.requiredGlb);
}

export function isGlbCached(heroId: string): boolean {
  return glbCache.has(heroId);
}

export function getGlbFailure(heroId: string): GlbLoadFailure | null {
  return glbFailureCache.get(heroId) ?? null;
}

export function clearGlbFailureCache(heroId?: string): void {
  if (heroId) {
    glbFailureCache.delete(heroId);
  } else {
    glbFailureCache.clear();
  }
}

let sharedGlbfLoader: GLTFLoader | null = null;
let sharedDracoLoader: DRACOLoader | null = null;
let cachedMaxGlbTexSize: number | null = null;

function createManagedGlbLoader(onResourceError?: (failedUrl: string) => void): GLTFLoader {
  const manager = new THREE.LoadingManager();
  if (onResourceError) {
    manager.onError = (url) => {
      onResourceError(url);
    };
  }
  const loader = new GLTFLoader(manager);
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  }
  loader.setDRACOLoader(sharedDracoLoader);
  return loader;
}

function getGlbLoader(): GLTFLoader {
  if (!sharedGlbfLoader) {
    sharedGlbfLoader = createManagedGlbLoader();
  }
  return sharedGlbfLoader;
}

function getMobileTextureBudget(): {maxDim: number; anisotropy: number} {
  if (cachedMaxGlbTexSize !== null) {
    return {maxDim: cachedMaxGlbTexSize, anisotropy: cachedMaxGlbTexSize <= 1024 ? 2 : 4};
  }
  if (typeof window === 'undefined') {
    cachedMaxGlbTexSize = 2048;
    return {maxDim: 2048, anisotropy: 4};
  }
  const isCoarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const isNarrow = window.innerWidth < 768;
  const isMobile = isCoarse || isNarrow;
  const deviceMem =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as {deviceMemory?: number}).deviceMemory)
      : undefined;
  const isLowMemMobile =
    isMobile && (deviceMem === undefined || Number.isNaN(deviceMem) || deviceMem <= 4);

  cachedMaxGlbTexSize = isLowMemMobile ? 1024 : 2048;
  return {maxDim: cachedMaxGlbTexSize, anisotropy: isLowMemMobile ? 2 : 4};
}

/**
 * Downscales oversized embedded GLB textures (e.g. 4096×4096 PNGs) once at cache-load time
 * so low-memory Android devices stay at <=1024px and capable devices stay at <=2048px.
 * Immediately disposes the oversized source texture to reclaim GPU memory.
 */
function downscaleGlbTextures(root: THREE.Group, maxDim: number, anisotropy: number): void {
  if (typeof document === 'undefined') return;
  const resizedMap = new Map<THREE.Texture, THREE.Texture>();
  const oldTexturesToDispose = new Set<THREE.Texture>();
  const texSlots = [
    'map',
    'roughnessMap',
    'metalnessMap',
    'normalMap',
    'emissiveMap',
    'aoMap',
  ] as const;

  const resizeTextureIfNeeded = (
    tex: THREE.Texture,
    isColorSlot: boolean,
  ): THREE.Texture => {
    const cached = resizedMap.get(tex);
    if (cached) return cached;

    tex.colorSpace = isColorSlot ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(anisotropy, tex.anisotropy || anisotropy);

    const img = tex.image as
      | {width?: number; height?: number}
      | HTMLImageElement
      | HTMLCanvasElement
      | ImageBitmap
      | undefined;
    const srcW = Number(img?.width ?? 0);
    const srcH = Number(img?.height ?? 0);
    if (!img || srcW <= 0 || srcH <= 0 || (srcW <= maxDim && srcH <= maxDim)) {
      resizedMap.set(tex, tex);
      return tex;
    }

    const scale = Math.min(maxDim / srcW, maxDim / srcH);
    const dstW = Math.max(64, Math.round(srcW * scale));
    const dstH = Math.max(64, Math.round(srcH * scale));

    try {
      const canvas = document.createElement('canvas');
      canvas.width = dstW;
      canvas.height = dstH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resizedMap.set(tex, tex);
        return tex;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img as CanvasImageSource, 0, 0, dstW, dstH);

      const nextTex = new THREE.CanvasTexture(canvas);
      nextTex.colorSpace = isColorSlot ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      nextTex.flipY = tex.flipY;
      nextTex.wrapS = tex.wrapS;
      nextTex.wrapT = tex.wrapT;
      nextTex.minFilter = tex.minFilter;
      nextTex.magFilter = tex.magFilter;
      nextTex.anisotropy = anisotropy;
      nextTex.name = tex.name ? `${tex.name}_${dstW}` : `glb_tex_${dstW}`;
      nextTex.needsUpdate = true;

      resizedMap.set(tex, nextTex);
      oldTexturesToDispose.add(tex);
      return nextTex;
    } catch {
      resizedMap.set(tex, tex);
      return tex;
    }
  };

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material)
      ? (mesh.material as THREE.Material[])
      : [mesh.material as THREE.Material];
    mats.forEach((m) => {
      const std = m as THREE.MeshStandardMaterial & Record<string, unknown>;
      if (!std) return;
      let changed = false;
      for (const slot of texSlots) {
        const tex = std[slot] as THREE.Texture | undefined;
        if (tex && tex.isTexture) {
          const isColorSlot = slot === 'map' || slot === 'emissiveMap';
          const next = resizeTextureIfNeeded(tex, isColorSlot);
          if (next !== tex) {
            std[slot] = next;
            changed = true;
          }
        }
      }
      if (changed) {
        std.needsUpdate = true;
      }
    });
  });

  oldTexturesToDispose.forEach((t) => {
    try {
      t.dispose();
    } catch {
      // Ignore already disposed texture
    }
  });
}

/**
 * Non-destructive runtime skin-weight repair for public/assets/characters/bhima.glb.
 * Clones BufferGeometry in memory (leaving the .glb file on disk 100% untouched) and reassigns
 * ONLY verified Gada vertices to rigid weight 1.0 on actual bone `mixamorig:RightHand`.
 *
 * Verified binary signature (inspected from public/assets/characters/bhima.glb):
 * - 9,247 Gada head/shaft vertices carry weights exclusively on {Bone_014, Bone_015,
 *   mixamorig:RightHandIndex1, mixamorig:RightHandIndex2} with wSkirt > 0.05 && wIdx > 0.05.
 * - ~685 upper handle-seam vertices entering the right fist carry weights exclusively on
 *   {mixamorig:RightHandIndex1, mixamorig:RightHandIndex2} inside the narrow grip corridor.
 * - Never touches Bone_052, body, clothing, legs/feet, or any other hand finger bones.
 */
function repairBhimaGadaSkinWeights(root: THREE.Group): GadaRepairResult {
  const TARGET_BONE = 'mixamorig:RightHand';
  let targetMesh: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    if (!targetMesh && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      targetMesh = obj as THREE.SkinnedMesh;
    }
  });

  if (!targetMesh) {
    return {
      applied: false,
      reweightedCrossVerts: 0,
      reweightedSeamVerts: 0,
      totalReweightedVerts: 0,
      targetBoneName: TARGET_BONE,
      reason: 'No SkinnedMesh found in GLB.',
    };
  }

  const skinned = targetMesh as THREE.SkinnedMesh;
  const bones = skinned.skeleton?.bones ?? [];
  const findIdx = (name: string) => {
    const exact = bones.findIndex((b) => b.name === name);
    if (exact >= 0) return exact;
    const sanitized = name.replace(/:/g, '');
    return bones.findIndex((b) => b.name === sanitized);
  };

  const rightHandIdx = findIdx(TARGET_BONE);
  const bone014Idx = findIdx('Bone_014');
  const bone015Idx = findIdx('Bone_015');
  const rIdx1 = findIdx('mixamorig:RightHandIndex1');
  const rIdx2 = findIdx('mixamorig:RightHandIndex2');

  if (rightHandIdx < 0 || bone014Idx < 0 || bone015Idx < 0 || rIdx1 < 0 || rIdx2 < 0) {
    return {
      applied: false,
      reweightedCrossVerts: 0,
      reweightedSeamVerts: 0,
      totalReweightedVerts: 0,
      targetBoneName: TARGET_BONE,
      reason: 'Expected Mixamo/Gada signature bones not found; refusing to re-weight.',
    };
  }

  // Clone geometry once on the cached template so clones share the single repaired buffer
  const geo = skinned.geometry.clone();
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const idxAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const wtAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;

  if (!posAttr || !idxAttr || !wtAttr) {
    geo.dispose();
    return {
      applied: false,
      reweightedCrossVerts: 0,
      reweightedSeamVerts: 0,
      totalReweightedVerts: 0,
      targetBoneName: TARGET_BONE,
      reason: 'Missing position/skinIndex/skinWeight attributes.',
    };
  }

  const count = posAttr.count;
  const crossIndices: number[] = [];
  const seamIndices: number[] = [];

  // Pass 1: identify verified vertices WITHOUT mutating anything
  for (let v = 0; v < count; v += 1) {
    let wSkirt = 0;
    let wIdx = 0;
    let wOther = 0;
    for (let k = 0; k < 4; k += 1) {
      const bi =
        k === 0
          ? idxAttr.getX(v)
          : k === 1
            ? idxAttr.getY(v)
            : k === 2
              ? idxAttr.getZ(v)
              : idxAttr.getW(v);
      const w =
        k === 0
          ? wtAttr.getX(v)
          : k === 1
            ? wtAttr.getY(v)
            : k === 2
              ? wtAttr.getZ(v)
              : wtAttr.getW(v);
      if (w <= 1e-4) continue;
      if (bi === bone014Idx || bi === bone015Idx) {
        wSkirt += w;
      } else if (bi === rIdx1 || bi === rIdx2) {
        wIdx += w;
      } else {
        wOther += w;
      }
    }

    // Must be exclusively weighted to the verified 4-bone Gada signature
    if (wOther > 0.01 || wSkirt + wIdx < 0.99) continue;

    const x = posAttr.getX(v);
    const y = posAttr.getY(v);
    const z = posAttr.getZ(v);

    // Extra hard spatial safety fence: never touch foot/leg zone or torso/body zone
    if (y < 0.1 || x > 0.032) continue;

    if (wSkirt > 0.05 && wIdx > 0.05 && x < -0.015) {
      crossIndices.push(v);
    } else if (
      wIdx >= 0.99 &&
      x <= 0.028 &&
      x >= -0.055 &&
      y >= 0.39 &&
      y <= 0.46 &&
      z >= -0.14 &&
      z <= -0.06
    ) {
      seamIndices.push(v);
    }
  }

  // Safety gate: require expected Gada mass before committing mutation
  if (crossIndices.length < 1000) {
    geo.dispose();
    return {
      applied: false,
      reweightedCrossVerts: crossIndices.length,
      reweightedSeamVerts: seamIndices.length,
      totalReweightedVerts: 0,
      targetBoneName: TARGET_BONE,
      reason: `Verified cross-weighted Gada vertex count (${crossIndices.length}) below safety threshold.`,
    };
  }

  // Pass 2: assign rigid 1.0 weight to mixamorig:RightHand
  const applyRigid = (v: number) => {
    idxAttr.setXYZW(v, rightHandIdx, 0, 0, 0);
    wtAttr.setXYZW(v, 1.0, 0.0, 0.0, 0.0);
  };
  for (let i = 0; i < crossIndices.length; i += 1) applyRigid(crossIndices[i]);
  for (let i = 0; i < seamIndices.length; i += 1) applyRigid(seamIndices[i]);

  idxAttr.needsUpdate = true;
  wtAttr.needsUpdate = true;

  const oldGeo = skinned.geometry;
  skinned.geometry = geo;
  oldGeo.dispose();

  return {
    applied: true,
    reweightedCrossVerts: crossIndices.length,
    reweightedSeamVerts: seamIndices.length,
    totalReweightedVerts: crossIndices.length + seamIndices.length,
    targetBoneName: TARGET_BONE,
  };
}

const GLB_RANGE_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB chunks (safely below strict proxy limits)
const GLB_RANGE_CONCURRENCY = 3;

function parseContentRangeTotal(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const match = headerValue.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!match || match[3] === '*') return null;
  const total = Number.parseInt(match[3], 10);
  return Number.isFinite(total) && total > 0 ? total : null;
}

function isHtmlContentType(contentType: string): boolean {
  return contentType.toLowerCase().includes('text/html');
}

async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  attempts = 3,
): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(url, init);
      const transient = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
      if (!transient || i === attempts - 1) {
        return res;
      }
    } catch (err) {
      lastError = err;
      if (i === attempts - 1) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, 150 * (i + 1)));
  }
  throw lastError instanceof Error ? lastError : new Error('Network fetch failed.');
}

async function fetchGlbViaApiChunks(
  heroId: string,
  bypassCache = false,
): Promise<
  | {ok: true; buffer: ArrayBuffer}
  | {ok: false; fallbackToRange: boolean; missing?: boolean; stage: string; detail: string}
> {
  const endpoint = `/api/assets/glb-chunk/${encodeURIComponent(heroId)}`;
  const reqInit: RequestInit = bypassCache ? {cache: 'no-store'} : {};
  const firstEnd = GLB_RANGE_CHUNK_BYTES - 1;
  const firstRes = await fetchWithRetry(`${endpoint}?start=0&end=${firstEnd}`, reqInit);
  if (firstRes.status === 404) {
    let bodyError = 'HTTP 404';
    let confirmedServerMissing = false;
    const firstType = firstRes.headers.get('content-type') || '';
    if (firstType.toLowerCase().includes('application/json')) {
      try {
        const json = (await firstRes.json()) as {error?: unknown};
        if (typeof json?.error === 'string' && json.error.trim()) {
          bodyError = json.error.trim();
          confirmedServerMissing = bodyError.toLowerCase().includes('not present on server');
        }
      } catch {
        // Ignore invalid JSON body
      }
    }
    return {
      ok: false,
      fallbackToRange: !confirmedServerMissing,
      missing: true,
      stage: 'fetch (api chunk 0)',
      detail: bodyError,
    };
  }
  if (!firstRes.ok) {
    return {
      ok: false,
      fallbackToRange: true,
      stage: 'fetch (api chunk 0)',
      detail: `HTTP ${firstRes.status} ${firstRes.statusText}`.trim(),
    };
  }

  const firstType = firstRes.headers.get('content-type') || '';
  if (isHtmlContentType(firstType)) {
    return {
      ok: false,
      fallbackToRange: true,
      stage: 'validate (api chunk 0)',
      detail: `Received "${firstType}" instead of binary GLB chunk.`,
    };
  }

  const totalHeader = firstRes.headers.get('x-total-size');
  const totalSize = totalHeader ? Number.parseInt(totalHeader, 10) : NaN;
  if (!Number.isSafeInteger(totalSize) || totalSize <= 0) {
    return {
      ok: false,
      fallbackToRange: true,
      stage: 'validate (api chunk 0)',
      detail: `Missing valid X-Total-Size header (${totalHeader ?? 'none'}).`,
    };
  }

  const firstChunk = new Uint8Array(await firstRes.arrayBuffer());
  if (firstChunk.byteLength >= totalSize) {
    return {
      ok: true,
      buffer: firstChunk.buffer.slice(firstChunk.byteOffset, firstChunk.byteOffset + totalSize),
    };
  }

  const combined = new Uint8Array(totalSize);
  combined.set(firstChunk, 0);

  const pendingRanges: Array<{start: number; end: number}> = [];
  for (let start = firstChunk.byteLength; start < totalSize; start += GLB_RANGE_CHUNK_BYTES) {
    const end = Math.min(totalSize - 1, start + GLB_RANGE_CHUNK_BYTES - 1);
    pendingRanges.push({start, end});
  }

  let cursor = 0;
  const failureBox: {current: {stage: string; detail: string} | null} = {current: null};

  const worker = async () => {
    while (!failureBox.current) {
      const idx = cursor;
      cursor += 1;
      if (idx >= pendingRanges.length) return;
      const {start, end} = pendingRanges[idx];
      const expectedLen = end - start + 1;

      const chunkRes = await fetchWithRetry(`${endpoint}?start=${start}&end=${end}`, reqInit);
      if (!chunkRes.ok) {
        failureBox.current = {
          stage: `fetch (api chunk ${start}-${end})`,
          detail: `HTTP ${chunkRes.status} ${chunkRes.statusText}`.trim(),
        };
        return;
      }

      const chunkType = chunkRes.headers.get('content-type') || '';
      if (isHtmlContentType(chunkType)) {
        failureBox.current = {
          stage: `validate (api chunk ${start}-${end})`,
          detail: `Received "${chunkType}" instead of binary GLB chunk.`,
        };
        return;
      }

      const chunkBytes = new Uint8Array(await chunkRes.arrayBuffer());
      if (chunkBytes.byteLength !== expectedLen) {
        failureBox.current = {
          stage: `validate (api chunk ${start}-${end})`,
          detail: `Expected ${expectedLen} bytes, received ${chunkBytes.byteLength}.`,
        };
        return;
      }
      combined.set(chunkBytes, start);
    }
  };

  const workerCount = Math.min(GLB_RANGE_CONCURRENCY, pendingRanges.length);
  await Promise.all(Array.from({length: workerCount}, () => worker()));

  if (failureBox.current) {
    return {
      ok: false,
      fallbackToRange: false,
      stage: failureBox.current.stage,
      detail: failureBox.current.detail,
    };
  }

  return {ok: true, buffer: combined.buffer};
}

async function fetchGlbViaRanges(
  url: string,
  bypassCache = false,
): Promise<
  | {ok: true; buffer: ArrayBuffer}
  | {ok: false; missing?: boolean; stage: string; detail: string}
> {
  const firstEnd = GLB_RANGE_CHUNK_BYTES - 1;
  const reqBase: RequestInit = bypassCache ? {cache: 'no-store'} : {};
  const firstRes = await fetchWithRetry(url, {
    ...reqBase,
    headers: {Range: `bytes=0-${firstEnd}`},
  });
  if (!firstRes.ok) {
    return {
      ok: false,
      missing: firstRes.status === 404,
      stage: 'fetch (range chunk 0)',
      detail: `HTTP ${firstRes.status} ${firstRes.statusText}`.trim(),
    };
  }

  const firstType = firstRes.headers.get('content-type') || '';
  if (isHtmlContentType(firstType)) {
    return {
      ok: false,
      missing: true,
      stage: 'missing',
      detail: `Received "${firstType}" instead of binary GLB (asset missing or intercepted by SPA fallback).`,
    };
  }

  // Server ignored Range header and sent the full payload in one 200 response
  if (firstRes.status === 200) {
    const buffer = await firstRes.arrayBuffer();
    return {ok: true, buffer};
  }

  const totalSize = parseContentRangeTotal(firstRes.headers.get('content-range'));
  const firstChunk = new Uint8Array(await firstRes.arrayBuffer());
  if (!totalSize) {
    return {
      ok: false,
      stage: 'validate (range)',
      detail: `HTTP ${firstRes.status} missing valid Content-Range header (${firstRes.headers.get('content-range') ?? 'none'}).`,
    };
  }

  if (firstChunk.byteLength >= totalSize) {
    return {ok: true, buffer: firstChunk.buffer.slice(firstChunk.byteOffset, firstChunk.byteOffset + totalSize)};
  }

  const combined = new Uint8Array(totalSize);
  combined.set(firstChunk, 0);

  const pendingRanges: Array<{start: number; end: number}> = [];
  for (let start = firstChunk.byteLength; start < totalSize; start += GLB_RANGE_CHUNK_BYTES) {
    const end = Math.min(totalSize - 1, start + GLB_RANGE_CHUNK_BYTES - 1);
    pendingRanges.push({start, end});
  }

  let cursor = 0;
  const failureBox: {current: {stage: string; detail: string} | null} = {current: null};

  const worker = async () => {
    while (!failureBox.current) {
      const idx = cursor;
      cursor += 1;
      if (idx >= pendingRanges.length) return;
      const {start, end} = pendingRanges[idx];
      const expectedLen = end - start + 1;

      const chunkRes = await fetchWithRetry(url, {
        ...reqBase,
        headers: {Range: `bytes=${start}-${end}`},
      });
      if (!chunkRes.ok || chunkRes.status !== 206) {
        failureBox.current = {
          stage: `fetch (range ${start}-${end})`,
          detail: `HTTP ${chunkRes.status} ${chunkRes.statusText}`.trim(),
        };
        return;
      }

      const chunkType = chunkRes.headers.get('content-type') || '';
      if (isHtmlContentType(chunkType)) {
        failureBox.current = {
          stage: `validate (range ${start}-${end})`,
          detail: `Received "${chunkType}" instead of binary GLB chunk.`,
        };
        return;
      }

      const chunkBytes = new Uint8Array(await chunkRes.arrayBuffer());
      if (chunkBytes.byteLength !== expectedLen) {
        failureBox.current = {
          stage: `validate (range ${start}-${end})`,
          detail: `Expected ${expectedLen} bytes, received ${chunkBytes.byteLength}.`,
        };
        return;
      }
      combined.set(chunkBytes, start);
    }
  };

  const workerCount = Math.min(GLB_RANGE_CONCURRENCY, pendingRanges.length);
  await Promise.all(Array.from({length: workerCount}, () => worker()));

  if (failureBox.current) {
    return {ok: false, stage: failureBox.current.stage, detail: failureBox.current.detail};
  }

  return {ok: true, buffer: combined.buffer};
}

export async function preloadCharacterGlb(
  heroId: string,
  options: {forceRetry?: boolean} = {},
): Promise<CachedGlbEntry | null> {
  const cfg = getEffectiveHeroGlbConfig(heroId);
  if (!cfg) return null;

  if (glbCache.has(heroId) && !options.forceRetry) {
    glbFailureCache.delete(heroId);
    return glbCache.get(heroId)!;
  }

  if (options.forceRetry) {
    glbCache.delete(heroId);
    glbFailureCache.delete(heroId);
    glbLoadPromises.delete(heroId);
  } else {
    // Short-circuit repeated missing-asset (404/HTML) probes within the session so remounts
    // don't spam 404 requests; clicking Retry (forceRetry: true) always re-attempts cleanly.
    const priorFailure = glbFailureCache.get(heroId);
    if (priorFailure && priorFailure.missing) {
      return null;
    }
  }

  if (glbLoadPromises.has(heroId)) {
    return glbLoadPromises.get(heroId)!;
  }

  const bypassCache = Boolean(options.forceRetry);
  const promise = new Promise<CachedGlbEntry | null>((resolve) => {
    const failedResourceUrls: string[] = [];
    const recordFailure = (stage: string, detail: unknown, missing = false) => {
      const baseMsg = detail instanceof Error ? detail.message : String(detail);
      const resourceNote =
        failedResourceUrls.length > 0
          ? ` Failed dependencies: ${failedResourceUrls.slice(0, 4).join(', ')}.`
          : '';
      const msg = `[${cfg.glbPath}] ${baseMsg}${resourceNote}`;
      glbFailureCache.set(heroId, {
        stage,
        detail: msg,
        path: cfg.glbPath,
        missing,
        failedAtMs: Date.now(),
      });
      const prefix = `[GlbLoader] Failed to ${stage} model for hero "${heroId}" (${cfg.glbPath})`;
      if (!missing) {
        console.error(`${prefix}:`, detail, failedResourceUrls);
      } else if (cfg.requiredGlb) {
        console.warn(`${prefix}: asset file is missing on server (restore ${cfg.glbPath} and retry).`, detail);
      } else {
        console.warn(`${prefix}; using procedural 3D rig.`, detail);
      }
      glbLoadPromises.delete(heroId);
      resolve(null);
    };

    const handleParsedGltf = (gltf: {scene: THREE.Group; animations?: THREE.AnimationClip[]}) => {
      try {
        let meshCount = 0;
        let invisibleMaterials = 0;
        gltf.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          meshCount += 1;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial | undefined;
            if (std && std.transparent && std.opacity <= 0.01) {
              invisibleMaterials += 1;
            }
          }
        });
        if (meshCount === 0) {
          recordFailure('validate meshes', 'Parsed 3D model contains zero renderable meshes.');
          return;
        }
        if (invisibleMaterials > 0) {
          console.warn(
            `[GlbLoader] Hero "${heroId}" (${cfg.glbPath}) has ${invisibleMaterials} fully transparent material(s) (opacity <= 0.01).`,
          );
        }

        const {maxDim, anisotropy} = getMobileTextureBudget();
        downscaleGlbTextures(gltf.scene, maxDim, anisotropy);

        let gadaRepair: GadaRepairResult | undefined;
        if (cfg.gadaRigidRepair) {
          gadaRepair = repairBhimaGadaSkinWeights(gltf.scene);
          gltf.scene.userData.gadaRepair = gadaRepair;
          if (!gadaRepair.applied) {
            console.warn(
              `[GlbLoader] Rigid Gada repair skipped for "${heroId}": ${gadaRepair.reason}`,
            );
          }
        }

        const entry: CachedGlbEntry = {
          scene: gltf.scene,
          animations: (gltf.animations || []).map((clip) => {
            clip.userData = {...(clip.userData || {}), source: 'imported_glb'};
            return clip;
          }),
          gadaRepair,
          textureMaxDim: maxDim,
        };
        glbFailureCache.delete(heroId);
        glbCache.set(heroId, entry);
        glbLoadPromises.delete(heroId);
        resolve(entry);
      } catch (err) {
        recordFailure('post-process', err);
      }
    };

    const isGltfJson = cfg.format === 'gltf' || /\.gltf(\?|$)/i.test(cfg.glbPath);

    (async () => {
      try {
        if (typeof fetch !== 'function') {
          const loader = createManagedGlbLoader((url) => failedResourceUrls.push(url));
          loader.load(
            cfg.glbPath,
            handleParsedGltf,
            undefined,
            (err) => recordFailure('load/parse', err),
          );
          return;
        }

        const lastSlash = cfg.glbPath.lastIndexOf('/');
        const basePath = lastSlash >= 0 ? cfg.glbPath.slice(0, lastSlash + 1) : '';
        const managedLoader = createManagedGlbLoader((url) => failedResourceUrls.push(url));
        managedLoader.setResourcePath(basePath);

        if (isGltfJson) {
          const reqUrl = bypassCache
            ? `${cfg.glbPath}${cfg.glbPath.includes('?') ? '&' : '?'}retry=${Date.now()}`
            : cfg.glbPath;
          const response = await fetchWithRetry(reqUrl, bypassCache ? {cache: 'no-store'} : {});
          if (response.status === 404) {
            recordFailure('fetch', `HTTP 404 Not Found`, true);
            return;
          }
          if (!response.ok) {
            recordFailure('fetch', `HTTP ${response.status} ${response.statusText}`.trim());
            return;
          }
          const contentType = response.headers.get('content-type') || '';
          if (isHtmlContentType(contentType)) {
            recordFailure(
              'validate content-type',
              `Received "${contentType}" instead of GLTF JSON (asset missing or intercepted by SPA fallback).`,
              true,
            );
            return;
          }
          const jsonText = await response.text();
          let parsedJson: {asset?: {version?: string}};
          try {
            parsedJson = JSON.parse(jsonText) as {asset?: {version?: string}};
          } catch (err) {
            recordFailure('validate json', `Invalid GLTF JSON syntax: ${err instanceof Error ? err.message : String(err)}`);
            return;
          }
          if (!parsedJson?.asset || parsedJson.asset.version !== '2.0') {
            recordFailure(
              'validate version',
              `Unsupported GLTF asset.version "${parsedJson?.asset?.version ?? 'missing'}" (expected "2.0").`,
            );
            return;
          }
          managedLoader.parse(jsonText, basePath, handleParsedGltf, (err) => recordFailure('parse', err));
          return;
        }

        let buffer: ArrayBuffer;
        if (cfg.chunkedRangeFetch) {
          const apiChunked = await fetchGlbViaApiChunks(heroId, bypassCache);
          if (apiChunked.ok) {
            buffer = apiChunked.buffer;
          } else if (apiChunked.fallbackToRange) {
            const ranged = await fetchGlbViaRanges(cfg.glbPath, bypassCache);
            if (!ranged.ok) {
              recordFailure(ranged.stage, ranged.detail, Boolean(ranged.missing));
              return;
            }
            buffer = ranged.buffer;
          } else {
            recordFailure(apiChunked.stage, apiChunked.detail, Boolean(apiChunked.missing));
            return;
          }
        } else {
          const reqUrl = bypassCache
            ? `${cfg.glbPath}${cfg.glbPath.includes('?') ? '&' : '?'}retry=${Date.now()}`
            : cfg.glbPath;
          const response = await fetchWithRetry(reqUrl, bypassCache ? {cache: 'no-store'} : {});
          if (response.status === 500 || response.status === 413) {
            const apiChunked = await fetchGlbViaApiChunks(heroId, bypassCache);
            if (apiChunked.ok) {
              buffer = apiChunked.buffer;
            } else {
              const ranged = await fetchGlbViaRanges(cfg.glbPath, bypassCache);
              if (!ranged.ok) {
                recordFailure(ranged.stage, ranged.detail, Boolean(ranged.missing));
                return;
              }
              buffer = ranged.buffer;
            }
          } else {
            if (response.status === 404) {
              recordFailure('fetch', `HTTP ${response.status} ${response.statusText}`.trim(), true);
              return;
            }
            if (!response.ok) {
              recordFailure('fetch', `HTTP ${response.status} ${response.statusText}`.trim());
              return;
            }

            const contentType = response.headers.get('content-type') || '';
            if (isHtmlContentType(contentType)) {
              recordFailure(
                'validate content-type',
                `Received "${contentType}" instead of binary GLB (asset missing or intercepted by SPA fallback).`,
                true,
              );
              return;
            }

            buffer = await response.arrayBuffer();
          }
        }

        if (buffer.byteLength < 12) {
          recordFailure('validate header', `GLB buffer too short (${buffer.byteLength} bytes).`);
          return;
        }

        const header = new DataView(buffer);
        const magic = header.getUint32(0, true);
        const version = header.getUint32(4, true);
        const declaredLength = header.getUint32(8, true);

        // 0x46546C67 === "glTF" in little-endian ASCII
        if (magic !== 0x46546c67) {
          recordFailure(
            'validate header',
            `Invalid GLB magic header (0x${magic.toString(16)}; expected 0x46546c67 "glTF").`,
          );
          return;
        }
        if (version !== 2) {
          recordFailure('validate version', `Unsupported GLB version ${version} (expected 2).`);
          return;
        }
        if (declaredLength > buffer.byteLength) {
          recordFailure(
            'validate length',
            `Truncated GLB payload (${buffer.byteLength} bytes received, header declares ${declaredLength}).`,
          );
          return;
        }

        managedLoader.parse(buffer, basePath, handleParsedGltf, (err) => recordFailure('parse', err));
      } catch (err) {
        recordFailure('load', err);
      }
    })();
  });

  glbLoadPromises.set(heroId, promise);
  return promise;
}

export async function retryCharacterGlb(heroId: string): Promise<CachedGlbEntry | null> {
  return preloadCharacterGlb(heroId, {forceRetry: true});
}

export function findBoneOrNode(root: THREE.Object3D, candidateNames: string[]): THREE.Object3D | null {
  for (const name of candidateNames) {
    const exact = root.getObjectByName(name);
    if (exact) return exact;
  }
  const lowered = candidateNames.map((n) => n.toLowerCase());
  let match: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (match || !obj.name) return;
    const objLower = obj.name.toLowerCase();
    if (lowered.some((cand) => objLower.includes(cand))) {
      match = obj;
    }
  });
  return match;
}

export function hasEmbeddedWeaponNode(root: THREE.Object3D, kind: WeaponSocketConfig['kind']): boolean {
  const keywords: Record<WeaponSocketConfig['kind'], string[]> = {
    gada: ['gada', 'mace', 'weapon_r'],
    bow: ['bow', 'kodanda', 'gandiva', 'vijaya'],
    quiver: ['quiver', 'arrow'],
    chakra: ['chakra', 'sudarshana'],
    sword: ['sword', 'chandrahas', 'blade'],
    trident: ['trident', 'trishul'],
  };
  const targets = keywords[kind] || [];
  let found = false;
  root.traverse((obj) => {
    if (found || !obj.name) return;
    const lower = obj.name.toLowerCase();
    if (targets.some((kw) => lower.includes(kw))) {
      found = true;
    }
  });
  return found;
}

export type AnimSourceKind = 'imported_glb' | 'procedural_temporary';

export function instantiateClonedGlbCharacter(
  cached: CachedGlbEntry,
  cfg: CharacterGlbConfig,
  castShadow = false,
): {
  root: THREE.Group;
  modelRoot: THREE.Group;
  headAnchor: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Record<string, THREE.AnimationAction>;
  animSources: Record<string, AnimSourceKind>;
  sockets: {
    rightHand: THREE.Group | null;
    leftHand: THREE.Group | null;
    back: THREE.Group | null;
  };
  gadaRepair?: GadaRepairResult;
} {
  const clonedScene = SkeletonUtils.clone(cached.scene) as THREE.Group;
  if (cfg.localCenterOffset) {
    clonedScene.position.set(...cfg.localCenterOffset);
  }

  clonedScene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = castShadow;
      child.receiveShadow = castShadow;
      // Avoid premature frustum culling on animated skinned mesh whose weapon swings wide
      if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
        child.frustumCulled = false;
      }
    }
  });
  enhanceGlbCharacterMaterials(clonedScene, cfg.heroId);

  // Measure unscaled local bounds so feet sit flush at y=0 and arbitrary uploaded models normalize cleanly
  clonedScene.updateMatrixWorld(true);
  const localBounds = new THREE.Box3().setFromObject(clonedScene);
  const sizeVec = new THREE.Vector3();
  const centerVec = new THREE.Vector3();
  localBounds.getSize(sizeVec);
  localBounds.getCenter(centerVec);

  if (cfg.autoNormalizeBounds && Number.isFinite(sizeVec.y)) {
    const maxDim = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 0.001);
    const targetHeight = 2.0;
    const normScale = targetHeight / (sizeVec.y > 0.001 ? sizeVec.y : maxDim);
    // Center X/Z horizontally and seat min.y flush at y=0 in pivot space without mutating geometries
    clonedScene.position.x -= centerVec.x;
    clonedScene.position.z -= centerVec.z;
    if (Number.isFinite(localBounds.min.y)) {
      clonedScene.position.y -= localBounds.min.y;
    }
    const normWrapper = new THREE.Group();
    normWrapper.name = `botbrain_norm_${cfg.heroId}`;
    normWrapper.scale.setScalar(normScale);
    normWrapper.add(clonedScene);

    const pivot = new THREE.Group();
    pivot.name = `botbrain_glb_pivot_${cfg.heroId}`;
    pivot.scale.setScalar(cfg.scaleFactor);
    pivot.rotation.y = cfg.rotationY;
    if (cfg.positionOffset) {
      pivot.position.set(...cfg.positionOffset);
    }
    pivot.add(normWrapper);

    const headAnchor = new THREE.Group();
    headAnchor.position.set(0, targetHeight + 0.14, 0);
    pivot.add(headAnchor);

    const attachNormSocket = (spec?: WeaponSocketConfig): THREE.Group | null => {
      if (!spec) return null;
      const targetBone = findBoneOrNode(clonedScene, spec.boneNames);
      if (!targetBone) return null;
      const anchor = new THREE.Group();
      anchor.name = `botbrain_socket_${spec.kind}`;
      anchor.position.set(...spec.localPos);
      anchor.rotation.set(...spec.localRot);
      anchor.scale.setScalar(spec.scale);
      targetBone.add(anchor);
      return anchor;
    };

    const sockets = {
      rightHand: attachNormSocket(cfg.weaponSockets?.rightHand),
      leftHand: attachNormSocket(cfg.weaponSockets?.leftHand),
      back: attachNormSocket(cfg.weaponSockets?.back),
    };

    const mixer = new THREE.AnimationMixer(clonedScene);
    const actions: Record<string, THREE.AnimationAction> = {};
    const animSources: Record<string, AnimSourceKind> = {};
    if (cached.animations.length > 0) {
      cached.animations.forEach((clip, idx) => {
        const key = clip.name?.toLowerCase().trim() || `anim_${idx}`;
        const action = mixer.clipAction(clip);
        if (ONE_SHOT_ANIM_STATES.has(key)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = false;
        }
        actions[key] = action;
        animSources[key] = 'imported_glb';
        if (idx === 0 && !actions.idle) {
          actions.idle = action;
          animSources.idle = 'imported_glb';
        }
      });
    }

    return {
      root: pivot,
      modelRoot: clonedScene,
      headAnchor,
      mixer,
      actions,
      animSources,
      sockets,
      gadaRepair: cached.gadaRepair,
    };
  }

  if (cfg.autoGround && Number.isFinite(localBounds.min.y)) {
    clonedScene.position.y -= localBounds.min.y;
  }

  // Wrap in pivot group so rotationY & scaleFactor act around centerline and grounded feet
  const pivot = new THREE.Group();
  pivot.name = `botbrain_glb_pivot_${cfg.heroId}`;
  pivot.scale.setScalar(cfg.scaleFactor);
  pivot.rotation.y = cfg.rotationY;
  if (cfg.positionOffset) {
    pivot.position.set(...cfg.positionOffset);
  }
  pivot.add(clonedScene);

  // Compute safe headAnchor height in pivot space (un-rotated Y matches world vertical)
  const localHeight =
    Number.isFinite(localBounds.max.y) && Number.isFinite(localBounds.min.y)
      ? Math.max(0.85, localBounds.max.y - localBounds.min.y)
      : 1.0;
  const headAnchor = new THREE.Group();
  headAnchor.position.set(0, localHeight + 0.14, 0);
  pivot.add(headAnchor);

  // Resolve bone-parented weapon attachment sockets when configured
  const attachSocket = (spec?: WeaponSocketConfig): THREE.Group | null => {
    if (!spec) return null;
    const targetBone = findBoneOrNode(clonedScene, spec.boneNames);
    if (!targetBone) return null;
    const anchor = new THREE.Group();
    anchor.name = `botbrain_socket_${spec.kind}`;
    anchor.position.set(...spec.localPos);
    anchor.rotation.set(...spec.localRot);
    anchor.scale.setScalar(spec.scale);
    targetBone.add(anchor);
    return anchor;
  };

  const sockets = {
    rightHand: attachSocket(cfg.weaponSockets?.rightHand),
    leftHand: attachSocket(cfg.weaponSockets?.leftHand),
    back: attachSocket(cfg.weaponSockets?.back),
  };

  const mixer = new THREE.AnimationMixer(clonedScene);
  const actions: Record<string, THREE.AnimationAction> = {};
  const animSources: Record<string, AnimSourceKind> = {};

  if (cached.animations.length > 0) {
    for (const [stateKey, clipName] of Object.entries(cfg.clipMapping)) {
      if (!clipName) continue;
      const clip = THREE.AnimationClip.findByName(cached.animations, clipName);
      if (clip) {
        const action = mixer.clipAction(clip);
        if (ONE_SHOT_ANIM_STATES.has(stateKey)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = false;
        }
        actions[stateKey] = action;
        animSources[stateKey] = 'imported_glb';
      }
    }
  }

  return {
    root: pivot,
    modelRoot: clonedScene,
    headAnchor,
    mixer,
    actions,
    animSources,
    sockets,
    gadaRepair: cached.gadaRepair,
  };
}

export function disposeClonedGlbInstance(
  mixer: THREE.AnimationMixer | null,
  glbRoot: THREE.Group | null,
): void {
  if (mixer) {
    mixer.stopAllAction();
    if (glbRoot) {
      mixer.uncacheRoot(glbRoot);
    }
  }
  if (glbRoot && glbRoot.parent) {
    glbRoot.parent.remove(glbRoot);
  }
}

export interface GlbHeroQcReport {
  heroId: string;
  triangleCount: number;
  materialCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  presentAnimations: string[];
  missingAnimations: string[];
  foundSecondaryBones: string[];
  resolvedSockets: {
    rightHand: boolean;
    leftHand: boolean;
    back: boolean;
  };
  passed: boolean;
}

export function inspectGlbHeroAsset(
  cached: CachedGlbEntry,
  cfg: CharacterGlbConfig,
): GlbHeroQcReport {
  let triangleCount = 0;
  let skinnedMeshCount = 0;
  const materials = new Set<THREE.Material>();
  const boneNames = new Set<string>();

  cached.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const idx = mesh.geometry.getIndex();
      if (idx) {
        triangleCount += Math.floor(idx.count / 3);
      } else {
        const pos = mesh.geometry.getAttribute('position');
        if (pos) triangleCount += Math.floor(pos.count / 3);
      }
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => materials.add(m));
      } else if (mesh.material) {
        materials.add(mesh.material);
      }
      const skinned = obj as THREE.SkinnedMesh;
      if (skinned.isSkinnedMesh && skinned.skeleton) {
        skinnedMeshCount += 1;
        skinned.skeleton.bones.forEach((b) => boneNames.add(b.name));
      }
    }
  });

  const presentAnimations: string[] = [];
  const missingAnimations: string[] = [];
  for (const state of REQUIRED_ANIMATION_STATES) {
    const mapped = cfg.clipMapping[state];
    const clip = mapped ? THREE.AnimationClip.findByName(cached.animations, mapped) : null;
    if (clip && clip.duration > 0) {
      presentAnimations.push(state);
    } else {
      missingAnimations.push(state);
    }
  }

  const foundSecondaryBones = (cfg.secondaryBones ?? []).filter((hint) =>
    Array.from(boneNames).some((bn) => bn.toLowerCase().includes(hint.toLowerCase())),
  );

  const resolvedSockets = {
    rightHand: cfg.weaponSockets?.rightHand
      ? Boolean(findBoneOrNode(cached.scene, cfg.weaponSockets.rightHand.boneNames))
      : true,
    leftHand: cfg.weaponSockets?.leftHand
      ? Boolean(findBoneOrNode(cached.scene, cfg.weaponSockets.leftHand.boneNames))
      : true,
    back: cfg.weaponSockets?.back
      ? Boolean(findBoneOrNode(cached.scene, cfg.weaponSockets.back.boneNames))
      : true,
  };

  return {
    heroId: cfg.heroId,
    triangleCount,
    materialCount: materials.size,
    skinnedMeshCount,
    boneCount: boneNames.size,
    presentAnimations,
    missingAnimations,
    foundSecondaryBones,
    resolvedSockets,
    passed:
      skinnedMeshCount > 0 &&
      boneNames.size >= 15 &&
      missingAnimations.length === 0 &&
      resolvedSockets.rightHand &&
      resolvedSockets.leftHand &&
      resolvedSockets.back,
  };
}
