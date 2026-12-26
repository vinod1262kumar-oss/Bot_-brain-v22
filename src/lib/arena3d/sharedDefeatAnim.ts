/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Shared Defeat Animation Standard across ALL Bot_ brain characters.
 * Follows the approved 3-beat defeat sequence:
 *   1. Hit-stagger & loss of balance
 *   2. Smooth backward tip/collapse toward the arena floor
 *   3. Lying flat on back on the ground with zero teleportation, floating, or floor clipping
 */

export const SHARED_DEFEAT_DURATION_SEC = 1.15;

export interface SharedDefeatKeyframes {
  t: number;
  hipDropFraction: number; // 0 = standing hips Y, 1 = grounded resting hips Y
  forwardMeters: number; // +forward / -backward along charFwd
  hipsAnglesDeg: [number, number, number]; // [pitch, yaw, roll]
  spineAnglesDeg: [number, number, number];
  spine2AnglesDeg: [number, number, number];
  headAnglesDeg: [number, number, number];
  leftArmAnglesDeg: [number, number, number];
  leftForeArmAnglesDeg: [number, number, number];
  rightArmAnglesDeg: [number, number, number];
  rightForeArmAnglesDeg: [number, number, number];
  leftUpLegAnglesDeg: [number, number, number];
  leftLegAnglesDeg: [number, number, number];
  rightUpLegAnglesDeg: [number, number, number];
  rightLegAnglesDeg: [number, number, number];
}

/**
 * Shared pose timeline: standing -> stagger backward -> falling backward -> lying flat on back.
 * Negative pitch around charLeft tilts backward so hips at -88 deg place torso & legs flat along the ground.
 */
export const SHARED_DEFEAT_FRAMES: SharedDefeatKeyframes[] = [
  {
    t: 0.0,
    hipDropFraction: 0.0,
    forwardMeters: 0.0,
    hipsAnglesDeg: [0, 0, 0],
    spineAnglesDeg: [2, 0, 0],
    spine2AnglesDeg: [2, 0, 0],
    headAnglesDeg: [-2, 0, 0],
    leftArmAnglesDeg: [-8, 0, 14],
    leftForeArmAnglesDeg: [-26, 0, 10],
    rightArmAnglesDeg: [-12, 0, -14],
    rightForeArmAnglesDeg: [-30, 0, -10],
    leftUpLegAnglesDeg: [-4, 0, 4],
    leftLegAnglesDeg: [6, 0, 0],
    rightUpLegAnglesDeg: [-4, 0, -4],
    rightLegAnglesDeg: [6, 0, 0],
  },
  {
    t: 0.24,
    hipDropFraction: 0.08,
    forwardMeters: -0.06,
    hipsAnglesDeg: [-16, -6, 0],
    spineAnglesDeg: [-14, -4, 0],
    spine2AnglesDeg: [-18, -6, 0],
    headAnglesDeg: [-14, 4, 0],
    leftArmAnglesDeg: [-36, 0, 32],
    leftForeArmAnglesDeg: [-38, 0, 16],
    rightArmAnglesDeg: [-38, 0, -34],
    rightForeArmAnglesDeg: [-40, 0, -16],
    leftUpLegAnglesDeg: [-22, 0, 6],
    leftLegAnglesDeg: [14, 0, 0],
    rightUpLegAnglesDeg: [-16, 0, -6],
    rightLegAnglesDeg: [10, 0, 0],
  },
  {
    t: 0.56,
    hipDropFraction: 0.28,
    forwardMeters: -0.24,
    hipsAnglesDeg: [-52, -4, 0],
    spineAnglesDeg: [-48, -4, 0],
    spine2AnglesDeg: [-46, -4, 0],
    headAnglesDeg: [-34, 4, 0],
    leftArmAnglesDeg: [-56, 0, 46],
    leftForeArmAnglesDeg: [-42, 0, 24],
    rightArmAnglesDeg: [-58, 0, -48],
    rightForeArmAnglesDeg: [-44, 0, -24],
    leftUpLegAnglesDeg: [-58, 0, 8],
    leftLegAnglesDeg: [-18, 0, 0],
    rightUpLegAnglesDeg: [-54, 0, -8],
    rightLegAnglesDeg: [-22, 0, 0],
  },
  {
    t: 0.84,
    hipDropFraction: 0.88,
    forwardMeters: -0.44,
    hipsAnglesDeg: [-86, -3, 0],
    spineAnglesDeg: [-84, -3, 0],
    spine2AnglesDeg: [-82, -3, 0],
    headAnglesDeg: [-72, 2, 0],
    leftArmAnglesDeg: [-76, 0, 52],
    leftForeArmAnglesDeg: [-78, 0, 36],
    rightArmAnglesDeg: [-76, 0, -52],
    rightForeArmAnglesDeg: [-78, 0, -36],
    leftUpLegAnglesDeg: [-80, 0, 8],
    leftLegAnglesDeg: [-68, 0, 0],
    rightUpLegAnglesDeg: [-82, 0, -8],
    rightLegAnglesDeg: [-72, 0, 0],
  },
  {
    t: 1.0,
    hipDropFraction: 1.0,
    forwardMeters: -0.46,
    hipsAnglesDeg: [-88, -2, 0],
    spineAnglesDeg: [-86, -2, 0],
    spine2AnglesDeg: [-85, -2, 0],
    headAnglesDeg: [-78, 2, 0],
    leftArmAnglesDeg: [-82, 0, 46],
    leftForeArmAnglesDeg: [-84, 0, 34],
    rightArmAnglesDeg: [-82, 0, -46],
    rightForeArmAnglesDeg: [-84, 0, -34],
    leftUpLegAnglesDeg: [-84, 0, 7],
    leftLegAnglesDeg: [-78, 0, 0],
    rightUpLegAnglesDeg: [-85, 0, -7],
    rightLegAnglesDeg: [-80, 0, 0],
  },
];

const MIXAMO_CHAIN: Array<{name: string; parent: string | null}> = [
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

const DEG = Math.PI / 180;

/**
 * Generates a unified Mixamo defeat AnimationClip directly on the character's true rest skeleton,
 * scaling the vertical drop dynamically from the character's real pelvis height and converting into
 * hips.parent's local space so EVERY character falls backward cleanly without sinking or floating.
 */
export function buildSharedMixamoDefeatClip(
  modelRoot: THREE.Group,
  durationSec = SHARED_DEFEAT_DURATION_SEC,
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
  if (!hips || !leftShoulder || !rightShoulder) {
    return null;
  }

  const savedParent = modelRoot.parent;
  const savedPos = modelRoot.position.clone();
  const savedRot = modelRoot.rotation.clone();
  const savedScale = modelRoot.scale.clone();

  const restWorldQ = new Map<string, THREE.Quaternion>();
  const restParentWorldQ = new Map<string, THREE.Quaternion>();
  const hipsParentInv = new THREE.Matrix4();
  const lsW = new THREE.Vector3();
  const rsW = new THREE.Vector3();
  const hipsW = new THREE.Vector3();
  let floorY = 0;
  let charHeight = 1.7;
  let pelvisClearance = charHeight * 0.11;
  let hipsHeightAboveFloor = 0.9;
  let maxHipDrop = 0.7;
  let forwardScale = 1.0;
  const charLeft = new THREE.Vector3(1, 0, 0);
  const charUp = new THREE.Vector3(0, 1, 0);
  const charFwd = new THREE.Vector3(0, 0, 1);

  try {
    // Measure purely in unscaled modelRoot space regardless of parent pivot scale/rotation
    modelRoot.parent = null;
    modelRoot.position.set(0, 0, 0);
    modelRoot.rotation.set(0, 0, 0);
    modelRoot.scale.set(1, 1, 1);
    modelRoot.updateMatrixWorld(true);

    if (hips.parent) {
      hipsParentInv.copy(hips.parent.matrixWorld).invert();
    }

    leftShoulder.getWorldPosition(lsW);
    rightShoulder.getWorldPosition(rsW);
    hips.getWorldPosition(hipsW);

    // Measure actual model floor height in modelRoot local space so grounded pelvis rests cleanly above y=0
    const localBox = new THREE.Box3().setFromObject(modelRoot);
    floorY = Number.isFinite(localBox.min.y) ? localBox.min.y : 0;
    charHeight =
      Number.isFinite(localBox.max.y) && Number.isFinite(localBox.min.y)
        ? Math.max(0.75, localBox.max.y - localBox.min.y)
        : 1.7;
    pelvisClearance = charHeight * 0.11;
    hipsHeightAboveFloor = Math.max(0.25, hipsW.y - floorY);
    maxHipDrop = Math.max(0.2, hipsHeightAboveFloor - pelvisClearance);
    forwardScale = charHeight / 1.8;

    charLeft.subVectors(lsW, rsW);
    charLeft.y = 0;
    if (charLeft.lengthSq() < 1e-6) charLeft.set(1, 0, 0);
    charLeft.normalize();
    charFwd.crossVectors(charLeft, charUp).normalize();

    for (const {name} of MIXAMO_CHAIN) {
      const b = getBone(name);
      if (!b) continue;
      const wq = new THREE.Quaternion();
      b.getWorldQuaternion(wq);
      restWorldQ.set(name, wq);

      const pwq = new THREE.Quaternion();
      if (b.parent) b.parent.getWorldQuaternion(pwq);
      restParentWorldQ.set(name, pwq);
    }
  } finally {
    modelRoot.parent = savedParent;
    modelRoot.position.copy(savedPos);
    modelRoot.rotation.copy(savedRot);
    modelRoot.scale.copy(savedScale);
    if (savedParent) {
      savedParent.updateMatrixWorld(true);
    } else {
      modelRoot.updateMatrixWorld(true);
    }
  }

  const times = SHARED_DEFEAT_FRAMES.map((f) => f.t * durationSec);
  const tracks: THREE.KeyframeTrack[] = [];

  const hipsPosValues: number[] = [];
  const tmpWorldPos = new THREE.Vector3();
  for (const f of SHARED_DEFEAT_FRAMES) {
    tmpWorldPos
      .copy(hipsW)
      .addScaledVector(charUp, -f.hipDropFraction * maxHipDrop)
      .addScaledVector(charFwd, f.forwardMeters * forwardScale)
      .applyMatrix4(hipsParentInv);
    hipsPosValues.push(tmpWorldPos.x, tmpWorldPos.y, tmpWorldPos.z);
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
  for (const {name} of MIXAMO_CHAIN) {
    const b = getBone(name);
    if (b) boneQuatArrays.set(name, {actualName: b.name, values: []});
  }

  const getAnglesForBone = (f: SharedDefeatKeyframes, name: string): [number, number, number] => {
    switch (name) {
      case 'mixamorig:Hips':
        return f.hipsAnglesDeg;
      case 'mixamorig:Spine':
        return f.spineAnglesDeg;
      case 'mixamorig:Spine1':
        return [
          (f.spineAnglesDeg[0] + f.spine2AnglesDeg[0]) * 0.5,
          (f.spineAnglesDeg[1] + f.spine2AnglesDeg[1]) * 0.5,
          0,
        ];
      case 'mixamorig:Spine2':
        return f.spine2AnglesDeg;
      case 'mixamorig:Neck':
      case 'mixamorig:Head':
        return f.headAnglesDeg;
      case 'mixamorig:LeftArm':
        return f.leftArmAnglesDeg;
      case 'mixamorig:LeftForeArm':
        return f.leftForeArmAnglesDeg;
      case 'mixamorig:RightArm':
        return f.rightArmAnglesDeg;
      case 'mixamorig:RightForeArm':
        return f.rightForeArmAnglesDeg;
      case 'mixamorig:LeftUpLeg':
        return f.leftUpLegAnglesDeg;
      case 'mixamorig:LeftLeg':
        return f.leftLegAnglesDeg;
      case 'mixamorig:RightUpLeg':
        return f.rightUpLegAnglesDeg;
      case 'mixamorig:RightLeg':
        return f.rightLegAnglesDeg;
      default:
        return [0, 0, 0];
    }
  };

  for (const f of SHARED_DEFEAT_FRAMES) {
    const frameWorldQ = new Map<string, THREE.Quaternion>();
    for (const {name, parent} of MIXAMO_CHAIN) {
      const b = getBone(name);
      if (!b) continue;
      const rWQ = restWorldQ.get(name)!;
      const [pDeg, yDeg, rDeg] = getAnglesForBone(f, name);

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

  // Hide any held arrows cleanly if Hand_R_Weapon exists (e.g. Shri Ram Ji)
  const arrowNode = getBone('Hand_R_Weapon');
  if (arrowNode) {
    const hiddenScale = times.flatMap(() => [0.0001, 0.0001, 0.0001]);
    tracks.push(new THREE.VectorKeyframeTrack(`${arrowNode.name}.scale`, times, hiddenScale));
  }

  const clip = new THREE.AnimationClip('shared_defeat', durationSec, tracks);
  clip.userData = {source: 'procedural_shared_defeat', state: 'defeat'};
  return clip;
}
