/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {buildSharedMixamoDefeatClip} from './sharedDefeatAnim';

export type ShriRamClipState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'landing'
  | 'bow_aim'
  | 'attack_basic'
  | 'attack_super'
  | 'defend'
  | 'hit'
  | 'victory'
  | 'defeat'
  | 'intro'
  | 'superpower_1'
  | 'superpower_2'
  | 'superpower_3';

export type ShriRamSuperpowerMode = 'superpower_1' | 'superpower_2' | 'superpower_3';

export interface ShriRamClipSpec {
  state: ShriRamClipState;
  duration: number;
  loop: boolean;
  impactAtSec?: number;
  isSuperpowerVfx: boolean;
}

/**
 * Exact timings for Shri Ram Ji across both imported & authored override clips.
 * Superpower magical effects are strictly disabled (`isSuperpowerVfx: false`) for ALL 13
 * normal states and enabled ONLY for `superpower_1` (Purple Divine Arrow),
 * `superpower_2` (Multi-Arrow Attack), and `superpower_3` (Cosmic Destruction).
 */
export const SHRI_RAM_CLIP_SPECS: Record<ShriRamClipState, ShriRamClipSpec> = {
  idle: {state: 'idle', duration: 2.6, loop: true, isSuperpowerVfx: false},
  walk: {state: 'walk', duration: 0.96, loop: true, isSuperpowerVfx: false},
  run: {state: 'run', duration: 0.62, loop: true, isSuperpowerVfx: false},
  jump: {state: 'jump', duration: 0.68, loop: false, isSuperpowerVfx: false},
  landing: {state: 'landing', duration: 0.42, loop: false, isSuperpowerVfx: false},
  bow_aim: {state: 'bow_aim', duration: 1.6, loop: true, isSuperpowerVfx: false},
  attack_basic: {
    state: 'attack_basic',
    duration: 0.72,
    loop: false,
    impactAtSec: 0.44,
    isSuperpowerVfx: false,
  },
  attack_super: {
    state: 'attack_super',
    duration: 0.88,
    loop: false,
    impactAtSec: 0.54,
    isSuperpowerVfx: false,
  },
  defend: {state: 'defend', duration: 1.2, loop: true, isSuperpowerVfx: false},
  hit: {state: 'hit', duration: 0.4, loop: false, isSuperpowerVfx: false},
  victory: {state: 'victory', duration: 2.4, loop: true, isSuperpowerVfx: false},
  defeat: {state: 'defeat', duration: 1.15, loop: false, isSuperpowerVfx: false},
  intro: {state: 'intro', duration: 1.2, loop: false, isSuperpowerVfx: false},
  superpower_1: {
    state: 'superpower_1',
    duration: 1.12,
    loop: false,
    impactAtSec: 0.64,
    isSuperpowerVfx: true,
  },
  superpower_2: {
    state: 'superpower_2',
    duration: 1.22,
    loop: false,
    impactAtSec: 0.66,
    isSuperpowerVfx: true,
  },
  superpower_3: {
    state: 'superpower_3',
    duration: 1.38,
    loop: false,
    impactAtSec: 0.76,
    isSuperpowerVfx: true,
  },
};

const RAM_MIXAMO_CHAIN: Array<{name: string; parent: string | null}> = [
  {name: 'mixamorig:Hips', parent: null},
  {name: 'mixamorig:Spine', parent: 'mixamorig:Hips'},
  {name: 'mixamorig:Spine1', parent: 'mixamorig:Spine'},
  {name: 'mixamorig:Spine2', parent: 'mixamorig:Spine1'},
  {name: 'mixamorig:Neck', parent: 'mixamorig:Spine2'},
  {name: 'mixamorig:Head', parent: 'mixamorig:Neck'},
  {name: 'mixamorig:LeftShoulder', parent: 'mixamorig:Spine2'},
  {name: 'mixamorig:LeftArm', parent: 'mixamorig:LeftShoulder'},
  {name: 'mixamorig:LeftForeArm', parent: 'mixamorig:LeftArm'},
  {name: 'mixamorig:LeftHand', parent: 'mixamorig:LeftForeArm'},
  {name: 'mixamorig:RightShoulder', parent: 'mixamorig:Spine2'},
  {name: 'mixamorig:RightArm', parent: 'mixamorig:RightShoulder'},
  {name: 'mixamorig:RightForeArm', parent: 'mixamorig:RightArm'},
  {name: 'mixamorig:RightHand', parent: 'mixamorig:RightForeArm'},
  {name: 'mixamorig:LeftUpLeg', parent: 'mixamorig:Hips'},
  {name: 'mixamorig:LeftLeg', parent: 'mixamorig:LeftUpLeg'},
  {name: 'mixamorig:LeftFoot', parent: 'mixamorig:LeftLeg'},
  {name: 'mixamorig:RightUpLeg', parent: 'mixamorig:Hips'},
  {name: 'mixamorig:RightLeg', parent: 'mixamorig:RightUpLeg'},
  {name: 'mixamorig:RightFoot', parent: 'mixamorig:RightLeg'},
];

interface RamKeyframeSpec {
  t: number;
  hipsOffset?: [number, number, number];
  arrowDrawn?: boolean;
  bones: Record<string, [number, number, number]>;
}

const MULTI_ARROW_TIMELINE: RamKeyframeSpec[] = [
  {
    t: 0.0,
    hipsOffset: [0, 0, 0],
    arrowDrawn: false,
    bones: {
      'mixamorig:Spine': [2, 0, 0],
      'mixamorig:LeftArm': [-12, 0, 14],
      'mixamorig:LeftForeArm': [-22, 0, 8],
      'mixamorig:RightArm': [-14, 0, -14],
      'mixamorig:RightForeArm': [-28, 0, -8],
    },
  },
  {
    t: 0.14,
    hipsOffset: [0, -0.04, 0],
    arrowDrawn: true,
    bones: {
      'mixamorig:Hips': [0, 32, 0],
      'mixamorig:Spine': [4, 28, 0],
      'mixamorig:Spine2': [2, 26, 0],
      'mixamorig:Head': [-2, -24, 0],
      'mixamorig:LeftUpLeg': [-18, 12, 8],
      'mixamorig:LeftLeg': [26, 0, 0],
      'mixamorig:RightUpLeg': [12, -8, -8],
      'mixamorig:RightLeg': [14, 0, 0],
      'mixamorig:LeftArm': [-72, 18, 56],
      'mixamorig:LeftForeArm': [-14, 0, 8],
      'mixamorig:RightArm': [-66, -14, -46],
      'mixamorig:RightForeArm': [-82, -10, -16],
    },
  },
  {
    t: 0.42,
    hipsOffset: [0, -0.055, -0.03],
    arrowDrawn: true,
    bones: {
      'mixamorig:Hips': [0, 38, 0],
      'mixamorig:Spine': [-4, 34, 0],
      'mixamorig:Spine2': [-6, 30, 0],
      'mixamorig:Head': [-2, -28, 0],
      'mixamorig:LeftUpLeg': [-22, 14, 8],
      'mixamorig:LeftLeg': [30, 0, 0],
      'mixamorig:RightUpLeg': [14, -10, -8],
      'mixamorig:RightLeg': [18, 0, 0],
      'mixamorig:LeftArm': [-84, 16, 62],
      'mixamorig:LeftForeArm': [-10, 0, 6],
      'mixamorig:RightArm': [-62, -32, -62],
      'mixamorig:RightForeArm': [-114, -18, -28],
    },
  },
  {
    t: 0.54,
    hipsOffset: [0, -0.045, 0.02],
    arrowDrawn: false,
    bones: {
      'mixamorig:Hips': [0, 32, 0],
      'mixamorig:Spine': [4, 24, 0],
      'mixamorig:Spine2': [6, 18, 0],
      'mixamorig:Head': [-2, -18, 0],
      'mixamorig:LeftUpLeg': [-20, 12, 8],
      'mixamorig:LeftLeg': [26, 0, 0],
      'mixamorig:RightUpLeg': [14, -10, -8],
      'mixamorig:RightLeg': [16, 0, 0],
      'mixamorig:LeftArm': [-86, 14, 62],
      'mixamorig:LeftForeArm': [-8, 0, 6],
      'mixamorig:RightArm': [-46, -54, -56],
      'mixamorig:RightForeArm': [-54, -16, -24],
    },
  },
  {
    t: 0.78,
    hipsOffset: [0, -0.02, 0.02],
    arrowDrawn: false,
    bones: {
      'mixamorig:Hips': [0, 22, 0],
      'mixamorig:Spine': [4, 16, 0],
      'mixamorig:Spine2': [4, 14, 0],
      'mixamorig:Head': [-2, -14, 0],
      'mixamorig:LeftArm': [-74, 10, 46],
      'mixamorig:LeftForeArm': [-16, 0, 8],
      'mixamorig:RightArm': [-32, -32, -38],
      'mixamorig:RightForeArm': [-44, -8, -14],
    },
  },
  {
    t: 1.0,
    hipsOffset: [0, 0, 0],
    arrowDrawn: false,
    bones: {
      'mixamorig:Spine': [2, 0, 0],
      'mixamorig:LeftArm': [-12, 0, 14],
      'mixamorig:LeftForeArm': [-22, 0, 8],
      'mixamorig:RightArm': [-14, 0, -14],
      'mixamorig:RightForeArm': [-28, 0, -8],
    },
  },
];

const COSMIC_DESTRUCTION_TIMELINE: RamKeyframeSpec[] = [
  {
    t: 0.0,
    hipsOffset: [0, 0, 0],
    arrowDrawn: false,
    bones: {
      'mixamorig:Spine': [2, 0, 0],
      'mixamorig:LeftArm': [-12, 0, 14],
      'mixamorig:LeftForeArm': [-22, 0, 8],
      'mixamorig:RightArm': [-14, 0, -14],
      'mixamorig:RightForeArm': [-28, 0, -8],
    },
  },
  {
    t: 0.2,
    hipsOffset: [0, -0.05, 0],
    arrowDrawn: true,
    bones: {
      'mixamorig:Hips': [0, 28, 0],
      'mixamorig:Spine': [6, 22, 0],
      'mixamorig:Spine2': [10, 20, 0],
      'mixamorig:Head': [10, -18, 0],
      'mixamorig:LeftUpLeg': [-20, 10, 8],
      'mixamorig:LeftLeg': [28, 0, 0],
      'mixamorig:RightUpLeg': [12, -8, -8],
      'mixamorig:RightLeg': [16, 0, 0],
      'mixamorig:LeftArm': [-44, 16, 52],
      'mixamorig:LeftForeArm': [-14, 0, 6],
      'mixamorig:RightArm': [-74, -22, -52],
      'mixamorig:RightForeArm': [-104, -14, -20],
    },
  },
  {
    t: 0.45,
    hipsOffset: [0, -0.04, 0.02],
    arrowDrawn: false,
    bones: {
      'mixamorig:Hips': [0, 22, 0],
      'mixamorig:Spine': [12, 16, 0],
      'mixamorig:Spine2': [16, 14, 0],
      'mixamorig:Head': [12, -14, 0],
      'mixamorig:LeftArm': [-48, 12, 54],
      'mixamorig:LeftForeArm': [-12, 0, 6],
      'mixamorig:RightArm': [-42, -48, -50],
      'mixamorig:RightForeArm': [-52, -14, -18],
    },
  },
  {
    t: 0.62,
    hipsOffset: [0, 0.06, 0],
    arrowDrawn: false,
    bones: {
      'mixamorig:Hips': [0, 4, 0],
      'mixamorig:Spine': [-10, 0, 0],
      'mixamorig:Spine2': [-14, 0, 0],
      'mixamorig:Head': [-10, 0, 0],
      'mixamorig:LeftArm': [-118, 0, 42],
      'mixamorig:LeftForeArm': [-22, 0, 12],
      'mixamorig:RightArm': [-124, 0, -42],
      'mixamorig:RightForeArm': [-24, 0, -12],
    },
  },
  {
    t: 0.84,
    hipsOffset: [0, 0.02, 0],
    arrowDrawn: false,
    bones: {
      'mixamorig:Spine': [-4, 0, 0],
      'mixamorig:Spine2': [-6, 0, 0],
      'mixamorig:LeftArm': [-92, 0, 34],
      'mixamorig:LeftForeArm': [-22, 0, 10],
      'mixamorig:RightArm': [-96, 0, -34],
      'mixamorig:RightForeArm': [-22, 0, -10],
    },
  },
  {
    t: 1.0,
    hipsOffset: [0, 0, 0],
    arrowDrawn: false,
    bones: {
      'mixamorig:Spine': [2, 0, 0],
      'mixamorig:LeftArm': [-12, 0, 14],
      'mixamorig:LeftForeArm': [-22, 0, 8],
      'mixamorig:RightArm': [-14, 0, -14],
      'mixamorig:RightForeArm': [-28, 0, -8],
    },
  },
];

const DEG = Math.PI / 180;

function compileRamClipFromTimeline(
  modelRoot: THREE.Group,
  state: ShriRamClipState,
  durationSec: number,
  frames: RamKeyframeSpec[],
): THREE.AnimationClip | null {
  const boneMap = new Map<string, THREE.Object3D>();
  modelRoot.traverse((obj) => {
    if (obj.name && !boneMap.has(obj.name)) {
      boneMap.set(obj.name, obj);
    }
  });
  const getBone = (name: string): THREE.Object3D | undefined =>
    boneMap.get(name) ?? boneMap.get(name.replace(/:/g, ''));

  const hips = getBone('mixamorig:Hips');
  const leftShoulder = getBone('mixamorig:LeftShoulder');
  const rightShoulder = getBone('mixamorig:RightShoulder');
  if (!hips || !leftShoulder || !rightShoulder || frames.length < 2) {
    return null;
  }

  const savedPos = modelRoot.position.clone();
  const savedRot = modelRoot.rotation.clone();
  const savedScale = modelRoot.scale.clone();
  modelRoot.position.set(0, 0, 0);
  modelRoot.rotation.set(0, 0, 0);
  modelRoot.scale.set(1, 1, 1);
  modelRoot.updateMatrixWorld(true);

  const restWorldQ = new Map<string, THREE.Quaternion>();
  const restParentWorldQ = new Map<string, THREE.Quaternion>();
  const restHipsPos = hips.position.clone();

  const lsW = new THREE.Vector3();
  const rsW = new THREE.Vector3();
  leftShoulder.getWorldPosition(lsW);
  rightShoulder.getWorldPosition(rsW);

  const charLeft = new THREE.Vector3().subVectors(lsW, rsW);
  charLeft.y = 0;
  if (charLeft.lengthSq() < 1e-6) charLeft.set(1, 0, 0);
  charLeft.normalize();
  const charUp = new THREE.Vector3(0, 1, 0);
  const charFwd = new THREE.Vector3().crossVectors(charLeft, charUp).normalize();

  for (const {name} of RAM_MIXAMO_CHAIN) {
    const b = getBone(name);
    if (!b) continue;
    const wq = new THREE.Quaternion();
    b.getWorldQuaternion(wq);
    restWorldQ.set(name, wq);

    const pwq = new THREE.Quaternion();
    if (b.parent) b.parent.getWorldQuaternion(pwq);
    restParentWorldQ.set(name, pwq);
  }

  modelRoot.position.copy(savedPos);
  modelRoot.rotation.copy(savedRot);
  modelRoot.scale.copy(savedScale);
  modelRoot.updateMatrixWorld(true);

  const times = frames.map((f) => f.t * durationSec);
  const tracks: THREE.KeyframeTrack[] = [];

  const hipsPosValues: number[] = [];
  const tmpOffset = new THREE.Vector3();
  for (const f of frames) {
    const [ox, oy, oz] = f.hipsOffset ?? [0, 0, 0];
    tmpOffset
      .copy(restHipsPos)
      .addScaledVector(charLeft, ox)
      .addScaledVector(charUp, oy)
      .addScaledVector(charFwd, oz);
    hipsPosValues.push(tmpOffset.x, tmpOffset.y, tmpOffset.z);
  }
  tracks.push(new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, hipsPosValues));

  const qPitch = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const qRoll = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const qWorldTarget = new THREE.Quaternion();
  const qParentInv = new THREE.Quaternion();
  const qLocalTarget = new THREE.Quaternion();

  const boneQuatArrays = new Map<string, {actualName: string; values: number[]}>();
  for (const {name} of RAM_MIXAMO_CHAIN) {
    const b = getBone(name);
    if (b) boneQuatArrays.set(name, {actualName: b.name, values: []});
  }

  for (const f of frames) {
    const frameWorldQ = new Map<string, THREE.Quaternion>();
    for (const {name, parent} of RAM_MIXAMO_CHAIN) {
      const b = getBone(name);
      if (!b) continue;
      const rWQ = restWorldQ.get(name)!;
      const [pDeg, yDeg, rDeg] = f.bones[name] ?? [0, 0, 0];

      qYaw.setFromAxisAngle(charUp, yDeg * DEG);
      qPitch.setFromAxisAngle(charLeft, pDeg * DEG);
      qRoll.setFromAxisAngle(charFwd, rDeg * DEG);
      qDelta.copy(qYaw).multiply(qPitch).multiply(qRoll);

      qWorldTarget.copy(qDelta).multiply(rWQ);
      frameWorldQ.set(name, qWorldTarget.clone());

      const parentWQ = (parent && frameWorldQ.get(parent)) || restParentWorldQ.get(name)!;
      qParentInv.copy(parentWQ).invert();
      qLocalTarget.copy(qParentInv).multiply(qWorldTarget).normalize();

      const arr = boneQuatArrays.get(name)!.values;
      arr.push(qLocalTarget.x, qLocalTarget.y, qLocalTarget.z, qLocalTarget.w);
    }
  }

  for (const {actualName, values} of boneQuatArrays.values()) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${actualName}.quaternion`, times, values));
  }

  const arrowNode = getBone('Hand_R_Weapon');
  if (arrowNode) {
    const arrowScaleValues: number[] = [];
    for (const f of frames) {
      const s = f.arrowDrawn ? 1.0 : 0.0001;
      arrowScaleValues.push(s, s, s);
    }
    tracks.push(
      new THREE.VectorKeyframeTrack(
        `${arrowNode.name}.scale`,
        times,
        arrowScaleValues,
        THREE.InterpolateDiscrete,
      ),
    );
  }

  const clip = new THREE.AnimationClip(`ram_override_${state}`, durationSec, tracks);
  clip.userData = {source: 'procedural_override', state};
  return clip;
}

/**
 * Builds high-fidelity Mixamo override clips for Shri Ram Ji:
 * - `defeat`: Shared 3-beat backward fall & lying flat on back (`sharedDefeatAnim.ts`)
 * - `superpower_2`: Multi-Arrow Attack archery draw & barrage release (replaces old Shadow Storm spin)
 * - `superpower_3`: Cosmic Destruction archery summon (shot + celestial pillar gesture)
 */
export function buildShriRamMixamoOverrideClips(modelRoot: THREE.Group): THREE.AnimationClip[] {
  const out: THREE.AnimationClip[] = [];

  const defeatClip = buildSharedMixamoDefeatClip(modelRoot, SHRI_RAM_CLIP_SPECS.defeat.duration);
  if (defeatClip) out.push(defeatClip);

  const multiArrowClip = compileRamClipFromTimeline(
    modelRoot,
    'superpower_2',
    SHRI_RAM_CLIP_SPECS.superpower_2.duration,
    MULTI_ARROW_TIMELINE,
  );
  if (multiArrowClip) out.push(multiArrowClip);

  const cosmicClip = compileRamClipFromTimeline(
    modelRoot,
    'superpower_3',
    SHRI_RAM_CLIP_SPECS.superpower_3.duration,
    COSMIC_DESTRUCTION_TIMELINE,
  );
  if (cosmicClip) out.push(cosmicClip);

  return out;
}

export interface ShriRamBowControllerHandle {
  leftHandBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  update: () => void;
  dispose: () => void;
}

/**
 * Attaches a dynamic golden bowstring to Shri Ram Ji's Kodanda bow and keeps
 * `Hand_R_Weapon` (Kodanda_Arrow) oriented straight from RightHand through LeftHand's
 * bow shelf whenever an archery clip (`bow_aim`, `attack_basic`, `attack_super`, `superpower_1`,
 * `superpower_2`, `superpower_3`) reveals the arrow (`arrowHolder.scale.x > 0.5`).
 */
export function attachShriRamBowAndArrowController(
  modelRoot: THREE.Group,
): ShriRamBowControllerHandle {
  const findNode = (name: string): THREE.Object3D | undefined =>
    modelRoot.getObjectByName(name) ?? modelRoot.getObjectByName(name.replace(/:/g, ''));

  const leftHandBone = findNode('mixamorig:LeftHand') ?? null;
  const rightHandBone = findNode('mixamorig:RightHand') ?? null;
  const arrowHolder = findNode('Hand_R_Weapon') ?? null;

  const stringGeo = new THREE.CylinderGeometry(0.0038, 0.0038, 1.0, 6);
  const stringMat = new THREE.MeshBasicMaterial({color: '#FDE68A'});
  const topStringMesh = new THREE.Mesh(stringGeo, stringMat);
  const botStringMesh = new THREE.Mesh(stringGeo, stringMat);
  topStringMesh.name = 'Kodanda_String_Top';
  botStringMesh.name = 'Kodanda_String_Bot';
  topStringMesh.frustumCulled = false;
  botStringMesh.frustumCulled = false;

  if (leftHandBone) {
    modelRoot.add(topStringMesh, botStringMesh);
  } else {
    topStringMesh.visible = false;
    botStringMesh.visible = false;
  }

  const localTopTip = new THREE.Vector3(0.112, 0.665, 0.048);
  const localBotTip = new THREE.Vector3(-0.082, -0.875, -0.105);

  const wTop = new THREE.Vector3();
  const wBot = new THREE.Vector3();
  const wMid = new THREE.Vector3();
  const wRight = new THREE.Vector3();
  const wLeftGrip = new THREE.Vector3();
  const segDir = new THREE.Vector3();
  const segMid = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const aimDirWorld = new THREE.Vector3();
  const aimQuatWorld = new THREE.Quaternion();
  const parentQuatWorld = new THREE.Quaternion();
  const segQuat = new THREE.Quaternion();

  const placeSegment = (
    mesh: THREE.Mesh,
    aLocalRoot: THREE.Vector3,
    bLocalRoot: THREE.Vector3,
  ) => {
    segDir.subVectors(bLocalRoot, aLocalRoot);
    const len = segDir.length();
    if (len < 1e-4) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    segDir.divideScalar(len);
    segMid.addVectors(aLocalRoot, bLocalRoot).multiplyScalar(0.5);
    mesh.position.copy(segMid);
    segQuat.setFromUnitVectors(upAxis, segDir);
    mesh.quaternion.copy(segQuat);
    mesh.scale.set(1, len, 1);
  };

  const update = () => {
    if (!leftHandBone) return;
    modelRoot.updateMatrixWorld(true);

    wTop.copy(localTopTip);
    leftHandBone.localToWorld(wTop);
    modelRoot.worldToLocal(wTop);

    wBot.copy(localBotTip);
    leftHandBone.localToWorld(wBot);
    modelRoot.worldToLocal(wBot);

    const arrowDrawn = Boolean(arrowHolder && arrowHolder.scale.x > 0.5 && rightHandBone);
    if (arrowDrawn && rightHandBone && arrowHolder) {
      rightHandBone.getWorldPosition(wRight);
      modelRoot.worldToLocal(wRight);
      placeSegment(topStringMesh, wTop, wRight);
      placeSegment(botStringMesh, wRight, wBot);

      rightHandBone.getWorldPosition(wRight);
      wLeftGrip.set(0.018, 0.04, 0.045);
      leftHandBone.localToWorld(wLeftGrip);
      aimDirWorld.subVectors(wLeftGrip, wRight);
      if (aimDirWorld.lengthSq() > 1e-5) {
        aimDirWorld.normalize();
        aimQuatWorld.setFromUnitVectors(zAxis, aimDirWorld);
        if (arrowHolder.parent) {
          arrowHolder.parent.getWorldQuaternion(parentQuatWorld);
          arrowHolder.quaternion.copy(parentQuatWorld.invert()).multiply(aimQuatWorld);
        }
      }
    } else {
      wMid.addVectors(wTop, wBot).multiplyScalar(0.5);
      placeSegment(topStringMesh, wTop, wMid);
      placeSegment(botStringMesh, wMid, wBot);
      if (arrowHolder) {
        arrowHolder.quaternion.identity();
      }
    }
  };

  const dispose = () => {
    if (topStringMesh.parent) topStringMesh.parent.remove(topStringMesh);
    if (botStringMesh.parent) botStringMesh.parent.remove(botStringMesh);
    stringGeo.dispose();
    stringMat.dispose();
  };

  return {leftHandBone, rightHandBone, update, dispose};
}

// --- Strictly Gated Dark-Purple Magical Superpower VFX ---

export interface ShriRamSuperpowerVfxHandle {
  group: THREE.Group;
  trigger: (mode: ShriRamSuperpowerMode, durationSec: number, impactAtSec: number) => void;
  stop: () => void;
  update: (
    dt: number,
    leftHandAnchor: THREE.Object3D | null,
    rightHandAnchor: THREE.Object3D | null,
    targetWorldPos?: THREE.Vector3 | null,
  ) => void;
  dispose: () => void;
}

function createPurpleMagicSpriteTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([192, 132, 252, 255]);
    const fallbackTex = new THREE.DataTexture(data, 1, 1);
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.needsUpdate = true;
    return fallbackTex;
  }
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const lobes = [
    {ox: 0, oy: 2, r: 44, c0: 'rgba(88, 28, 135, 0.55)', c1: 'rgba(46, 16, 101, 0.0)'},
    {ox: -10, oy: -5, r: 29, c0: 'rgba(126, 34, 206, 0.72)', c1: 'rgba(76, 29, 149, 0.0)'},
    {ox: 10, oy: -4, r: 28, c0: 'rgba(168, 85, 247, 0.78)', c1: 'rgba(88, 28, 135, 0.0)'},
    {ox: 0, oy: -9, r: 22, c0: 'rgba(216, 180, 254, 0.88)', c1: 'rgba(147, 51, 234, 0.0)'},
    {ox: 0, oy: 0, r: 17, c0: 'rgba(243, 232, 255, 1.0)', c1: 'rgba(192, 132, 252, 0.0)'},
  ];
  for (let i = 0; i < lobes.length; i += 1) {
    const l = lobes[i];
    const g = ctx.createRadialGradient(half + l.ox, half + l.oy, 1, half + l.ox, half + l.oy, l.r);
    g.addColorStop(0.0, l.c0);
    g.addColorStop(1.0, l.c1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const MULTI_ARROW_COUNT = 7;

/**
 * Dark-purple magical VFX system strictly gated to Shri Ram Ji's 3 unique superpowers:
 * 1. `superpower_1` — Purple Divine Arrow (condensing bow orb + flying purple divine arrow aimed directly at enemy + impact ring)
 * 2. `superpower_2` — Multi-Arrow Attack (fan/barrage of 7 glowing purple arrows launching together toward the enemy + multi-hit ring)
 * 3. `superpower_3` — Cosmic Destruction (bow singularity -> erupting dark-violet celestial pillar & ground mandala at enemy)
 *
 * Completely hidden (`group.visible = false`) during all 13 non-superpower states.
 */
export function createShriRamSuperpowerVfx(isLowMemMobile: boolean): ShriRamSuperpowerVfxHandle {
  const group = new THREE.Group();
  group.name = 'shri_ram_superpower_vfx';
  group.visible = false;

  const spriteTex = createPurpleMagicSpriteTexture();
  const particleCount = isLowMemMobile ? 36 : 56;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const seeds = new Float32Array(particleCount * 4);

  const cGlow = new THREE.Color('#F3E8FF');
  const cMid = new THREE.Color('#A855F7');
  const cDeep = new THREE.Color('#581C87');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < particleCount; i += 1) {
    const a = (i / particleCount) * Math.PI * 2 + (i % 5) * 0.23;
    const r = 0.24 + ((i * 37) % 100) / 140;
    const sp = 1.7 + ((i * 19) % 100) / 55;
    const h = ((i * 53) % 100) / 100;
    seeds[i * 4] = a;
    seeds[i * 4 + 1] = r;
    seeds[i * 4 + 2] = sp;
    seeds[i * 4 + 3] = h;

    tmpColor.copy(i % 4 === 0 ? cGlow : i % 2 === 0 ? cMid : cDeep);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  const ptsGeo = new THREE.BufferGeometry();
  ptsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  ptsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const ptsMat = new THREE.PointsMaterial({
    size: isLowMemMobile ? 0.52 : 0.6,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(ptsGeo, ptsMat);
  points.frustumCulled = false;
  group.add(points);

  const groundRingGeo = new THREE.RingGeometry(0.48, 1.1, 36);
  groundRingGeo.rotateX(-Math.PI / 2);
  const groundRingMat = new THREE.MeshBasicMaterial({
    color: '#9333EA',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const groundRing = new THREE.Mesh(groundRingGeo, groundRingMat);
  groundRing.position.y = 0.06;
  group.add(groundRing);

  const vortexTorusGeo = new THREE.TorusGeometry(0.86, 0.068, 8, 36);
  vortexTorusGeo.rotateX(Math.PI / 2);
  const vortexTorusMat = new THREE.MeshBasicMaterial({
    color: '#C084FC',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vortexTorus = new THREE.Mesh(vortexTorusGeo, vortexTorusMat);
  vortexTorus.position.y = 0.95;
  group.add(vortexTorus);

  const outerHaloMat = new THREE.MeshBasicMaterial({
    color: '#4C1D95',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerHalo = new THREE.Mesh(vortexTorusGeo, outerHaloMat);
  outerHalo.position.y = 0.16;
  group.add(outerHalo);

  const pillarGeo = new THREE.CylinderGeometry(0.4, 1.15, 3.5, 18, 1, true);
  const pillarMat = new THREE.MeshBasicMaterial({
    color: '#7E22CE',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.y = 1.75;
  group.add(pillar);

  const orbGeo = new THREE.SphereGeometry(0.22, 12, 10);
  const orbMat = new THREE.MeshBasicMaterial({
    color: '#D8B4FE',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bowOrb = new THREE.Mesh(orbGeo, orbMat);
  group.add(bowOrb);

  // Single Purple Divine Arrow (superpower_1)
  const divineArrowGroup = new THREE.Group();
  const arrowBeamGeo = new THREE.CylinderGeometry(0.04, 0.085, 1.45, 8);
  arrowBeamGeo.rotateX(Math.PI / 2);
  const arrowBeamMat = new THREE.MeshBasicMaterial({
    color: '#C084FC',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arrowBeam = new THREE.Mesh(arrowBeamGeo, arrowBeamMat);
  const arrowTipGeo = new THREE.ConeGeometry(0.13, 0.34, 8);
  arrowTipGeo.rotateX(Math.PI / 2);
  const arrowTipMat = new THREE.MeshBasicMaterial({
    color: '#F3E8FF',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arrowTip = new THREE.Mesh(arrowTipGeo, arrowTipMat);
  arrowTip.position.z = 0.84;
  divineArrowGroup.add(arrowBeam, arrowTip);
  divineArrowGroup.visible = false;
  group.add(divineArrowGroup);

  // Pre-allocated pool of 7 glowing purple arrows for Multi-Arrow Attack (superpower_2)
  const multiShaftGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.96, 6);
  multiShaftGeo.rotateX(Math.PI / 2);
  const multiTipGeo = new THREE.ConeGeometry(0.068, 0.22, 6);
  multiTipGeo.rotateX(Math.PI / 2);
  const multiFletchGeo = new THREE.BoxGeometry(0.12, 0.014, 0.18);

  const multiShaftMat = new THREE.MeshBasicMaterial({
    color: '#C084FC',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const multiTipMat = new THREE.MeshBasicMaterial({
    color: '#F3E8FF',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const multiFletchMat = new THREE.MeshBasicMaterial({
    color: '#7E22CE',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const multiArrowsGroup = new THREE.Group();
  multiArrowsGroup.name = 'multi_arrow_barrage';
  multiArrowsGroup.visible = false;
  const multiArrows: THREE.Group[] = [];
  for (let i = 0; i < MULTI_ARROW_COUNT; i += 1) {
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(multiShaftGeo, multiShaftMat);
    const tip = new THREE.Mesh(multiTipGeo, multiTipMat);
    tip.position.z = 0.56;
    const fletchA = new THREE.Mesh(multiFletchGeo, multiFletchMat);
    fletchA.position.z = -0.44;
    const fletchB = new THREE.Mesh(multiFletchGeo, multiFletchMat);
    fletchB.position.z = -0.44;
    fletchB.rotation.z = Math.PI / 2;
    arrow.add(shaft, tip, fletchA, fletchB);
    arrow.frustumCulled = false;
    multiArrows.push(arrow);
    multiArrowsGroup.add(arrow);
  }
  group.add(multiArrowsGroup);

  let active = false;
  let mode: ShriRamSuperpowerMode = 'superpower_1';
  let elapsed = 0;
  let duration = 1.12;
  let impactAt = 0.64;

  const anchorWorldPos = new THREE.Vector3();
  const leftWorldPos = new THREE.Vector3();
  const localHandPos = new THREE.Vector3();
  const localBowPos = new THREE.Vector3();
  const targetLocal = new THREE.Vector3(0, 0, 2.2);
  const flightOrigin = new THREE.Vector3();
  const flightDest = new THREE.Vector3();
  const flightDir = new THREE.Vector3();
  const flightNext = new THREE.Vector3();
  const arrowRight = new THREE.Vector3();
  const zForward = new THREE.Vector3(0, 0, 1);
  const worldUp = new THREE.Vector3(0, 1, 0);

  const stop = () => {
    active = false;
    elapsed = 0;
    group.visible = false;
    ptsMat.opacity = 0;
    groundRingMat.opacity = 0;
    vortexTorusMat.opacity = 0;
    outerHaloMat.opacity = 0;
    pillarMat.opacity = 0;
    orbMat.opacity = 0;
    arrowBeamMat.opacity = 0;
    arrowTipMat.opacity = 0;
    multiShaftMat.opacity = 0;
    multiTipMat.opacity = 0;
    multiFletchMat.opacity = 0;
    divineArrowGroup.visible = false;
    multiArrowsGroup.visible = false;
    pillar.visible = false;
    vortexTorus.visible = false;
    outerHalo.visible = false;
    bowOrb.visible = false;
  };

  const trigger = (
    nextMode: ShriRamSuperpowerMode,
    durationSec: number,
    impactAtSec: number,
  ) => {
    mode = nextMode;
    duration = Math.max(0.4, durationSec);
    impactAt = Math.min(duration * 0.9, Math.max(0.08, impactAtSec));
    elapsed = 0;
    active = true;
    group.visible = true;
  };

  const orientAlongDir = (obj: THREE.Object3D, dir: THREE.Vector3) => {
    if (dir.lengthSq() > 1e-6) {
      flightNext.copy(dir).normalize();
      obj.quaternion.setFromUnitVectors(zForward, flightNext);
    }
  };

  const update = (
    dt: number,
    leftHandAnchor: THREE.Object3D | null,
    rightHandAnchor: THREE.Object3D | null,
    targetWorldPos?: THREE.Vector3 | null,
  ) => {
    if (!active) return;
    elapsed += Math.min(dt, 0.05);
    const t = elapsed / duration;
    if (t >= 1) {
      stop();
      return;
    }

    if (targetWorldPos && group.parent) {
      targetLocal.copy(targetWorldPos);
      group.worldToLocal(targetLocal);
    } else {
      targetLocal.set(0, 0, 2.2);
    }

    const posArr = ptsGeo.getAttribute('position') as THREE.BufferAttribute;
    const isImpactPhase = elapsed >= impactAt;
    const postImpactT = isImpactPhase
      ? Math.min(1, (elapsed - impactAt) / Math.max(0.12, duration - impactAt))
      : 0;
    const chargeT = Math.min(1, elapsed / Math.max(0.12, impactAt));
    const envelope = isImpactPhase
      ? Math.max(0, 1 - postImpactT * 0.95)
      : Math.sin(chargeT * Math.PI * 0.5);

    if (leftHandAnchor && group.parent) {
      leftHandAnchor.getWorldPosition(leftWorldPos);
      localBowPos.copy(leftWorldPos);
      group.worldToLocal(localBowPos);
    } else {
      localBowPos.set(0.12, 1.42, 0.42);
    }

    if (rightHandAnchor && group.parent) {
      rightHandAnchor.getWorldPosition(anchorWorldPos);
      localHandPos.copy(anchorWorldPos);
      group.worldToLocal(localHandPos);
    } else {
      localHandPos.set(-0.2, 1.4, 0.0);
    }

    flightOrigin.copy(localBowPos);
    flightDest.set(targetLocal.x, 1.2, targetLocal.z);
    flightDir.subVectors(flightDest, flightOrigin);
    if (flightDir.lengthSq() < 1e-4) flightDir.set(0, 0, 1);
    const flatDirLen = Math.hypot(flightDir.x, flightDir.z);
    if (flatDirLen > 1e-4) {
      arrowRight.set(flightDir.z / flatDirLen, 0, -flightDir.x / flatDirLen);
    } else {
      arrowRight.set(1, 0, 0);
    }

    if (mode === 'superpower_1') {
      // 1. PURPLE DIVINE ARROW: Condenses glowing violet orb on drawn Kodanda -> launches streaking purple beam straight to ENEMY
      multiArrowsGroup.visible = false;
      pillar.visible = false;
      outerHalo.visible = false;

      if (!isImpactPhase) {
        bowOrb.visible = true;
        bowOrb.position.lerpVectors(localHandPos, localBowPos, 0.68);
        bowOrb.scale.setScalar(0.45 + chargeT * 0.95 + Math.sin(elapsed * 22) * 0.12);
        orbMat.opacity = chargeT * 0.88;

        vortexTorus.visible = true;
        vortexTorus.position.copy(localBowPos);
        vortexTorus.rotation.set(0, 0, elapsed * 6.5);
        vortexTorus.scale.setScalar(0.32 + (1 - chargeT) * 0.45);
        vortexTorusMat.opacity = chargeT * 0.72;

        divineArrowGroup.visible = true;
        divineArrowGroup.position.copy(localBowPos);
        orientAlongDir(divineArrowGroup, flightDir);
        divineArrowGroup.scale.set(0.45, 0.45, 0.5 + chargeT * 0.45);
        arrowBeamMat.opacity = chargeT * 0.75;
        arrowTipMat.opacity = chargeT * 0.92;

        for (let i = 0; i < particleCount; i += 1) {
          const a = seeds[i * 4] + elapsed * 3.8;
          const r = seeds[i * 4 + 1] * (1.0 - chargeT * 0.68);
          const h0 = seeds[i * 4 + 3];
          posArr.setXYZ(
            i,
            localBowPos.x + Math.cos(a) * r,
            localBowPos.y + (h0 - 0.5) * r * 1.1,
            localBowPos.z + Math.sin(a) * r,
          );
        }
        groundRing.position.set(0, 0.06, 0);
        groundRing.scale.setScalar(0.48 + chargeT * 0.45);
        groundRingMat.opacity = chargeT * 0.42;
      } else {
        bowOrb.visible = false;

        const travelRatio = Math.min(1, postImpactT * 1.6);
        divineArrowGroup.visible = postImpactT < 0.78;
        divineArrowGroup.position.lerpVectors(flightOrigin, flightDest, travelRatio);
        orientAlongDir(divineArrowGroup, flightDir);
        divineArrowGroup.scale.set(0.95 + postImpactT * 0.35, 0.95 + postImpactT * 0.35, 1.3);
        arrowBeamMat.opacity = (1 - postImpactT) * 0.95;
        arrowTipMat.opacity = (1 - postImpactT) * 1.0;

        vortexTorus.visible = true;
        vortexTorus.position.set(targetLocal.x, 1.15, targetLocal.z);
        vortexTorus.rotation.set(Math.PI * 0.2, elapsed * 6, 0);
        vortexTorus.scale.setScalar(0.45 + postImpactT * 1.95);
        vortexTorusMat.opacity = (1 - postImpactT) * 0.85;

        groundRing.position.set(targetLocal.x, 0.07, targetLocal.z);
        groundRing.scale.setScalar(0.8 + postImpactT * 2.4);
        groundRingMat.opacity = (1 - postImpactT) * 0.85;

        for (let i = 0; i < particleCount; i += 1) {
          const a = seeds[i * 4] + elapsed * 7.0;
          const trail = seeds[i * 4 + 3];
          const r = 0.14 + seeds[i * 4 + 1] * (0.4 + postImpactT * 1.1);
          const pFrac = Math.max(0, travelRatio - trail * 0.35);
          flightNext.lerpVectors(flightOrigin, flightDest, pFrac);
          posArr.setXYZ(
            i,
            flightNext.x + Math.cos(a) * r,
            flightNext.y + Math.sin(a) * r,
            flightNext.z + Math.sin(a) * r * 0.4,
          );
        }
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.92;
    } else if (mode === 'superpower_2') {
      // 2. MULTI-ARROW ATTACK: Charge fanned purple arrows on bow -> launch 7-arrow purple barrage straight toward ENEMY
      divineArrowGroup.visible = false;
      pillar.visible = false;
      outerHalo.visible = false;

      multiArrowsGroup.visible = true;

      if (!isImpactPhase) {
        bowOrb.visible = true;
        bowOrb.position.copy(localBowPos);
        bowOrb.scale.setScalar(0.5 + chargeT * 0.85);
        orbMat.opacity = chargeT * 0.85;

        vortexTorus.visible = true;
        vortexTorus.position.copy(localBowPos);
        vortexTorus.rotation.set(0, 0, elapsed * 5.2);
        vortexTorus.scale.setScalar(0.45 + (1 - chargeT) * 0.5);
        vortexTorusMat.opacity = chargeT * 0.72;

        // Fan 7 spectral arrows ready at bow tip during draw
        multiShaftMat.opacity = chargeT * 0.9;
        multiTipMat.opacity = chargeT * 0.98;
        multiFletchMat.opacity = chargeT * 0.82;
        for (let i = 0; i < MULTI_ARROW_COUNT; i += 1) {
          const offsetIdx = i - (MULTI_ARROW_COUNT - 1) * 0.5;
          const fanAngle = offsetIdx * 0.14;
          const a = multiArrows[i];
          a.position
            .copy(localBowPos)
            .addScaledVector(arrowRight, offsetIdx * 0.085)
            .addScaledVector(worldUp, Math.abs(offsetIdx) * -0.025 + chargeT * 0.04);
          flightNext
            .copy(flightDir)
            .addScaledVector(arrowRight, Math.sin(fanAngle) * 1.4)
            .addScaledVector(worldUp, 0.06);
          orientAlongDir(a, flightNext);
          a.scale.setScalar(0.68 + chargeT * 0.34);
        }

        for (let i = 0; i < particleCount; i += 1) {
          const a = seeds[i * 4] + elapsed * 4.5;
          const r = seeds[i * 4 + 1] * (1.1 - chargeT * 0.65);
          const h0 = seeds[i * 4 + 3];
          posArr.setXYZ(
            i,
            localBowPos.x + Math.cos(a) * r,
            localBowPos.y + (h0 - 0.5) * r * 1.1,
            localBowPos.z + Math.sin(a) * r,
          );
        }
        groundRing.position.set(0, 0.06, 0);
        groundRing.scale.setScalar(0.5 + chargeT * 0.65);
        groundRingMat.opacity = chargeT * 0.55;
      } else {
        bowOrb.visible = false;

        // Barrage flight: 7 arrows streaking together from bow toward enemy with staggered spread & crisp arc
        const fade = Math.max(0, 1 - Math.max(0, postImpactT - 0.55) / 0.45);
        multiShaftMat.opacity = fade * 0.96;
        multiTipMat.opacity = fade * 1.0;
        multiFletchMat.opacity = fade * 0.88;

        for (let i = 0; i < MULTI_ARROW_COUNT; i += 1) {
          const offsetIdx = i - (MULTI_ARROW_COUNT - 1) * 0.5;
          const stagger = Math.abs(offsetIdx) * 0.045;
          const rawProgress = Math.max(0, postImpactT - stagger);
          const travel = Math.min(1, rawProgress * 1.85);
          const arcY = Math.sin(travel * Math.PI) * (0.16 + (i % 3) * 0.08);
          const spreadFactor = Math.sin(travel * Math.PI) * 0.58 + (1 - travel) * 0.12;
          const a = multiArrows[i];

          a.position.lerpVectors(flightOrigin, flightDest, travel);
          a.position.addScaledVector(arrowRight, offsetIdx * 0.34 * spreadFactor);
          a.position.y += arcY + (offsetIdx % 2 === 0 ? 0.08 : -0.05) * spreadFactor;

          flightNext
            .copy(flightDir)
            .addScaledVector(arrowRight, offsetIdx * 0.28 * (1 - travel * 1.35))
            .addScaledVector(worldUp, Math.cos(travel * Math.PI) * 0.32);
          orientAlongDir(a, flightNext);
          a.scale.set(1.0, 1.0, 1.15);
        }

        // Purple barrage impact burst at enemy target
        vortexTorus.visible = true;
        vortexTorus.position.set(targetLocal.x, 1.15, targetLocal.z);
        vortexTorus.rotation.set(Math.sin(elapsed * 4) * 0.25, elapsed * 8, 0);
        vortexTorus.scale.setScalar(0.65 + postImpactT * 1.85);
        vortexTorusMat.opacity = (1 - postImpactT) * 0.88;

        groundRing.position.set(targetLocal.x, 0.07, targetLocal.z);
        groundRing.scale.setScalar(0.9 + postImpactT * 2.5);
        groundRingMat.opacity = (1 - postImpactT) * 0.88;

        for (let i = 0; i < particleCount; i += 1) {
          const arrowSlot = i % MULTI_ARROW_COUNT;
          const a = seeds[i * 4] + elapsed * 8.5;
          const r = 0.08 + seeds[i * 4 + 1] * (0.25 + postImpactT * 0.85);
          const arrowPos = multiArrows[arrowSlot].position;
          posArr.setXYZ(
            i,
            arrowPos.x + Math.cos(a) * r * 0.5,
            arrowPos.y + Math.sin(a) * r * 0.5,
            arrowPos.z + (seeds[i * 4 + 3] - 0.5) * 0.65,
          );
        }
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.94;
    } else {
      // 3. COSMIC DESTRUCTION: Bow singularity orb -> dark-purple celestial pillar & mandala erupting directly over ENEMY
      divineArrowGroup.visible = false;
      multiArrowsGroup.visible = false;

      if (!isImpactPhase) {
        bowOrb.visible = true;
        bowOrb.position.set(0, 1.55 + chargeT * 0.55, 0.25);
        bowOrb.scale.setScalar(0.55 + chargeT * 1.15);
        orbMat.opacity = chargeT * 0.9;

        groundRing.position.set(0, 0.06, 0);
        groundRing.scale.setScalar(0.5 + chargeT * 0.7);
        groundRingMat.opacity = chargeT * 0.48;

        outerHalo.visible = true;
        outerHalo.position.set(0, 0.18, 0);
        outerHalo.rotation.set(0, 0, elapsed * 5.2);
        outerHalo.scale.setScalar(0.6 + chargeT * 0.8);
        outerHaloMat.opacity = chargeT * 0.75;

        vortexTorus.visible = false;
        pillar.visible = false;

        for (let i = 0; i < particleCount; i += 1) {
          const a = seeds[i * 4] + elapsed * 2.4;
          const r = seeds[i * 4 + 1] * (1.45 - chargeT * 0.55);
          const y = 0.12 + ((seeds[i * 4 + 3] + elapsed * seeds[i * 4 + 2] * 0.8) % 1) * 2.55;
          posArr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
        }
      } else {
        bowOrb.visible = false;

        groundRing.position.set(targetLocal.x, 0.07, targetLocal.z);
        groundRing.scale.setScalar(0.95 + postImpactT * 3.1);
        groundRingMat.opacity = (1 - postImpactT) * 0.94;

        outerHalo.visible = true;
        outerHalo.position.set(targetLocal.x, 0.18, targetLocal.z);
        outerHalo.rotation.set(0, 0, elapsed * 5.2);
        outerHalo.scale.setScalar(1.1 + postImpactT * 2.4);
        outerHaloMat.opacity = (1 - postImpactT) * 0.84;

        vortexTorus.visible = true;
        vortexTorus.position.set(targetLocal.x, 0.5 + postImpactT * 1.6, targetLocal.z);
        vortexTorus.rotation.set(0, 0, -elapsed * 7.5);
        vortexTorus.scale.setScalar(0.8 + postImpactT * 2.0);
        vortexTorusMat.opacity = (1 - postImpactT) * 0.85;

        pillar.visible = true;
        pillar.position.set(targetLocal.x, 1.75, targetLocal.z);
        pillar.scale.set(
          0.72 + postImpactT * 1.45,
          0.95 + (1 - postImpactT) * 0.55,
          0.72 + postImpactT * 1.45,
        );
        pillarMat.opacity = (1 - postImpactT) * 0.72;

        for (let i = 0; i < particleCount; i += 1) {
          const a = seeds[i * 4] + elapsed * 3.6;
          const r = seeds[i * 4 + 1] * 0.75 + postImpactT * (2.2 + seeds[i * 4 + 2] * 0.5);
          const y = Math.max(0.08, (1 - postImpactT) * 2.4 * seeds[i * 4 + 3] + Math.sin(postImpactT * Math.PI) * 1.25);
          posArr.setXYZ(i, targetLocal.x + Math.cos(a) * r, y, targetLocal.z + Math.sin(a) * r);
        }
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.95;
    }
  };

  const dispose = () => {
    stop();
    ptsGeo.dispose();
    ptsMat.dispose();
    groundRingGeo.dispose();
    groundRingMat.dispose();
    vortexTorusGeo.dispose();
    vortexTorusMat.dispose();
    outerHaloMat.dispose();
    pillarGeo.dispose();
    pillarMat.dispose();
    orbGeo.dispose();
    orbMat.dispose();
    arrowBeamGeo.dispose();
    arrowBeamMat.dispose();
    arrowTipGeo.dispose();
    arrowTipMat.dispose();
    multiShaftGeo.dispose();
    multiTipGeo.dispose();
    multiFletchGeo.dispose();
    multiShaftMat.dispose();
    multiTipMat.dispose();
    multiFletchMat.dispose();
    spriteTex.dispose();
  };

  return {group, trigger, stop, update, dispose};
}
