/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Metadata distinguishing temporary procedural Mixamo-bone test clips
 * from genuinely imported GLB clips.
 */
export interface ProceduralClipSpec {
  state:
    | 'idle'
    | 'intro'
    | 'jump'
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
  attack_basic: {
    state: 'attack_basic',
    duration: 0.56,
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
  defeat: {state: 'defeat', duration: 1.1, loop: false, isSuperpowerVfx: false},
  superpower_1: {
    state: 'superpower_1',
    duration: 1.05,
    loop: false,
    impactAtSec: 0.56,
    isSuperpowerVfx: true,
  },
  superpower_2: {
    state: 'superpower_2',
    duration: 1.18,
    loop: false,
    impactAtSec: 0.64,
    isSuperpowerVfx: true,
  },
};

type BoneAngleDelta = [number, number, number]; // [pitchDeg, yawDeg, rollDeg] in character anatomical space

interface PoseFrame {
  t: number; // Normalized 0..1
  hipsOffset?: [number, number, number]; // Local character-space meters [right(-)/left(+), up(+), forward(+)]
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
 *   Therefore raising an arm/leg forward uses NEGATIVE pitch; bending an elbow forward uses NEGATIVE pitch.
 * - Yaw (+ around charUp): turns chest/head toward LEFT; negative turns RIGHT.
 * - Roll (+ around charFwd): tilts/raises hanging LEFT arm outward (+roll) and RIGHT arm outward (-roll).
 */
const POSE_TIMELINES: Record<ProceduralClipSpec['state'], PoseFrame[]> = {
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
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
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
        'mixamorig:RightArm': [-18, 0, -17],
        'mixamorig:RightForeArm': [-38, 0, -10],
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
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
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
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // Proper takeoff crouch -> airborne tuck (leaves ground cleanly!) -> landing absorb -> idle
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
      hipsOffset: [0, -0.095, 0],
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
      hipsOffset: [0, 0.48, 0.04], // ~0.97m vertical apex at 2.02× scale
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
      t: 0.82,
      hipsOffset: [0, -0.09, 0.01],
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
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // Controlled fantasy Gada swing (prep -> windup -> diagonal sweep -> follow-through -> recovery)
  attack_basic: [
    {
      t: 0,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
      },
    },
    {
      t: 0.28,
      hipsOffset: [0, -0.04, -0.03],
      bones: {
        'mixamorig:Hips': [4, -26, 0],
        'mixamorig:Spine': [6, -34, 0],
        'mixamorig:Spine2': [2, -46, 0],
        'mixamorig:Head': [0, 24, 0],
        'mixamorig:RightArm': [-95, -28, -58],
        'mixamorig:RightForeArm': [-115, -18, -32],
        'mixamorig:RightHand': [-18, -12, 0],
        'mixamorig:LeftArm': [-38, 12, 22],
        'mixamorig:LeftForeArm': [-68, 10, 12],
        'mixamorig:LeftUpLeg': [-18, 0, 6],
        'mixamorig:LeftLeg': [24, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -6],
        'mixamorig:RightLeg': [14, 0, 0],
      },
    },
    {
      t: 0.54, // Impact!
      hipsOffset: [0, -0.05, 0.08],
      bones: {
        'mixamorig:Hips': [10, 24, 0],
        'mixamorig:Spine': [18, 36, 0],
        'mixamorig:Spine2': [24, 48, -6],
        'mixamorig:Head': [-6, -26, 0],
        'mixamorig:RightArm': [-86, 38, 16],
        'mixamorig:RightForeArm': [-66, 22, 10],
        'mixamorig:RightHand': [-8, 12, 0],
        'mixamorig:LeftArm': [18, -14, 24],
        'mixamorig:LeftForeArm': [-36, -8, 12],
        'mixamorig:LeftUpLeg': [-26, 0, 6],
        'mixamorig:LeftLeg': [34, 0, 0],
        'mixamorig:RightUpLeg': [16, 0, -6],
        'mixamorig:RightLeg': [18, 0, 0],
      },
    },
    {
      t: 0.78,
      hipsOffset: [0, -0.02, 0.04],
      bones: {
        'mixamorig:Hips': [4, 18, 0],
        'mixamorig:Spine': [10, 22, 0],
        'mixamorig:Spine2': [12, 26, 0],
        'mixamorig:RightArm': [-56, 28, 12],
        'mixamorig:RightForeArm': [-52, 14, 8],
        'mixamorig:LeftArm': [-4, 0, 16],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Spine': [2, 0, 0],
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // Distinct heavy overhead Gada slam (no superpower flames)
  attack_super: [
    {
      t: 0,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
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
      t: 0.56, // Impact!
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
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // Bracing defensive stance holding the Gada diagonally across the chest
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

  // Non-graphic impact recoil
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
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // Triumphant victory pose holding Gada skyward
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

  // Kneeling defeat slump (Gada stays rigidly in right hand)
  defeat: [
    {t: 0, hipsOffset: [0, 0, 0], bones: {}},
    {
      t: 0.45,
      hipsOffset: [0, -0.14, -0.02],
      bones: {
        'mixamorig:Hips': [10, 0, 0],
        'mixamorig:Spine': [24, 0, 0],
        'mixamorig:Spine2': [30, 0, 0],
        'mixamorig:Head': [22, 0, 0],
        'mixamorig:LeftUpLeg': [-56, 0, 8],
        'mixamorig:LeftLeg': [82, 0, 0],
        'mixamorig:RightUpLeg': [8, 0, -8],
        'mixamorig:RightLeg': [72, 0, 0],
        'mixamorig:RightArm': [-22, 0, -22],
        'mixamorig:RightForeArm': [-28, 0, -10],
        'mixamorig:LeftArm': [-18, 0, 18],
      },
    },
    {
      t: 1,
      hipsOffset: [0, -0.22, 0.02],
      bones: {
        'mixamorig:Hips': [18, -6, 0],
        'mixamorig:Spine': [36, -6, 0],
        'mixamorig:Spine2': [46, -8, 0],
        'mixamorig:Head': [34, 0, 0],
        'mixamorig:LeftUpLeg': [-72, 0, 10],
        'mixamorig:LeftLeg': [96, 0, 0],
        'mixamorig:RightUpLeg': [14, 0, -10],
        'mixamorig:RightLeg': [90, 0, 0],
        'mixamorig:RightArm': [-38, 0, -24],
        'mixamorig:RightForeArm': [-24, 0, -10],
        'mixamorig:LeftArm': [-44, 0, 22],
        'mixamorig:LeftForeArm': [-36, 0, 10],
      },
    },
  ],

  // SUPERPOWER 1 (Gada Yuddha): High leaping overhead meteor smash — impact at t=0.53 (0.56s)
  superpower_1: [
    {t: 0, hipsOffset: [0, 0, 0], bones: {}},
    {
      t: 0.18, // Deep power coil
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
      t: 0.39, // Soaring apex overhead raise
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
      t: 0.53, // Impact frame!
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
      t: 0.78, // Impact hold & power rise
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
        'mixamorig:RightArm': [-14, 0, -14],
        'mixamorig:RightForeArm': [-34, 0, -10],
        'mixamorig:LeftArm': [-8, 0, 12],
        'mixamorig:LeftForeArm': [-26, 0, 10],
      },
    },
  ],

  // SUPERPOWER 2 (Vayu Force / Mahabal): Spinning tempest whirlwind cleave — impact at t=0.54 (0.64s)
  superpower_2: [
    {t: 0, hipsOffset: [0, 0, 0], bones: {}},
    {
      t: 0.18, // Wide deep coil right
      hipsOffset: [0, -0.08, -0.03],
      bones: {
        'mixamorig:Hips': [8, -42, 0],
        'mixamorig:Spine': [10, -48, 0],
        'mixamorig:Spine2': [8, -58, 0],
        'mixamorig:Head': [0, 32, 0],
        'mixamorig:RightArm': [-82, -48, -68],
        'mixamorig:RightForeArm': [-92, -32, -38],
        'mixamorig:LeftArm': [-46, 18, 36],
        'mixamorig:LeftForeArm': [-72, 12, 18],
        'mixamorig:LeftUpLeg': [-24, 0, 10],
        'mixamorig:LeftLeg': [34, 0, 0],
        'mixamorig:RightUpLeg': [12, 0, -10],
        'mixamorig:RightLeg': [26, 0, 0],
      },
    },
    {
      t: 0.36, // First half of spin sweep
      hipsOffset: [0, 0.08, 0.04],
      bones: {
        'mixamorig:Hips': [6, 95, 0],
        'mixamorig:Spine': [12, 95, 0],
        'mixamorig:Spine2': [14, 95, 0],
        'mixamorig:RightArm': [-88, 95, -72],
        'mixamorig:RightForeArm': [-82, 95, -42],
        'mixamorig:LeftArm': [-42, 95, 42],
        'mixamorig:LeftForeArm': [-62, 95, 24],
        'mixamorig:LeftUpLeg': [-18, 95, 10],
        'mixamorig:RightUpLeg': [10, 95, -10],
      },
    },
    {
      t: 0.54, // 360° completion cyclone impact!
      hipsOffset: [0, -0.09, 0.12],
      bones: {
        'mixamorig:Hips': [14, 215, 0],
        'mixamorig:Spine': [20, 225, 0],
        'mixamorig:Spine2': [26, 236, -8],
        'mixamorig:RightArm': [-92, 235, 18],
        'mixamorig:RightForeArm': [-78, 225, 12],
        'mixamorig:LeftArm': [-16, 185, 36],
        'mixamorig:LeftForeArm': [-42, 185, 18],
        'mixamorig:LeftUpLeg': [-28, 210, 10],
        'mixamorig:LeftLeg': [40, 0, 0],
        'mixamorig:RightUpLeg': [14, 210, -10],
        'mixamorig:RightLeg': [26, 0, 0],
      },
    },
    {
      t: 0.78, // Whirlwind follow-through returning to front
      hipsOffset: [0, -0.04, 0.05],
      bones: {
        'mixamorig:Hips': [6, 330, 0],
        'mixamorig:Spine': [10, 342, 0],
        'mixamorig:Spine2': [12, 348, 0],
        'mixamorig:RightArm': [-62, 348, -16],
        'mixamorig:RightForeArm': [-60, 348, -10],
        'mixamorig:LeftArm': [-22, 345, 22],
      },
    },
    {
      t: 1,
      hipsOffset: [0, 0, 0],
      bones: {
        'mixamorig:Hips': [0, 360, 0],
        'mixamorig:Spine': [2, 360, 0],
        'mixamorig:RightArm': [-14, 360, -14],
        'mixamorig:RightForeArm': [-34, 360, -10],
        'mixamorig:LeftArm': [-8, 360, 12],
        'mixamorig:LeftForeArm': [-26, 360, 10],
      },
    },
  ],
};

/**
 * Generates Three.js AnimationClips on the actual Mixamo skeleton of a loaded GLB,
 * authored in true anatomical character space (computed from real rest shoulders) so
 * arms, knees, torso, and the rigidly weighted Gada rotate without dislocating joints.
 * Every clip is explicitly tagged `userData.source = 'procedural_temporary'`.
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

  // Save rest local transforms relative to modelRoot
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

  // Restore modelRoot transform immediately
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
    const frames = POSE_TIMELINES[state as ProceduralClipSpec['state']];
    if (!frames || frames.length < 2) continue;

    const times = frames.map((f) => f.t * spec.duration);
    const tracks: THREE.KeyframeTrack[] = [];

    // 1. Hips position track anchored around rest Hips position (zero drift!)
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
    tracks.push(
      new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, hipsPosValues),
    );

    // 2. Bone quaternion tracks computed hierarchically in character space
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

        // Compose world-space anatomical delta: yaw (turn) * pitch (bend) * roll (abduct)
        qYaw.setFromAxisAngle(charUp, yDeg * DEG);
        qPitch.setFromAxisAngle(charLeft, pDeg * DEG);
        qRoll.setFromAxisAngle(charFwd, rDeg * DEG);
        qDelta.copy(qYaw).multiply(qPitch).multiply(qRoll);

        qWorldTarget.copy(qDelta).multiply(rWQ);
        frameWorldQ.set(name, qWorldTarget.clone());

        const parentWQ =
          (parent && frameWorldQ.get(parent)) || restParentWorldQ.get(name)!;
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

// --- Mobile-Optimized Dark-Golden Flame & Energy Superpower VFX ---

export interface SuperpowerVfxHandle {
  group: THREE.Group;
  trigger: (mode: 'superpower_1' | 'superpower_2', durationSec: number, impactAtSec: number) => void;
  stop: () => void;
  update: (dt: number, handAnchor: THREE.Object3D | null) => void;
  dispose: () => void;
}

function createSoftFlameSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(254, 243, 199, 1.0)'); // Crisp golden core
  grad.addColorStop(0.28, 'rgba(245, 158, 11, 0.92)'); // Dark-golden flame
  grad.addColorStop(0.62, 'rgba(180, 83, 9, 0.55)'); // Burnished amber edge
  grad.addColorStop(1.0, 'rgba(69, 26, 3, 0.0)'); // Smoky bronze fadeout
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight dark-golden flame & magical energy emitter strictly gated to Bhima's
 * superpower_1 and superpower_2 animations. Completely hidden during idle, walk, run,
 * jump, basic attacks, defend, hit, victory, defeat, and ordinary movement.
 */
export function createBhimaSuperpowerVfx(isLowMemMobile: boolean): SuperpowerVfxHandle {
  const group = new THREE.Group();
  group.name = 'bhima_superpower_vfx';
  group.visible = false;

  const spriteTex = createSoftFlameSpriteTexture();
  const particleCount = isLowMemMobile ? 36 : 56;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const seeds = new Float32Array(particleCount * 4); // [angle, radius, speed, heightOff]

  const cCore = new THREE.Color('#FDE68A');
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
    size: isLowMemMobile ? 0.55 : 0.62,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(ptsGeo, ptsMat);
  points.frustumCulled = false;
  group.add(points);

  // Dark-golden energy aura ring at feet / impact plane
  const groundRingGeo = new THREE.RingGeometry(0.55, 1.05, 32);
  groundRingGeo.rotateX(-Math.PI / 2);
  const groundRingMat = new THREE.MeshBasicMaterial({
    color: '#D97706',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const groundRing = new THREE.Mesh(groundRingGeo, groundRingMat);
  groundRing.position.y = 0.06;
  group.add(groundRing);

  // Cyclone torus (superpower_2) & fiery impact pillar (superpower_1)
  const vortexTorusGeo = new THREE.TorusGeometry(0.95, 0.08, 8, 36);
  vortexTorusGeo.rotateX(Math.PI / 2);
  const vortexTorusMat = new THREE.MeshBasicMaterial({
    color: '#F59E0B',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const vortexTorus = new THREE.Mesh(vortexTorusGeo, vortexTorusMat);
  vortexTorus.position.y = 0.95;
  group.add(vortexTorus);

  const pillarGeo = new THREE.CylinderGeometry(0.35, 1.05, 3.2, 16, 1, true);
  const pillarMat = new THREE.MeshBasicMaterial({
    color: '#B45309',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.y = 1.6;
  group.add(pillar);

  // Hand glow orb synced strictly to mixamorig:RightHand during superpower
  const handGlowGeo = new THREE.SphereGeometry(0.28, 10, 8);
  const handGlowMat = new THREE.MeshBasicMaterial({
    color: '#F59E0B',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const handGlow = new THREE.Mesh(handGlowGeo, handGlowMat);
  group.add(handGlow);

  let active = false;
  let mode: 'superpower_1' | 'superpower_2' = 'superpower_1';
  let elapsed = 0;
  let duration = 1.05;
  let impactAt = 0.56;
  const handWorldPos = new THREE.Vector3();
  const groupLocalHand = new THREE.Vector3();

  const stop = () => {
    active = false;
    elapsed = 0;
    group.visible = false;
    groundRingMat.opacity = 0;
    vortexTorusMat.opacity = 0;
    pillarMat.opacity = 0;
    handGlowMat.opacity = 0;
    ptsMat.opacity = 0;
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

  const update = (dt: number, handAnchor: THREE.Object3D | null) => {
    if (!active) return;
    elapsed += Math.min(dt, 0.05);
    const t = elapsed / duration;
    if (t >= 1) {
      stop();
      return;
    }

    const posArr = ptsGeo.getAttribute('position') as THREE.BufferAttribute;
    const isImpactPhase = elapsed >= impactAt;
    const postImpactT = isImpactPhase
      ? Math.min(1, (elapsed - impactAt) / Math.max(0.12, duration - impactAt))
      : 0;
    const chargeT = Math.min(1, elapsed / Math.max(0.12, impactAt));

    // Fade in sharply on wind-up, peak at impact, dissipate cleanly to zero
    const envelope = isImpactPhase ? Math.max(0, 1 - postImpactT * 0.96) : Math.sin(chargeT * Math.PI * 0.5);

    if (handAnchor && group.parent) {
      handAnchor.getWorldPosition(handWorldPos);
      groupLocalHand.copy(handWorldPos);
      group.worldToLocal(groupLocalHand);
      handGlow.position.copy(groupLocalHand);
      handGlow.scale.setScalar(0.7 + envelope * 1.15 + (isImpactPhase ? (1 - postImpactT) * 1.2 : 0));
      handGlowMat.opacity = envelope * 0.72;
    } else {
      handGlowMat.opacity = 0;
    }

    if (mode === 'superpower_1') {
      // Meteor Smash: rising dark-golden embers -> ground-shattering pillar burst at impact
      for (let i = 0; i < particleCount; i += 1) {
        const a = seeds[i * 4] + elapsed * 1.9;
        const baseR = seeds[i * 4 + 1];
        const sp = seeds[i * 4 + 2];
        const h0 = seeds[i * 4 + 3];
        const r = isImpactPhase
          ? baseR * 0.65 + postImpactT * (2.2 + sp * 0.45)
          : baseR * (1.25 - chargeT * 0.45);
        const y = isImpactPhase
          ? Math.max(0.08, (1 - postImpactT) * 1.8 * h0 + Math.sin(postImpactT * Math.PI) * 1.15 * (1 - h0 * 0.4))
          : 0.15 + ((h0 + elapsed * sp * 0.7) % 1) * 2.15;
        posArr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.92;

      groundRing.scale.setScalar(isImpactPhase ? 0.8 + postImpactT * 3.1 : 0.45 + chargeT * 0.55);
      groundRingMat.opacity = isImpactPhase ? (1 - postImpactT) * 0.88 : chargeT * 0.36;

      pillar.visible = isImpactPhase;
      if (isImpactPhase) {
        pillar.scale.set(0.65 + postImpactT * 1.35, 0.9 + (1 - postImpactT) * 0.55, 0.65 + postImpactT * 1.35);
        pillarMat.opacity = (1 - postImpactT) * 0.58;
      }
      vortexTorus.visible = false;
    } else {
      // Spinning Tempest Cleave: spiraling horizontal dark-golden flame cyclone
      for (let i = 0; i < particleCount; i += 1) {
        const a = seeds[i * 4] + elapsed * (isImpactPhase ? 9.5 : 5.2);
        const baseR = seeds[i * 4 + 1];
        const h0 = seeds[i * 4 + 3];
        const r = 0.65 + baseR * (isImpactPhase ? 1.85 + postImpactT * 1.45 : 0.9 + chargeT * 0.7);
        const y = 0.2 + h0 * 1.9 + Math.sin(a * 2 + elapsed * 6) * 0.18;
        posArr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
      }
      posArr.needsUpdate = true;
      ptsMat.opacity = envelope * 0.92;

      groundRing.scale.setScalar(0.75 + (isImpactPhase ? 1.2 + postImpactT * 2.2 : chargeT * 0.9));
      groundRingMat.opacity = envelope * 0.76;

      vortexTorus.visible = true;
      vortexTorus.position.y = 0.75 + Math.sin(elapsed * 8) * 0.2;
      vortexTorus.scale.setScalar(0.85 + (isImpactPhase ? 1.05 + postImpactT * 1.35 : chargeT * 0.65));
      vortexTorus.rotation.z = elapsed * 10;
      vortexTorusMat.opacity = envelope * 0.78;
      pillar.visible = false;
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
    pillarGeo.dispose();
    pillarMat.dispose();
    handGlowGeo.dispose();
    handGlowMat.dispose();
    spriteTex.dispose();
  };

  return {group, trigger, stop, update, dispose};
}
