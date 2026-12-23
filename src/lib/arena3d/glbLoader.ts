/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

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
  rotationY: number; // Radian offset
  positionOffset?: [number, number, number];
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
    attack_basic?: string;
    attack_super?: string;
    jump?: string;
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
  attack_basic: 'attack_basic',
  attack_super: 'attack_super',
  jump: 'jump',
  defend: 'defend',
  hit: 'hit',
  victory: 'victory',
  defeat: 'defeat',
};

const ONE_SHOT_STATES = new Set([
  'intro',
  'attack_basic',
  'attack_super',
  'jump',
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
  'jump',
  'defend',
  'hit',
  'victory',
  'defeat',
] as const;

const RIGHT_HAND_BONES = ['Hand_R_Weapon', 'mixamorigRightHand', 'RightHand', 'Hand_R', 'hand_r'];
const LEFT_HAND_BONES = ['Hand_L_Weapon', 'mixamorigLeftHand', 'LeftHand', 'Hand_L', 'hand_l'];
const BACK_SOCKET_BONES = ['Back_Quiver', 'mixamorigSpine2', 'Spine2', 'Chest', 'Spine1', 'torso'];

export const CHARACTER_GLB_MANIFEST: Record<string, CharacterGlbConfig> = {
  'shri-ram': {
    heroId: 'shri-ram',
    glbPath: '/assets/models/heroes/shri-ram.glb',
    scaleFactor: 1.0,
    rotationY: 0,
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
        localPos: [0.16, 0.12, -0.18],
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
    glbPath: '/assets/models/heroes/bhima.glb',
    scaleFactor: 1.12,
    rotationY: 0,
    secondaryBones: ['Hair', 'Dhoti'],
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

export interface CachedGlbEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const glbCache = new Map<string, CachedGlbEntry>();
const glbLoadPromises = new Map<string, Promise<CachedGlbEntry | null>>();

let sharedGlbfLoader: GLTFLoader | null = null;
let sharedDracoLoader: DRACOLoader | null = null;

function getGlbLoader(): GLTFLoader {
  if (!sharedGlbfLoader) {
    sharedGlbfLoader = new GLTFLoader();
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    sharedGlbfLoader.setDRACOLoader(sharedDracoLoader);
  }
  return sharedGlbfLoader;
}

export async function preloadCharacterGlb(heroId: string): Promise<CachedGlbEntry | null> {
  const cfg = CHARACTER_GLB_MANIFEST[heroId];
  if (!cfg) return null;

  if (glbCache.has(heroId)) {
    return glbCache.get(heroId)!;
  }
  if (glbLoadPromises.has(heroId)) {
    return glbLoadPromises.get(heroId)!;
  }

  const promise = new Promise<CachedGlbEntry | null>((resolve) => {
    try {
      const loader = getGlbLoader();
      loader.load(
        cfg.glbPath,
        (gltf) => {
          gltf.scene.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mats = Array.isArray((child as THREE.Mesh).material)
                ? ((child as THREE.Mesh).material as THREE.Material[])
                : [(child as THREE.Mesh).material as THREE.Material];
              mats.forEach((m) => {
                const std = m as THREE.MeshStandardMaterial;
                if (std?.map) std.map.colorSpace = THREE.SRGBColorSpace;
                if (std?.emissiveMap) std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
              });
            }
          });
          const entry: CachedGlbEntry = {
            scene: gltf.scene,
            animations: gltf.animations || [],
          };
          glbCache.set(heroId, entry);
          glbLoadPromises.delete(heroId);
          resolve(entry);
        },
        undefined,
        () => {
          glbLoadPromises.delete(heroId);
          resolve(null);
        },
      );
    } catch {
      glbLoadPromises.delete(heroId);
      resolve(null);
    }
  });

  glbLoadPromises.set(heroId, promise);
  return promise;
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

export function instantiateClonedGlbCharacter(
  cached: CachedGlbEntry,
  cfg: CharacterGlbConfig,
  castShadow = false,
): {
  root: THREE.Group;
  headAnchor: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Record<string, THREE.AnimationAction>;
  sockets: {
    rightHand: THREE.Group | null;
    leftHand: THREE.Group | null;
    back: THREE.Group | null;
  };
} {
  const clonedScene = SkeletonUtils.clone(cached.scene) as THREE.Group;
  clonedScene.scale.setScalar(cfg.scaleFactor);
  clonedScene.rotation.y = cfg.rotationY;
  if (cfg.positionOffset) {
    clonedScene.position.set(...cfg.positionOffset);
  }

  clonedScene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = castShadow;
      child.receiveShadow = castShadow;
    }
  });

  // Compute safe headAnchor height from cloned model bounds
  clonedScene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(clonedScene);
  const headY =
    Number.isFinite(bounds.max.y) && bounds.max.y > 0.5
      ? Math.max(1.55, bounds.max.y / Math.max(0.5, cfg.scaleFactor) + 0.14)
      : 1.95;

  const headAnchor = new THREE.Group();
  headAnchor.position.set(0, headY, 0);
  clonedScene.add(headAnchor);

  // Resolve bone-parented weapon attachment sockets when configured
  const attachSocket = (spec?: WeaponSocketConfig): THREE.Group | null => {
    if (!spec) return null;
    const targetBone = findBoneOrNode(clonedScene, spec.boneNames) ?? clonedScene;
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

  let mixer: THREE.AnimationMixer | null = null;
  const actions: Record<string, THREE.AnimationAction> = {};

  if (cached.animations.length > 0) {
    mixer = new THREE.AnimationMixer(clonedScene);
    for (const [stateKey, clipName] of Object.entries(cfg.clipMapping)) {
      if (!clipName) continue;
      const clip = THREE.AnimationClip.findByName(cached.animations, clipName);
      if (clip) {
        const action = mixer.clipAction(clip);
        if (ONE_SHOT_STATES.has(stateKey)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = false;
        }
        actions[stateKey] = action;
      }
    }
  }

  return {root: clonedScene, headAnchor, mixer, actions, sockets};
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
