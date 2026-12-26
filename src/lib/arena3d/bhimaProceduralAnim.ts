/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {buildSharedMixamoDefeatClip, SHARED_DEFEAT_DURATION_SEC} from './sharedDefeatAnim';

/**
 * Metadata distinguishing temporary procedural Mixamo-bone clips
 * from genuinely imported GLB clips (Walk / Run).
 */
export interface ProceduralClipSpec {
  state:
    | 'idle'
    | 'intro'
    | 'jump'
    | 'landing'
    | 'attack_basic'
    | 'attack_super'
    | 'defend'
    | 'hit'
    | 'victory'
    | 'defeat'
    | 'superpower_1'
    | 'superpower_2';
  duration: number;
  loop: boolean;
  impactAtSec?: number;
  isSuperpowerVfx: boolean;
}

export const BHIMA_PROCEDURAL_CLIP_SPECS: Record<ProceduralClipSpec['state'], ProceduralClipSpec> = {
  idle: {state: 'idle', duration: 2.6, loop: true, isSuperpowerVfx: false},
  intro: {state: 'intro', duration: 1.15, loop: false, isSuperpowerVfx: false},
  jump: {state: 'jump', duration: 0.68, loop: false, isSuperpowerVfx: false},
  landing: {state: 'landing', duration: 0.4, loop: false, isSuperpowerVfx: false},
  attack_basic: {
    state: 'attack_basic',
    duration: 0.58,
    loop: false,
    impactAtSec: 0.28,
    isSuperpowerVfx: false,
  },
  attack_super: {
    state: 'attack_super',
    duration: 0.8,
    loop: false,
    impactAtSec: 0.42,
    isSuperpowerVfx: false,
  },
  defend: {state: 'defend', duration: 1.2, loop: true, isSuperpowerVfx: false},
  hit: {state: 'hit', duration: 0.38, loop: false, isSuperpowerVfx: false},
  victory: {state: 'victory', duration: 2.4, loop: true, isSuperpowerVfx: false},
  defeat: {state: 'defeat', duration: SHARED_DEFEAT_DURATION_SEC, loop: false, isSuperpowerVfx: false},
  superpower_1: {
    state: 'superpower_1',
    duration: 1.08,
    loop: false,
    impactAtSec: 0.56,
    isSuperpowerVfx: true,
  },
  superpower_2: {
    state: 'superpower_2',
    duration: 1.18,
    loop: false,
    impactAtSec: 0.62,
    isSuperpowerVfx: true,
  },
};

type BoneAngleDelta = [number, number, number]; // [pitchDeg, yawDeg, rollDeg] in character anatomical space

interface PoseFrame {
  t: number; // Normalized 0..1
  hipsOffset?: [number, number, number]; // Local character-space meters [left(+), up(+), forward(+)]
  bones: Partial<Record<string, BoneAngleDelta>>;
}

const PARENT_CHAIN: Array<{name: string; parent: string | null}> = [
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
 * Character-space angle convention (derived from right-handed basis:
 * charLeft = normalize(LeftShoulder - RightShoulder), charUp = +Y, charFwd = charLeft × charUp):
 * - Pitch (+ around charLeft): torso/head lean FORWARD; hanging arm/leg swings BACKWARD; knee bends BACKWARD.
 * - Yaw (+ around charUp): turns chest/head toward LEFT; negative turns RIGHT.
 * - Roll (+ around charFwd): raises LEFT arm outward (+roll) and RIGHT arm outward (-roll).
 */
const POSE_TIMELINES: Record<Exclude<ProceduralClipSpec['state'], 'defeat'>, PoseFrame[]> = {
  idle: [
    {
      t: 0,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:Spine2': [2, 0, 0],
        'mixamorig:Head': [-2, 0, 0],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:RightHand': [-8, 0, 0],
        'mixamorig:LeftUpLeg': [-4, 0, 4],
        'mixamorig:LeftLeg': [6, 0, 0],
        'mixamorig:RightUpLeg': [-4, 0, -4],
        'mixamorig:RightLeg': [6, 0, 0],
      },
    },
    {
      t: 0.5,
      hipsOffset: [0, 0.014, 0],
      bones: {
        'mixamorig:Spine': [-1, 2, 0],
        'mixamorig:Spine2': [-2, 3, 0],
        'mixamorig:Head': [1, -2, 0],
        'mixamorig:LeftArm': [-11, 0, 15],
        'mixamorig:LeftForeArm': [-31, 0, 10],
        'mixamorig:RightArm': [-20, 0, -17],
        'mixamorig:RightForeArm': [-40, 0, -10],
        'mixamorig:RightHand': [-10, 0, 0],
        'mixamorig:LeftUpLeg': [-3, 0, 4],
        'mixamorig:LeftLeg': [4, 0, 0],
        'mixamorig:RightUpLeg': [-3, 0, -4],
        'mixamorig:RightLeg': [4, 0, 0],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:Spine2': [2, 0, 0],
        'mixamorig:Head': [-2, 0, 0],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:RightHand': [-8, 0, 0],
        'mixamorig:LeftUpLeg': [-4, 0, 4],
        'mixamorig:LeftLeg': [6, 0, 0],
        'mixamorig:RightUpLeg': [-4, 0, -4],
        'mixamorig:RightLeg': [6, 0, 0],
      },
    },
  ],

  intro: [
    {
      t: 0,
      hipsOffset: [0, -0.02, 0],
      bones: {
        'mixamorig:Spine': [6, -10, 0],
        'mixamorig:RightArm': [-28, 0, -24],
        'mixamorig:RightForeArm': [-52, 0, -18],
        'mixamorig:LeftArm': [-16, 0, 18],
        'mixamorig:LeftForeArm': [-36, 0, 10],
      },
    },
    {
      t: 0.45,
      hipsOffset: [0, 0.02, 0],
      bones: {
        'mixamorig:Hips': [0, 12, 0],
        'mixamorig:Spine': [-6, 10, 0],
        'mixamorig:Spine2': [-8, 12, 0],
        'mixamorig:Head': [4, -10, 0],
        'mixamorig:RightArm': [-115, 0, -26],
        'mixamorig:RightForeArm': [-128, 0, -18],
        'mixamorig:RightHand': [-18, 0, 0],
        'mixamorig:LeftArm': [-12, 0, 22],
        'mixamorig:LeftForeArm': [-38, 0, 12],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  jump: [
    {
      t: 0,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [4, 0, 0],
        'mixamorig:LeftUpLeg': [-4, 0, 3],
        'mixamorig:RightUpLeg': [-4, 0, -3],
      },
    },
    {
      t: 0.18,
      hipsOffset: [0, -0.09, 0],
      bones: {
        'mixamorig:Spine': [18, 0, 0],
        'mixamorig:Spine2': [22, 0, 0],
        'mixamorig:Head': [-6, 0, 0],
        'mixamorig:LeftUpLeg': [-34, 0, 6],
        'mixamorig:LeftLeg': [54, 0, 0],
        'mixamorig:RightUpLeg': [-34, 0, -6],
        'mixamorig:RightLeg': [54, 0, 0],
        'mixamorig:LeftArm': [18, 0, 18],
        'mixamorig:LeftForeArm': [-24, 0, 8],
        'mixamorig:RightArm': [14, 0, -22],
        'mixamorig:RightForeArm': [-30, 0, -10],
      },
    },
    {
      t: 0.5,
      hipsOffset: [0, 0.46, 0.04],
      bones: {
        'mixamorig:Spine': [-6, 0, 0],
        'mixamorig:Spine2': [-8, 0, 0],
        'mixamorig:Head': [6, 0, 0],
        'mixamorig:LeftUpLeg': [-42, 0, 8],
        'mixamorig:LeftLeg': [72, 0, 0],
        'mixamorig:LeftFoot': [22, 0, 0],
        'mixamorig:RightUpLeg': [-24, 0, -8],
        'mixamorig:RightLeg': [52, 0, 0],
        'mixamorig:RightFoot': [18, 0, 0],
        'mixamorig:LeftArm': [-85, 0, 32],
        'mixamorig:LeftForeArm': [-96, 0, 16],
        'mixamorig:RightArm': [-72, 0, -28],
        'mixamorig:RightForeArm': [-88, 0, -16],
      },
    },
    {
      t: 0.86,
      hipsOffset: [0, -0.08, 0.01],
      bones: {
        'mixamorig:Spine': [16, 0, 0],
        'mixamorig:Spine2': [20, 0, 0],
        'mixamorig:LeftUpLeg': [-32, 0, 6],
        'mixamorig:LeftLeg': [50, 0, 0],
        'mixamorig:RightUpLeg': [-32, 0, -6],
        'mixamorig:RightLeg': [50, 0, 0],
        'mixamorig:LeftArm': [-14, 0, 20],
        'mixamorig:RightArm': [-18, 0, -20],
      },
    },
    {
      t: 1,
      hipsOffset: [0, -0.03, 0],
      bones: {
        'mixamorig:Spine': [10, 0, 0],
        'mixamorig:RightArm': [-16, 0, -16],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:LeftArm': [-10, 0, 14],
        'mixamorig:LeftForeArm': [-28, 0, 10],
        'mixamorig:LeftUpLeg': [-18, 0, 5],
        'mixamorig:LeftLeg': [28, 0, 0],
        'mixamorig:RightUpLeg': [-18, 0, -5],
        'mixamorig:RightLeg': [28, 0, 0],
      },
    },
  ],

  landing: [
    {
      t: 0,
      hipsOffset: [0, -0.03, 0],
      bones: {
        'mixamorig:Spine': [12, 0, 0],
        'mixamorig:Spine2': [14, 0, 0],
        'mixamorig:LeftUpLeg': [-22, 0, 6],
        'mixamorig:LeftLeg': [36, 0, 0],
        'mixamorig:RightUpLeg': [-22, 0, -6],
        'mixamorig:RightLeg': [36, 0, 0],
        'mixamorig:LeftArm': [-12, 0, 22],
        'mixamorig:RightArm': [-16, 0, -22],
      },
    },
    {
      t: 0.35,
      hipsOffset: [0, -0.075, 0.02],
      bones: {
        'mixamorig:Spine': [16, 0, 0],
        'mixamorig:Spine2': [18, 0, 0],
        'mixamorig:Head': [-8, 0, 0],
        'mixamorig:LeftUpLeg': [-30, 0, 7],
        'mixamorig:LeftLeg': [48, 0, 0],
        'mixamorig:RightUpLeg': [-30, 0, -7],
        'mixamorig:RightLeg': [48, 0, 0],
        'mixamorig:LeftArm': [-4, 0, 26],
        'mixamorig:LeftForeArm': [-34, 0, 12],
        'mixamorig:RightArm': [-14, 0, -26],
        'mixamorig:RightForeArm': [-42, 0, -12],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:Spine2': [2, 0, 0],
        'mixamorig:Head': [-2, 0, 0],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:RightHand': [-8, 0, 0],
        'mixamorig:LeftUpLeg': [-4, 0, 4],
        'mixamorig:LeftLeg': [6, 0, 0],
        'mixamorig:RightUpLeg': [-4, 0, -4],
        'mixamorig:RightLeg': [6, 0, 0],
      },
    },
  ],

  // Full-body Gada swing: coil right & lift Gada -> explosive forward diagonal strike (t=0.48) -> follow-through
  attack_basic: [
    {
      t: 0,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:RightHand': [-8, 0, 0],
      },
    },
    {
      t: 0.26,
      hipsOffset: [0, -0.04, -0.03],
      bones: {
        'mixamorig:Hips': [4, -28, 0],
        'mixamorig:Spine': [6, -34, 0],
        'mixamorig:Spine2': [-4, -46, 0],
        'mixamorig:Head': [2, 24, 0],
        'mixamorig:RightArm': [-104, -26, -62],
        'mixamorig:RightForeArm': [-118, -14, -30],
        'mixamorig:RightHand': [-18, -10, 0],
        'mixamorig:LeftArm': [-42, 14, 24],
        'mixamorig:LeftForeArm': [-70, 10, 12],
        'mixamorig:LeftUpLeg': [-18, 0, 6],
        'mixamorig:LeftLeg': [26, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -6],
        'mixamorig:RightLeg': [16, 0, 0],
      },
    },
    {
      t: 0.48, // Exact Gada strike apex synced to impactAtSec (0.28s)
      hipsOffset: [0, -0.055, 0.09],
      bones: {
        'mixamorig:Hips': [12, 26, 0],
        'mixamorig:Spine': [20, 38, 0],
        'mixamorig:Spine2': [26, 48, -6],
        'mixamorig:Head': [-8, -28, 0],
        'mixamorig:RightArm': [-88, 36, 14],
        'mixamorig:RightForeArm': [-64, 20, 8],
        'mixamorig:RightHand': [-6, 10, 0],
        'mixamorig:LeftArm': [18, -16, 26],
        'mixamorig:LeftForeArm': [-36, -8, 12],
        'mixamorig:LeftUpLeg': [-28, 0, 7],
        'mixamorig:LeftLeg': [36, 0, 0],
        'mixamorig:RightUpLeg': [16, 0, -7],
        'mixamorig:RightLeg': [18, 0, 0],
      },
    },
    {
      t: 0.76,
      hipsOffset: [0, -0.02, 0.04],
      bones: {
        'mixamorig:Hips': [4, 18, 0],
        'mixamorig:Spine': [10, 20, 0],
        'mixamorig:Spine2': [12, 24, 0],
        'mixamorig:RightArm': [-56, 26, 10],
        'mixamorig:RightForeArm': [-52, 12, 6],
        'mixamorig:RightHand': [-8, 0, 0],
        'mixamorig:LeftArm': [-4, 0, 16],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:RightHand': [-8, 0, 0],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // Heavy overhead two-stage Gada smash (for 30/40 HP slots, no superpower flames)
  attack_super: [
    {
      t: 0,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
      },
    },
    {
      t: 0.28,
      hipsOffset: [0, -0.06, -0.04],
      bones: {
        'mixamorig:Hips': [6, -12, 0],
        'mixamorig:Spine': [-10, -14, 0],
        'mixamorig:Spine2': [-18, -16, 0],
        'mixamorig:Head': [10, 8, 0],
        'mixamorig:RightArm': [-158, -10, -18],
        'mixamorig:RightForeArm': [-146, -6, -12],
        'mixamorig:RightHand': [-22, 0, 0],
        'mixamorig:LeftArm': [-118, 8, 22],
        'mixamorig:LeftForeArm': [-112, 6, 12],
        'mixamorig:LeftUpLeg': [-22, 0, 8],
        'mixamorig:LeftLeg': [34, 0, 0],
        'mixamorig:RightUpLeg': [-14, 0, -8],
        'mixamorig:RightLeg': [26, 0, 0],
      },
    },
    {
      t: 0.53,
      hipsOffset: [0, -0.1, 0.11],
      bones: {
        'mixamorig:Hips': [16, 8, 0],
        'mixamorig:Spine': [28, 12, 0],
        'mixamorig:Spine2': [38, 14, 0],
        'mixamorig:Head': [-12, -8, 0],
        'mixamorig:RightArm': [-54, 16, -6],
        'mixamorig:RightForeArm': [-42, 10, -4],
        'mixamorig:RightHand': [-6, 0, 0],
        'mixamorig:LeftArm': [12, 0, 26],
        'mixamorig:LeftForeArm': [-22, 0, 12],
        'mixamorig:LeftUpLeg': [-32, 0, 8],
        'mixamorig:LeftLeg': [46, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -8],
        'mixamorig:RightLeg': [22, 0, 0],
      },
    },
    {
      t: 0.8,
      hipsOffset: [0, -0.04, 0.04],
      bones: {
        'mixamorig:Spine': [12, 4, 0],
        'mixamorig:RightArm': [-38, 6, -12],
        'mixamorig:RightForeArm': [-44, 0, -6],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  defend: [
    {
      t: 0,
      hipsOffset: [0, -0.065, -0.02],
      bones: {
        'mixamorig:Hips': [6, -14, 0],
        'mixamorig:Spine': [10, 12, 0],
        'mixamorig:Spine2': [12, 16, 0],
        'mixamorig:Head': [-6, -10, 0],
        'mixamorig:RightArm': [-68, 16, -8],
        'mixamorig:RightForeArm': [-104, 22, 12],
        'mixamorig:RightHand': [-16, 12, 0],
        'mixamorig:LeftArm': [-62, -16, 10],
        'mixamorig:LeftForeArm': [-108, -22, -12],
        'mixamorig:LeftUpLeg': [-24, 0, 8],
        'mixamorig:LeftLeg': [36, 0, 0],
        'mixamorig:RightUpLeg': [10, 0, -8],
        'mixamorig:RightLeg': [26, 0, 0],
      },
    },
    {
      t: 0.5,
      hipsOffset: [0, -0.075, -0.02],
      bones: {
        'mixamorig:Hips': [6, -14, 0],
        'mixamorig:Spine': [11, 13, 0],
        'mixamorig:Spine2': [14, 17, 0],
        'mixamorig:Head': [-7, -11, 0],
        'mixamorig:RightArm': [-72, 16, -8],
        'mixamorig:RightForeArm': [-108, 22, 12],
        'mixamorig:RightHand': [-16, 12, 0],
        'mixamorig:LeftArm': [-66, -16, 10],
        'mixamorig:LeftForeArm': [-112, -22, -12],
        'mixamorig:LeftUpLeg': [-26, 0, 8],
        'mixamorig:LeftLeg': [40, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -8],
        'mixamorig:RightLeg': [28, 0, 0],
      },
    },
    {
      t: 1,
      hipsOffset: [0, -0.065, -0.02],
      bones: {
        'mixamorig:Hips': [6, -14, 0],
        'mixamorig:Spine': [10, 12, 0],
        'mixamorig:Spine2': [12, 16, 0],
        'mixamorig:Head': [-6, -10, 0],
        'mixamorig:RightArm': [-68, 16, -8],
        'mixamorig:RightForeArm': [-104, 22, 12],
        'mixamorig:RightHand': [-16, 12, 0],
        'mixamorig:LeftArm': [-62, -16, 10],
        'mixamorig:LeftForeArm': [-108, -22, -12],
        'mixamorig:LeftUpLeg': [-24, 0, 8],
        'mixamorig:LeftLeg': [36, 0, 0],
        'mixamorig:RightUpLeg': [10, 0, -8],
        'mixamorig:RightLeg': [26, 0, 0],
      },
    },
  ],

  hit: [
    {t: 0, hipsOffset: [0, 0, 0], bones: {}},
    {
      t: 0.32,
      hipsOffset: [0, -0.03, -0.07],
      bones: {
        'mixamorig:Hips': [-8, -10, 0],
        'mixamorig:Spine': [-18, -12, 0],
        'mixamorig:Spine2': [-24, -14, 0],
        'mixamorig:Head': [-18, 6, 0],
        'mixamorig:RightArm': [12, 0, -28],
        'mixamorig:RightForeArm': [-28, 0, -16],
        'mixamorig:LeftArm': [-22, 0, 26],
        'mixamorig:LeftForeArm': [-44, 0, 14],
        'mixamorig:LeftUpLeg': [-14, 0, 6],
        'mixamorig:LeftLeg': [22, 0, 0],
        'mixamorig:RightUpLeg': [8, 0, -6],
        'mixamorig:RightLeg': [16, 0, 0],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  victory: [
    {
      t: 0,
      hipsOffset: [0, 0.015, 0],
      bones: {
        'mixamorig:Hips': [-2, 8, 0],
        'mixamorig:Spine': [-6, 8, 0],
        'mixamorig:Spine2': [-10, 10, 0],
        'mixamorig:Head': [-8, -6, 0],
        'mixamorig:RightArm': [-148, 0, -26],
        'mixamorig:RightForeArm': [-156, 0, -18],
        'mixamorig:RightHand': [-18, 0, 0],
        'mixamorig:LeftArm': [-36, 0, 32],
        'mixamorig:LeftForeArm': [-68, 0, 16],
        'mixamorig:LeftUpLeg': [-8, 0, 6],
        'mixamorig:RightUpLeg': [6, 0, -6],
      },
    },
    {
      t: 0.5,
      hipsOffset: [0, 0.04, 0],
      bones: {
        'mixamorig:Hips': [-4, 12, 0],
        'mixamorig:Spine': [-9, 12, 0],
        'mixamorig:Spine2': [-13, 14, 0],
        'mixamorig:Head': [-12, -8, 0],
        'mixamorig:RightArm': [-162, 0, -22],
        'mixamorig:RightForeArm': [-168, 0, -14],
        'mixamorig:RightHand': [-22, 0, 0],
        'mixamorig:LeftArm': [-48, 0, 38],
        'mixamorig:LeftForeArm': [-78, 0, 20],
        'mixamorig:LeftUpLeg': [-6, 0, 6],
        'mixamorig:RightUpLeg': [6, 0, -6],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0.015, 0],
      bones: {
        'mixamorig:Hips': [-2, 8, 0],
        'mixamorig:Spine': [-6, 8, 0],
        'mixamorig:Spine2': [-10, 10, 0],
        'mixamorig:Head': [-8, -6, 0],
        'mixamorig:RightArm': [-148, 0, -26],
        'mixamorig:RightForeArm': [-156, 0, -18],
        'mixamorig:RightHand': [-18, 0, 0],
        'mixamorig:LeftArm': [-36, 0, 32],
        'mixamorig:LeftForeArm': [-68, 0, 16],
        'mixamorig:LeftUpLeg': [-8, 0, 6],
        'mixamorig:RightUpLeg': [6, 0, -6],
      },
    },
  ],

  // SUPERPOWER 1 (Meteor Smash): Overhead leaping Gada slam -> dark-golden flames on Bhima + meteor cone on enemy
  superpower_1: [
    {t: 0, hipsOffset: [0, 0, 0], bones: {}},
    {
      t: 0.18,
      hipsOffset: [0, -0.11, -0.05],
      bones: {
        'mixamorig:Hips': [12, -16, 0],
        'mixamorig:Spine': [20, -18, 0],
        'mixamorig:Spine2': [22, -20, 0],
        'mixamorig:Head': [-10, 12, 0],
        'mixamorig:RightArm': [-28, -22, -32],
        'mixamorig:RightForeArm': [-56, -12, -18],
        'mixamorig:LeftArm': [-42, 12, 24],
        'mixamorig:LeftForeArm': [-68, 10, 12],
        'mixamorig:LeftUpLeg': [-36, 0, 10],
        'mixamorig:LeftLeg': [56, 0, 0],
        'mixamorig:RightUpLeg': [-28, 0, -10],
        'mixamorig:RightLeg': [48, 0, 0],
      },
    },
    {
      t: 0.38,
      hipsOffset: [0, 0.36, 0.06],
      bones: {
        'mixamorig:Hips': [-8, 0, 0],
        'mixamorig:Spine': [-18, 0, 0],
        'mixamorig:Spine2': [-24, 0, 0],
        'mixamorig:Head': [12, 0, 0],
        'mixamorig:RightArm': [-168, 0, -16],
        'mixamorig:RightForeArm': [-162, 0, -10],
        'mixamorig:RightHand': [-24, 0, 0],
        'mixamorig:LeftArm': [-138, 0, 24],
        'mixamorig:LeftForeArm': [-128, 0, 12],
        'mixamorig:LeftUpLeg': [-28, 0, 8],
        'mixamorig:LeftLeg': [56, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -8],
        'mixamorig:RightLeg': [44, 0, 0],
      },
    },
    {
      t: 0.52, // Impact synced to impactAtSec (0.56s)
      hipsOffset: [0, -0.14, 0.14],
      bones: {
        'mixamorig:Hips': [22, 10, 0],
        'mixamorig:Spine': [36, 12, 0],
        'mixamorig:Spine2': [46, 14, 0],
        'mixamorig:Head': [-18, -8, 0],
        'mixamorig:RightArm': [-52, 18, -6],
        'mixamorig:RightForeArm': [-38, 12, -4],
        'mixamorig:RightHand': [-4, 0, 0],
        'mixamorig:LeftArm': [18, 0, 32],
        'mixamorig:LeftForeArm': [-24, 0, 14],
        'mixamorig:LeftUpLeg': [-42, 0, 10],
        'mixamorig:LeftLeg': [62, 0, 0],
        'mixamorig:RightUpLeg': [16, 0, -10],
        'mixamorig:RightLeg': [34, 0, 0],
      },
    },
    {
      t: 0.78,
      hipsOffset: [0, -0.06, 0.08],
      bones: {
        'mixamorig:Hips': [10, 6, 0],
        'mixamorig:Spine': [18, 6, 0],
        'mixamorig:Spine2': [22, 6, 0],
        'mixamorig:RightArm': [-42, 10, -10],
        'mixamorig:RightForeArm': [-44, 6, -6],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // SUPERPOWER 2 (Thunder Attack): Distinct sky-charge stance + forward Gada conduit lunge firing thunderbolts at enemy
  superpower_2: [
    {t: 0, hipsOffset: [0, 0, 0], bones: {}},
    {
      t: 0.22, // Plant wide stance, draw Gada skyward to summon thunder
      hipsOffset: [0, -0.06, -0.04],
      bones: {
        'mixamorig:Hips': [-4, -18, 0],
        'mixamorig:Spine': [-10, -16, 0],
        'mixamorig:Spine2': [-16, -20, 0],
        'mixamorig:Head': [-12, 16, 0],
        'mixamorig:RightArm': [-156, -12, -36],
        'mixamorig:RightForeArm': [-148, -6, -20],
        'mixamorig:RightHand': [-18, 0, 0],
        'mixamorig:LeftArm': [-68, 12, 34],
        'mixamorig:LeftForeArm': [-56, 8, 18],
        'mixamorig:LeftUpLeg': [-24, 0, 10],
        'mixamorig:LeftLeg': [34, 0, 0],
        'mixamorig:RightUpLeg': [10, 0, -10],
        'mixamorig:RightLeg': [22, 0, 0],
      },
    },
    {
      t: 0.39, // Peak storm charge overhead
      hipsOffset: [0, -0.03, -0.02],
      bones: {
        'mixamorig:Hips': [-6, -24, 0],
        'mixamorig:Spine': [-14, -22, 0],
        'mixamorig:Spine2': [-22, -26, 0],
        'mixamorig:Head': [-14, 20, 0],
        'mixamorig:RightArm': [-168, -16, -32],
        'mixamorig:RightForeArm': [-162, -10, -16],
        'mixamorig:RightHand': [-22, 0, 0],
        'mixamorig:LeftArm': [-86, 16, 26],
        'mixamorig:LeftForeArm': [-72, 10, 14],
        'mixamorig:LeftUpLeg': [-26, 0, 10],
        'mixamorig:LeftLeg': [36, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -10],
        'mixamorig:RightLeg': [24, 0, 0],
      },
    },
    {
      t: 0.53, // Impact frame: forward Gada thunder thrust discharging horizontal bolts toward opponent
      hipsOffset: [0, -0.08, 0.14],
      bones: {
        'mixamorig:Hips': [12, 20, 0],
        'mixamorig:Spine': [20, 26, 0],
        'mixamorig:Spine2': [26, 30, -4],
        'mixamorig:Head': [-10, -20, 0],
        'mixamorig:RightArm': [-88, 14, -8],
        'mixamorig:RightForeArm': [-72, 8, -4],
        'mixamorig:RightHand': [-8, 0, 0],
        'mixamorig:LeftArm': [16, -12, 28],
        'mixamorig:LeftForeArm': [-28, -6, 14],
        'mixamorig:LeftUpLeg': [-34, 0, 9],
        'mixamorig:LeftLeg': [48, 0, 0],
        'mixamorig:RightUpLeg': [18, 0, -9],
        'mixamorig:RightLeg': [22, 0, 0],
      },
    },
    {
      t: 0.8, // Hold thunder release follow-through
      hipsOffset: [0, -0.04, 0.08],
      bones: {
        'mixamorig:Hips': [8, 14, 0],
        'mixamorig:Spine': [12, 16, 0],
        'mixamorig:Spine2': [16, 18, 0],
        'mixamorig:RightArm': [-74, 10, -10],
        'mixamorig:RightForeArm': [-66, 6, -6],
        'mixamorig:LeftArm': [4, -4, 18],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-16, 0, -14],
        'mixamorig:RightForeArm': [-36, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],
};

/**
 * Generates Three.js AnimationClips on the actual Mixamo skeleton of a loaded GLB,
 * authored in true anatomical character space (computed from real rest shoulders) so
 * arms, knees, torso, and the rigidly weighted Gada rotate without dislocating joints.
 */
export function buildProceduralMixamoClips(
  modelRoot: THREE.Group,
  skipStates: ReadonlySet<string>,
): THREE.AnimationClip[] {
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
    return [];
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

  for (const {name} of PARENT_CHAIN) {
    const b = getBone(name);
    if (!b) continue;
    const wq = new THREE.Quaternion();
    b.getWorldQuaternion(wq);
    restWorldQ.set(name, wq);

    const pwq = new THREE.Quaternion();
    if (b.parent) {
      b.parent.getWorldQuaternion(pwq);
    }
    restParentWorldQ.set(name, pwq);
  }

  modelRoot.position.copy(savedPos);
  modelRoot.rotation.copy(savedRot);
  modelRoot.scale.copy(savedScale);
  modelRoot.updateMatrixWorld(true);

  const qPitch = new THREE.Quaternion();
  const qYaw = new THREE.Quaternion();
  const qRoll = new THREE.Quaternion();
  const qDelta = new THREE.Quaternion();
  const qWorldTarget = new THREE.Quaternion();
  const qParentInv = new THREE.Quaternion();
  const qLocalTarget = new THREE.Quaternion();
  const tmpOffset = new THREE.Vector3();

  const clips: THREE.AnimationClip[] = [];

  for (const [state, spec] of Object.entries(BHIMA_PROCEDURAL_CLIP_SPECS)) {
    if (skipStates.has(state)) continue;
    if (state === 'defeat') {
      const defeatClip = buildSharedMixamoDefeatClip(modelRoot, spec.duration);
      if (defeatClip) {
        clips.push(defeatClip);
      }
      continue;
    }

    const frames = POSE_TIMELINES[state as Exclude<ProceduralClipSpec['state'], 'defeat'>];
    if (!frames || frames.length < 2) continue;

    const times = frames.map((f) => f.t * spec.duration);
    const tracks: THREE.KeyframeTrack[] = [];

    const hipsPosValues: number[] = [];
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

    const boneQuatArrays = new Map<string, {actualName: string; values: number[]}>();
    for (const {name} of PARENT_CHAIN) {
      const b = getBone(name);
      if (b) boneQuatArrays.set(name, {actualName: b.name, values: []});
    }

    for (const f of frames) {
      const frameWorldQ = new Map<string, THREE.Quaternion>();

      for (const {name, parent} of PARENT_CHAIN) {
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

    const clip = new THREE.AnimationClip(`procedural_${state}`, spec.duration, tracks);
    clip.userData = {source: 'procedural_temporary', state};
    clips.push(clip);
  }

  return clips;
}

// --- Mobile-Optimized Dark-Golden Meteor Smash & Thunder Attack Superpower VFX ---

export interface SuperpowerVfxHandle {
  group: THREE.Group;
  trigger: (mode: 'superpower_1' | 'superpower_2', durationSec: number, impactAtSec: number) => void;
  stop: () => void;
  update: (
    dt: number,
    handAnchor: THREE.Object3D | null,
    targetWorldPos?: THREE.Vector3 | null,
  ) => void;
  dispose: () => void;
}

function createSoftFlameSpriteTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([245, 158, 11, 255]);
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
    {ox: 0, oy: 4, r: 44, c0: 'rgba(180, 83, 9, 0.55)', c1: 'rgba(69, 26, 3, 0.0)'},
    {ox: -10, oy: -4, r: 30, c0: 'rgba(217, 119, 6, 0.72)', c1: 'rgba(120, 53, 15, 0.0)'},
    {ox: 11, oy: -6, r: 28, c0: 'rgba(245, 158, 11, 0.75)', c1: 'rgba(146, 64, 14, 0.0)'},
    {ox: -2, oy: -10, r: 24, c0: 'rgba(251, 191, 36, 0.85)', c1: 'rgba(217, 119, 6, 0.0)'},
    {ox: 0, oy: 2, r: 18, c0: 'rgba(254, 243, 199, 1.0)', c1: 'rgba(245, 158, 11, 0.0)'},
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

/**
 * Strictly gated Superpower VFX for Bhima Ji:
 * - `superpower_1` (Meteor Smash): Dark-golden flames engulfing Bhima + descending meteor core & cone blast directly over the ENEMY target.
 * - `superpower_2` (Thunder Attack): Distinct sky-charge on Gada + jagged dark-golden/electric lightning bolts arcing horizontally from Bhima to the ENEMY + impact shock burst.
 * Completely hidden during idle, walk, run, jump, landing, basic attacks, defend, hit, victory, and defeat.
 */
export function createBhimaSuperpowerVfx(isLowMemMobile: boolean): SuperpowerVfxHandle {
  const group = new THREE.Group();
  group.name = 'bhima_superpower_vfx';
  group.visible = false;

  const spriteTex = createSoftFlameSpriteTexture();
  const particleCount = isLowMemMobile ? 36 : 56;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const seeds = new Float32Array(particleCount * 4);

  const cCore = new THREE.Color('#FEF08A');
  const cMid = new THREE.Color('#D97706');
  const cDark = new THREE.Color('#92400E');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < particleCount; i += 1) {
    const a = (i / particleCount) * Math.PI * 2 + (i % 5) * 0.21;
    const r = 0.25 + ((i * 37) % 100) / 140;
    const sp = 1.6 + ((i * 19) % 100) / 60;
    const h = ((i * 53) % 100) / 100;
    seeds[i * 4] = a;
    seeds[i * 4 + 1] = r;
    seeds[i * 4 + 2] = sp;
    seeds[i * 4 + 3] = h;

    tmpColor.copy(i % 4 === 0 ? cCore : i % 2 === 0 ? cMid : cDark);
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  const ptsGeo = new THREE.BufferGeometry();
  ptsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  ptsGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const ptsMat = new THREE.PointsMaterial({
    size: isLowMemMobile ? 0.56 : 0.64,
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

  // Bhima aura ground ring
  const groundRingGeo = new THREE.RingGeometry(0.55, 1.05, 32);
  groundRingGeo.rotateX(-Math.PI / 2);
  const groundRingMat = new THREE.MeshBasicMaterial({
    color: '#D97706',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const groundRing = new THREE.Mesh(groundRingGeo, groundRingMat);
  groundRing.position.y = 0.06;
  group.add(groundRing);

  // Enemy-centered Meteor Smash impact cone & ground crater ring (Superpower 1)
  const meteorConeGeo = new THREE.ConeGeometry(1.35, 3.1, 18, 1, true);
  const meteorConeMat = new THREE.MeshBasicMaterial({
    color: '#B45309',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const meteorCone = new THREE.Mesh(meteorConeGeo, meteorConeMat);
  meteorCone.visible = false;
  group.add(meteorCone);

  const meteorCoreGeo = new THREE.SphereGeometry(0.42, 12, 10);
  const meteorCoreMat = new THREE.MeshBasicMaterial({
    color: '#F59E0B',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const meteorCore = new THREE.Mesh(meteorCoreGeo, meteorCoreMat);
  meteorCore.visible = false;
  group.add(meteorCore);

  const enemyImpactRingMat = new THREE.MeshBasicMaterial({
    color: '#F59E0B',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const enemyImpactRing = new THREE.Mesh(groundRingGeo, enemyImpactRingMat);
  enemyImpactRing.position.y = 0.07;
  enemyImpactRing.visible = false;
  group.add(enemyImpactRing);

  // Hand / Gada charge orb
  const handGlowGeo = new THREE.SphereGeometry(0.28, 10, 8);
  const handGlowMat = new THREE.MeshBasicMaterial({
    color: '#F59E0B',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const handGlow = new THREE.Mesh(handGlowGeo, handGlowMat);
  group.add(handGlow);

  // Thunder Attack (Superpower 2): 3 jagged multi-segment horizontal lightning bolts Bhima -> Enemy
  const BOLT_COUNT = 3;
  const SEGMENTS_PER_BOLT = 10;
  const VERTEX_COUNT = BOLT_COUNT * SEGMENTS_PER_BOLT * 2;
  const boltPositions = new Float32Array(VERTEX_COUNT * 3);
  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute('position', new THREE.BufferAttribute(boltPositions, 3));
  const boltMat = new THREE.LineBasicMaterial({
    color: '#FDE047',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const thunderBolts = new THREE.LineSegments(boltGeo, boltMat);
  thunderBolts.frustumCulled = false;
  thunderBolts.visible = false;
  group.add(thunderBolts);

  // Secondary dark-golden thunder shockwave torus at enemy chest during Superpower 2
  const shockTorusGeo = new THREE.TorusGeometry(0.75, 0.07, 8, 28);
  const shockTorusMat = new THREE.MeshBasicMaterial({
    color: '#FBBF24',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shockTorus = new THREE.Mesh(shockTorusGeo, shockTorusMat);
  shockTorus.visible = false;
  group.add(shockTorus);

  let active = false;
  let mode: 'superpower_1' | 'superpower_2' = 'superpower_1';
  let elapsed = 0;
  let duration = 1.08;
  let impactAt = 0.56;

  const handWorldPos = new THREE.Vector3();
  const groupLocalHand = new THREE.Vector3();
  const targetLocal = new THREE.Vector3(0, 0, 3.6);
  const startPt = new THREE.Vector3();
  const endPt = new THREE.Vector3();
  const dirVec = new THREE.Vector3();
  const perpSide = new THREE.Vector3();

  const stop = () => {
    active = false;
    elapsed = 0;
    group.visible = false;
    groundRingMat.opacity = 0;
    meteorConeMat.opacity = 0;
    meteorCoreMat.opacity = 0;
    enemyImpactRingMat.opacity = 0;
    handGlowMat.opacity = 0;
    boltMat.opacity = 0;
    shockTorusMat.opacity = 0;
    ptsMat.opacity = 0;
    meteorCone.visible = false;
    meteorCore.visible = false;
    enemyImpactRing.visible = false;
    thunderBolts.visible = false;
    shockTorus.visible = false;
  };

  const trigger = (
    nextMode: 'superpower_1' | 'superpower_2',
    durationSec: number,
    impactAtSec: number,
  ) => {
    mode = nextMode;
    duration = Math.max(0.35, durationSec);
    impactAt = Math.min(duration * 0.9, Math.max(0.05, impactAtSec));
    elapsed = 0;
    active = true;
    group.visible = true;
  };

  const update = (
    dt: number,
    handAnchor: THREE.Object3D | null,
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
      ? Math.max(0, 1 - postImpactT * 0.96)
      : Math.sin(chargeT * Math.PI * 0.5);

    if (handAnchor && group.parent) {
      handAnchor.getWorldPosition(handWorldPos);
      groupLocalHand.copy(handWorldPos);
      group.worldToLocal(groupLocalHand);
      handGlow.visible = true;
      handGlow.position.copy(groupLocalHand);
      handGlow.scale.setScalar(0.75 + envelope * 1.15 + (isImpactPhase ? (1 - postImpactT) * 1.1 : 0));
      handGlowMat.opacity = envelope * 0.8;
    } else {
      groupLocalHand.set(0.2, 1.35, 0.45);
      handGlow.visible = false;
      handGlowMat.opacity = 0;
    }

    if (mode === 'superpower_1') {
      // METEOR SMASH: Dark-golden flames around Bhima + descending meteor & blast cone directly onto ENEMY
      thunderBolts.visible = false;
      shockTorus.visible = false;

      for (let i = 0; i < particleCount; i += 1) {
        const a = seeds[i * 4] + elapsed * 2.4;
        const baseR = seeds[i * 4 + 1];
        const sp = seeds[i * 4 + 2];
        const h0 = seeds[i * 4 + 3];
        if (!isImpactPhase || i % 2 === 0) {
          // Half stay around Bhima Ji as fiery golden aura
          const r = baseR * (isImpactPhase ? 0.9 + postImpactT * 1.4 : 1.15 - chargeT * 0.35);
          const y = 0.14 + ((h0 + elapsed * sp * 0.75) % 1) * 2.25;
          posArr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
        } else {
          // Half erupt across the enemy impact cone
          const r = baseR * (0.4 + postImpactT * 2.2);
          const y = Math.max(0.08, (1 - postImpactT) * 2.1 * h0 + Math.sin(postImpactT * Math.PI) * 1.25);
          posArr.setXYZ(i, targetLocal.x + Math.cos(a) * r, y, targetLocal.z + Math.sin(a) * r);
        }
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.95;

      groundRing.scale.setScalar(0.55 + chargeT * 0.85);
      groundRingMat.opacity = isImpactPhase ? (1 - postImpactT) * 0.55 : chargeT * 0.6;

      // Descending meteor sphere from sky to enemy
      if (!isImpactPhase) {
        meteorCore.visible = chargeT > 0.2;
        const fallProgress = Math.max(0, (chargeT - 0.2) / 0.8);
        meteorCore.position.set(targetLocal.x, 4.4 - fallProgress * 3.1, targetLocal.z);
        meteorCore.scale.setScalar(0.6 + fallProgress * 1.1);
        meteorCoreMat.opacity = fallProgress * 0.9;
        meteorCone.visible = false;
        enemyImpactRing.visible = true;
        enemyImpactRing.position.set(targetLocal.x, 0.08, targetLocal.z);
        enemyImpactRing.scale.setScalar(0.45 + chargeT * 0.65);
        enemyImpactRingMat.opacity = chargeT * 0.4;
      } else {
        meteorCore.visible = true;
        meteorCore.position.set(targetLocal.x, 0.85 - postImpactT * 0.35, targetLocal.z);
        meteorCore.scale.setScalar(1.4 + postImpactT * 1.6);
        meteorCoreMat.opacity = (1 - postImpactT) * 0.82;

        // Fiery dark-golden cone blast engulfing enemy
        meteorCone.visible = true;
        meteorCone.position.set(targetLocal.x, 1.55, targetLocal.z);
        meteorCone.scale.set(0.75 + postImpactT * 1.35, 0.95 + (1 - postImpactT) * 0.45, 0.75 + postImpactT * 1.35);
        meteorConeMat.opacity = (1 - postImpactT) * 0.74;

        enemyImpactRing.visible = true;
        enemyImpactRing.position.set(targetLocal.x, 0.08, targetLocal.z);
        enemyImpactRing.scale.setScalar(0.95 + postImpactT * 3.25);
        enemyImpactRingMat.opacity = (1 - postImpactT) * 0.92;
      }
    } else {
      // THUNDER ATTACK: Bhima gathers thunder overhead -> discharges jagged bolts horizontally Bhima -> Enemy
      meteorCone.visible = false;
      meteorCore.visible = false;

      for (let i = 0; i < particleCount; i += 1) {
        const a = seeds[i * 4] + elapsed * 8.0;
        const baseR = seeds[i * 4 + 1];
        const h0 = seeds[i * 4 + 3];
        if (!isImpactPhase) {
          // Sparks crackling around raised Gada overhead
          const r = 0.25 + baseR * (0.75 - chargeT * 0.35);
          posArr.setXYZ(
            i,
            groupLocalHand.x + Math.cos(a) * r,
            groupLocalHand.y + (h0 - 0.5) * 0.75,
            groupLocalHand.z + Math.sin(a) * r,
          );
        } else {
          // Electrical sparks streaking along path & bursting on enemy
          const along = h0;
          const arcX = THREE.MathUtils.lerp(groupLocalHand.x, targetLocal.x, along);
          const arcY = THREE.MathUtils.lerp(groupLocalHand.y, 1.15, along);
          const arcZ = THREE.MathUtils.lerp(groupLocalHand.z, targetLocal.z, along);
          const jitter = baseR * (along > 0.75 ? 1.2 + postImpactT * 1.1 : 0.42);
          posArr.setXYZ(
            i,
            arcX + Math.cos(a) * jitter,
            arcY + Math.sin(a * 1.7) * jitter * 0.65,
            arcZ + Math.sin(a) * jitter * 0.5,
          );
        }
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.95;

      groundRing.scale.setScalar(0.55 + chargeT * 0.7);
      groundRingMat.opacity = envelope * 0.62;

      // Update jagged lightning bolt LineSegments from Bhima Gada -> Enemy chest
      thunderBolts.visible = isImpactPhase || chargeT > 0.55;
      if (thunderBolts.visible) {
        startPt.copy(groupLocalHand);
        if (isImpactPhase) {
          endPt.set(targetLocal.x, 1.12, targetLocal.z);
        } else {
          const strikeGrow = (chargeT - 0.55) / 0.45;
          endPt.set(
            THREE.MathUtils.lerp(groupLocalHand.x, targetLocal.x, strikeGrow * 0.45),
            THREE.MathUtils.lerp(groupLocalHand.y, 1.15, strikeGrow * 0.45),
            THREE.MathUtils.lerp(groupLocalHand.z, targetLocal.z, strikeGrow * 0.45),
          );
        }
        dirVec.subVectors(endPt, startPt);
        perpSide.set(-dirVec.z, 0, dirVec.x);
        if (perpSide.lengthSq() < 1e-4) perpSide.set(1, 0, 0);
        perpSide.normalize();

        const bAttr = boltGeo.getAttribute('position') as THREE.BufferAttribute;
        const flickerSeed = Math.floor(elapsed * 32);
        let vIdx = 0;
        for (let b = 0; b < BOLT_COUNT; b += 1) {
          let prevX = startPt.x;
          let prevY = startPt.y;
          let prevZ = startPt.z;
          const lateralSpread = (b - 1) * 0.22;
          for (let s = 1; s <= SEGMENTS_PER_BOLT; s += 1) {
            const frac = s / SEGMENTS_PER_BOLT;
            const envJag = s === SEGMENTS_PER_BOLT ? 0 : Math.sin(frac * Math.PI);
            const pseudo = Math.sin((flickerSeed + 1) * 12.9898 + b * 78.233 + s * 43.17);
            const pseudoY = Math.cos((flickerSeed + 1) * 9.413 + b * 31.7 + s * 19.3);
            const jagLat = (pseudo * 0.34 + lateralSpread) * envJag;
            const jagVert = pseudoY * 0.28 * envJag;
            const nx = startPt.x + dirVec.x * frac + perpSide.x * jagLat;
            const ny = startPt.y + dirVec.y * frac + jagVert;
            const nz = startPt.z + dirVec.z * frac + perpSide.z * jagLat;
            bAttr.setXYZ(vIdx++, prevX, prevY, prevZ);
            bAttr.setXYZ(vIdx++, nx, ny, nz);
            prevX = nx;
            prevY = ny;
            prevZ = nz;
          }
        }
        bAttr.needsUpdate = true;
        boltMat.opacity = isImpactPhase ? (1 - postImpactT * 0.9) : 0.72;
      }

      shockTorus.visible = isImpactPhase;
      enemyImpactRing.visible = isImpactPhase;
      if (isImpactPhase) {
        shockTorus.position.set(targetLocal.x, 1.12, targetLocal.z);
        shockTorus.rotation.set(0, elapsed * 6, elapsed * 8);
        shockTorus.scale.setScalar(0.65 + postImpactT * 1.9);
        shockTorusMat.opacity = (1 - postImpactT) * 0.88;

        enemyImpactRing.position.set(targetLocal.x, 0.08, targetLocal.z);
        enemyImpactRing.scale.setScalar(0.8 + postImpactT * 2.8);
        enemyImpactRingMat.opacity = (1 - postImpactT) * 0.9;
      }
    }
  };

  const dispose = () => {
    stop();
    ptsGeo.dispose();
    ptsMat.dispose();
    groundRingGeo.dispose();
    groundRingMat.dispose();
    meteorConeGeo.dispose();
    meteorConeMat.dispose();
    meteorCoreGeo.dispose();
    meteorCoreMat.dispose();
    enemyImpactRingMat.dispose();
    handGlowGeo.dispose();
    handGlowMat.dispose();
    boltGeo.dispose();
    boltMat.dispose();
    shockTorusGeo.dispose();
    shockTorusMat.dispose();
    spriteTex.dispose();
  };

  return {group, trigger, stop, update, dispose};
}
