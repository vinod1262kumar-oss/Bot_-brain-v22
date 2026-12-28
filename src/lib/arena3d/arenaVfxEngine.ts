/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Unified zero-GC Fight Arena VFX Engine:
 * - Pooled soft billboarded volumetric smoke & sandstone dust puffs
 * - Pooled additive impact sparks & magical motes
 * - Instanced tumbling sandstone rock chips (gravity + floor bounce + shrink)
 * - Ambient sunlit golden dust motes drifting across the coliseum
 * - Rising embers from the 8 ring braziers
 * - Single pooled dynamic combat PointLight (illuminates sandstone & armor on impacts)
 * - Reusable dynamic ribbon CombatTrailSystem (Gada arc, arrow wake, movement burst)
 *
 * Strict guarantees:
 * - Zero heap allocations inside `update(dt)`.
 * - Automatic fade/recycle and full GPU disposal on unmount.
 * - Headless Node safe (`THREE.Group`/`BufferGeometry`/`InstancedMesh` only).
 */

export interface CombatPalette {
  primary: string;
  secondary: string;
  spark: string;
  smoke: string;
}

export function resolveCombatPalette(heroId: string, fallbackHex = '#F59E0B'): CombatPalette {
  if (heroId === 'bhima') {
    return {
      primary: '#D97706',
      secondary: '#F59E0B',
      spark: '#FEF08A',
      smoke: '#8B6236',
    };
  }
  if (heroId === 'shri-ram') {
    return {
      primary: '#9333EA',
      secondary: '#C084FC',
      spark: '#F3E8FF',
      smoke: '#4C1D95',
    };
  }
  if (heroId === 'arjuna') {
    return {primary: '#2563EB', secondary: '#60A5FA', spark: '#DBEAFE', smoke: '#8A7968'};
  }
  if (heroId === 'hanuman') {
    return {primary: '#EA580C', secondary: '#FB923C', spark: '#FEF3C7', smoke: '#9A6D42'};
  }
  if (heroId === 'shri-krishna') {
    return {primary: '#0284C7', secondary: '#38BDF8', spark: '#E0F2FE', smoke: '#7C6D5E'};
  }
  if (heroId === 'lakshmana') {
    return {primary: '#059669', secondary: '#34D399', spark: '#D1FAE5', smoke: '#7A7260'};
  }
  if (heroId === 'ghatotkacha') {
    return {primary: '#7E22CE', secondary: '#A855F7', spark: '#F3E8FF', smoke: '#5B4961'};
  }
  if (heroId === 'ravana') {
    return {primary: '#B91C1C', secondary: '#EF4444', spark: '#FEE2E2', smoke: '#5A3A36'};
  }
  return {
    primary: fallbackHex || '#D97706',
    secondary: '#F59E0B',
    spark: '#FEF3C7',
    smoke: '#A68358',
  };
}

export interface ArenaParticleSystemOptions {
  smokeSprite: THREE.Texture;
  sparkSprite: THREE.Texture;
  ambientDustCount: number;
  maxSmokePuffs: number;
  maxDebrisChips: number;
  maxSparks: number;
  brazierPositions: Array<[number, number, number]>;
  enableDynamicLight: boolean;
}

export interface ArenaParticleSystemHandle {
  group: THREE.Group;
  spawnImpactBurst: (
    worldPos: THREE.Vector3,
    heroId: string,
    opts?: {
      intensity?: 'light' | 'heavy' | 'superpower' | 'dust';
      accentHex?: string;
      normalDir?: THREE.Vector3;
    },
  ) => void;
  flashCombatLight: (worldPos: THREE.Vector3, colorHex: string, intensity?: number, durationSec?: number) => void;
  setAmbientDustScale: (scale: number) => void;
  update: (dt: number, elapsedSec: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

interface SmokePuffSlot {
  active: boolean;
  age: number;
  maxAge: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  rot: number;
  spin: number;
  color: THREE.Color;
  baseOpacity: number;
}

interface DebrisSlot {
  active: boolean;
  age: number;
  maxAge: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
}

interface BurstSparkSlot {
  active: boolean;
  age: number;
  maxAge: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  g: number;
  b: number;
}

export function createArenaParticleSystem(
  opts: ArenaParticleSystemOptions,
): ArenaParticleSystemHandle {
  const group = new THREE.Group();
  group.name = 'arena_particle_system';

  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // --- 1. Ambient sunlit golden dust motes drifting across coliseum ---
  const ambientCount = Math.max(0, opts.ambientDustCount);
  const ambientPos = new Float32Array(Math.max(1, ambientCount) * 3);
  const ambientSeeds = new Float32Array(Math.max(1, ambientCount) * 4);
  for (let i = 0; i < ambientCount; i += 1) {
    const a = ((i * 2.39996) % (Math.PI * 2));
    const r = 1.6 + ((i * 37) % 100) / 100 * 11.2;
    const y = 0.65 + ((i * 53) % 100) / 100 * 7.5;
    ambientSeeds[i * 4] = a;
    ambientSeeds[i * 4 + 1] = r;
    ambientSeeds[i * 4 + 2] = y;
    ambientSeeds[i * 4 + 3] = 0.25 + ((i * 19) % 100) / 100 * 0.55;
    ambientPos[i * 3] = Math.cos(a) * r;
    ambientPos[i * 3 + 1] = y;
    ambientPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const ambientGeo = track(new THREE.BufferGeometry());
  ambientGeo.setAttribute('position', new THREE.BufferAttribute(ambientPos, 3));
  const ambientMat = track(
    new THREE.PointsMaterial({
      size: 0.14,
      color: '#FCE7B2',
      map: opts.sparkSprite,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const ambientPoints = new THREE.Points(ambientGeo, ambientMat);
  ambientPoints.frustumCulled = false;
  ambientPoints.visible = ambientCount > 0;
  group.add(ambientPoints);

  // --- 2. Rising brazier embers from the 8 ring braziers ---
  const embersPerBrazier = opts.maxSmokePuffs >= 28 ? 5 : 3;
  const emberCount = opts.brazierPositions.length * embersPerBrazier;
  const emberPos = new Float32Array(Math.max(1, emberCount) * 3);
  const emberSeeds = new Float32Array(Math.max(1, emberCount) * 3);
  for (let i = 0; i < emberCount; i += 1) {
    emberSeeds[i * 3] = i % Math.max(1, opts.brazierPositions.length);
    emberSeeds[i * 3 + 1] = (i * 0.37) % 1;
    emberSeeds[i * 3 + 2] = 0.55 + ((i * 17) % 100) / 180;
  }
  const emberGeo = track(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = track(
    new THREE.PointsMaterial({
      size: 0.16,
      color: '#FBBF24',
      map: opts.sparkSprite,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const emberPoints = new THREE.Points(emberGeo, emberMat);
  emberPoints.frustumCulled = false;
  emberPoints.visible = emberCount > 0;
  group.add(emberPoints);

  // --- 3. Pooled directional combat sparks & magic motes ---
  const maxSparks = Math.max(16, opts.maxSparks);
  const sparkSlots: BurstSparkSlot[] = Array.from({length: maxSparks}, () => ({
    active: false,
    age: 0,
    maxAge: 0.5,
    px: 0,
    py: -50,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    r: 1,
    g: 0.9,
    b: 0.5,
  }));
  const sparkPosArr = new Float32Array(maxSparks * 3);
  const sparkColArr = new Float32Array(maxSparks * 3);
  for (let i = 0; i < maxSparks; i += 1) {
    sparkPosArr[i * 3 + 1] = -50;
  }
  const sparkGeo = track(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPosArr, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColArr, 3));
  const sparkMat = track(
    new THREE.PointsMaterial({
      size: 0.34,
      map: opts.sparkSprite,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);
  let sparkCursor = 0;

  // --- 4. Pooled billboarded volumetric smoke & dust puffs ---
  const maxSmoke = Math.max(6, opts.maxSmokePuffs);
  const smokeGeo = track(new THREE.PlaneGeometry(1, 1));
  const smokeSlots: SmokePuffSlot[] = [];
  const smokeMeshes: THREE.Mesh[] = [];
  const smokeMats: THREE.MeshBasicMaterial[] = [];

  for (let i = 0; i < maxSmoke; i += 1) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        map: opts.smokeSprite,
        color: '#D4A874',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(smokeGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    smokeMats.push(mat);
    smokeMeshes.push(mesh);
    smokeSlots.push({
      active: false,
      age: 0,
      maxAge: 0.85,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startScale: 0.5,
      endScale: 1.8,
      rot: 0,
      spin: 0,
      color: new THREE.Color('#C89E68'),
      baseOpacity: 0.5,
    });
  }
  let smokeCursor = 0;

  // --- 4b. Pooled additive glowing fire-core puffs for real fire inside explosions ---
  const maxFire = Math.max(4, Math.min(18, Math.ceil(maxSmoke * 0.65)));
  const fireSlots: SmokePuffSlot[] = [];
  const fireMeshes: THREE.Mesh[] = [];
  const fireMats: THREE.MeshBasicMaterial[] = [];

  for (let i = 0; i < maxFire; i += 1) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        map: opts.smokeSprite,
        color: '#FF9B26',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(smokeGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    group.add(mesh);
    fireMats.push(mat);
    fireMeshes.push(mesh);
    fireSlots.push({
      active: false,
      age: 0,
      maxAge: 0.42,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startScale: 0.4,
      endScale: 1.5,
      rot: 0,
      spin: 0,
      color: new THREE.Color('#FF9B26'),
      baseOpacity: 0.85,
    });
  }
  let fireCursor = 0;

  // --- 5. Instanced tumbling sandstone rock chips ---
  const maxDebris = Math.max(4, opts.maxDebrisChips);
  const debrisGeo = track(new THREE.DodecahedronGeometry(0.085, 0));
  // Subtle non-uniform erosion jitter on rock chip vertices once at startup
  const dPos = debrisGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < dPos.count; i += 1) {
    const j = 0.78 + ((i * 29) % 10) * 0.044;
    dPos.setXYZ(i, dPos.getX(i) * j, dPos.getY(i) * (0.72 + (i % 3) * 0.14), dPos.getZ(i) * j);
  }
  debrisGeo.computeVertexNormals();
  const debrisMat = track(
    new THREE.MeshStandardMaterial({
      color: '#B88952',
      roughness: 0.9,
      metalness: 0.05,
    }),
  );
  const debrisInst = new THREE.InstancedMesh(debrisGeo, debrisMat, maxDebris);
  debrisInst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const debrisSlots: DebrisSlot[] = Array.from({length: maxDebris}, (_, i) => {
    dummy.position.set(0, -50, 0);
    dummy.scale.setScalar(0.0001);
    dummy.updateMatrix();
    debrisInst.setMatrixAt(i, dummy.matrix);
    return {
      active: false,
      age: 0,
      maxAge: 0.9,
      px: 0,
      py: -50,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      scale: 1,
    };
  });
  debrisInst.instanceMatrix.needsUpdate = true;
  group.add(debrisInst);
  let debrisCursor = 0;

  // --- 6. Single pooled dynamic combat PointLight ---
  const combatLight = opts.enableDynamicLight ? new THREE.PointLight('#F59E0B', 0, 16, 1.55) : null;
  if (combatLight) {
    combatLight.position.set(0, 1.5, 0);
    group.add(combatLight);
  }
  let lightAge = 0;
  let lightDuration = 0.45;
  let lightPeakIntensity = 0;

  const tmpColor = new THREE.Color();
  const tmpColor2 = new THREE.Color();
  let ambientScale = 1.0;

  const flashCombatLight = (
    worldPos: THREE.Vector3,
    colorHex: string,
    intensity = 5.5,
    durationSec = 0.42,
  ) => {
    if (!combatLight) return;
    combatLight.color.set(colorHex);
    combatLight.position.set(worldPos.x, Math.max(0.65, worldPos.y + 1.15), worldPos.z);
    lightPeakIntensity = intensity;
    lightDuration = Math.max(0.18, durationSec);
    lightAge = 0;
    combatLight.intensity = intensity;
  };

  const spawnImpactBurst: ArenaParticleSystemHandle['spawnImpactBurst'] = (
    worldPos,
    heroId,
    burstOpts,
  ) => {
    const intensity = burstOpts?.intensity ?? 'light';
    const pal = resolveCombatPalette(heroId, burstOpts?.accentHex);
    tmpColor.set(pal.spark);
    tmpColor2.set(pal.secondary);

    const sparkCount =
      intensity === 'superpower' ? 28 : intensity === 'heavy' ? 18 : intensity === 'dust' ? 0 : 10;
    const smokeCount =
      intensity === 'superpower' ? 7 : intensity === 'heavy' ? 5 : intensity === 'dust' ? 2 : 2;
    const fireCount =
      intensity === 'superpower' ? 5 : intensity === 'heavy' ? 3 : intensity === 'dust' ? 0 : 1;
    const rockCount =
      intensity === 'superpower' ? 12 : intensity === 'heavy' ? 7 : intensity === 'dust' ? 0 : 3;

    // Sparks
    for (let i = 0; i < sparkCount; i += 1) {
      const slot = sparkSlots[sparkCursor];
      sparkCursor = (sparkCursor + 1) % maxSparks;
      const a = Math.random() * Math.PI * 2;
      const spd = (intensity === 'superpower' ? 3.5 : 2.3) + Math.random() * 3.1;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 0.36 + Math.random() * 0.36;
      slot.px = worldPos.x + Math.cos(a) * 0.2;
      slot.py = Math.max(0.35, worldPos.y + 0.85 + (Math.random() - 0.5) * 0.55);
      slot.pz = worldPos.z + Math.sin(a) * 0.2;
      slot.vx = Math.cos(a) * spd;
      slot.vy = 1.8 + Math.random() * (intensity === 'superpower' ? 4.2 : 2.6);
      slot.vz = Math.sin(a) * spd;
      const useHot = i % 3 === 0;
      slot.r = useHot ? tmpColor.r : tmpColor2.r;
      slot.g = useHot ? tmpColor.g : tmpColor2.g;
      slot.b = useHot ? tmpColor.b : tmpColor2.b;
    }

    // Inner blazing fire-core puffs inside explosion smoke plumes
    for (let i = 0; i < fireCount; i += 1) {
      const slot = fireSlots[fireCursor];
      const mat = fireMats[fireCursor];
      fireCursor = (fireCursor + 1) % maxFire;
      const a = (i / Math.max(1, fireCount)) * Math.PI * 2 + Math.random() * 0.5;
      const dist = intensity === 'superpower' ? 0.36 : 0.16;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = intensity === 'superpower' ? 0.46 : 0.34;
      slot.px = worldPos.x + Math.cos(a) * dist;
      slot.py = Math.max(0.28, worldPos.y + 0.52 + (Math.random() - 0.5) * 0.2);
      slot.pz = worldPos.z + Math.sin(a) * dist;
      slot.vx = Math.cos(a) * (intensity === 'superpower' ? 1.1 : 0.55);
      slot.vy = 0.75 + Math.random() * 0.55;
      slot.vz = Math.sin(a) * (intensity === 'superpower' ? 1.1 : 0.55);
      slot.startScale = intensity === 'superpower' ? 0.62 : 0.38;
      slot.endScale = intensity === 'superpower' ? 2.15 : 1.35;
      slot.rot = Math.random() * Math.PI * 2;
      slot.spin = (Math.random() - 0.5) * 2.4;
      slot.color.set(i % 2 === 0 ? '#FFF0B8' : '#FF7A18');
      slot.baseOpacity = intensity === 'superpower' ? 0.92 : 0.78;
      mat.color.copy(slot.color);
    }

    // Billowing volumetric dust/smoke puffs (rich dark soot mixed with warm ochre dust)
    for (let i = 0; i < smokeCount; i += 1) {
      const slot = smokeSlots[smokeCursor];
      const mat = smokeMats[smokeCursor];
      smokeCursor = (smokeCursor + 1) % maxSmoke;
      const a = (i / Math.max(1, smokeCount)) * Math.PI * 2 + Math.random() * 0.4;
      const dist = intensity === 'superpower' ? 0.55 : 0.28;
      slot.active = true;
      slot.age = 0;
      slot.maxAge = intensity === 'superpower' ? 1.05 : 0.74;
      slot.px = worldPos.x + Math.cos(a) * dist;
      slot.py = Math.max(0.18, worldPos.y + (intensity === 'dust' ? 0.2 : 0.52));
      slot.pz = worldPos.z + Math.sin(a) * dist;
      slot.vx = Math.cos(a) * (intensity === 'superpower' ? 1.55 : 0.95);
      slot.vy = intensity === 'superpower' ? 1.12 + Math.random() * 0.65 : 0.58 + Math.random() * 0.38;
      slot.vz = Math.sin(a) * (intensity === 'superpower' ? 1.55 : 0.95);
      slot.startScale = intensity === 'superpower' ? 0.78 : 0.48;
      slot.endScale = intensity === 'superpower' ? 2.75 : intensity === 'dust' ? 1.45 : 1.85;
      slot.rot = Math.random() * Math.PI * 2;
      slot.spin = (Math.random() - 0.5) * 1.4;
      const soot = (intensity === 'superpower' || intensity === 'heavy') && i % 3 === 1;
      const tintedMagic = intensity === 'superpower' && i % 3 === 0;
      slot.color.set(soot ? '#3B2F28' : tintedMagic ? pal.smoke : '#C89F6B');
      slot.baseOpacity = intensity === 'superpower' ? 0.56 : 0.42;
      mat.color.copy(slot.color);
    }

    // Tumbling sandstone debris chips
    for (let i = 0; i < rockCount; i += 1) {
      const slot = debrisSlots[debrisCursor];
      debrisCursor = (debrisCursor + 1) % maxDebris;
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * (intensity === 'superpower' ? 3.2 : 2.1);
      slot.active = true;
      slot.age = 0;
      slot.maxAge = 0.72 + Math.random() * 0.45;
      slot.px = worldPos.x + Math.cos(a) * 0.18;
      slot.py = Math.max(0.12, worldPos.y + 0.15);
      slot.pz = worldPos.z + Math.sin(a) * 0.18;
      slot.vx = Math.cos(a) * spd;
      slot.vy = 2.6 + Math.random() * (intensity === 'superpower' ? 3.5 : 2.2);
      slot.vz = Math.sin(a) * spd;
      slot.rx = Math.random() * 6;
      slot.ry = Math.random() * 6;
      slot.rz = Math.random() * 6;
      slot.vrx = (Math.random() - 0.5) * 14;
      slot.vry = (Math.random() - 0.5) * 14;
      slot.vrz = (Math.random() - 0.5) * 14;
      slot.scale = (intensity === 'superpower' ? 1.0 : 0.75) + Math.random() * 0.65;
    }

    if (intensity !== 'dust') {
      flashCombatLight(
        worldPos,
        pal.secondary,
        intensity === 'superpower' ? 7.2 : intensity === 'heavy' ? 4.4 : 2.6,
        intensity === 'superpower' ? 0.62 : 0.34,
      );
    }
  };

  const setAmbientDustScale = (scale: number) => {
    ambientScale = Math.max(0, Math.min(1, scale));
    ambientMat.opacity = 0.44 * ambientScale;
    ambientPoints.visible = ambientCount > 0 && ambientScale > 0.05;
  };

  const update = (dt: number, elapsedSec: number, cameraPos: THREE.Vector3) => {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);

    // 1. Ambient sunlit dust motes
    if (ambientPoints.visible) {
      const aAttr = ambientGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < ambientCount; i += 1) {
        const a0 = ambientSeeds[i * 4];
        const r = ambientSeeds[i * 4 + 1];
        const y0 = ambientSeeds[i * 4 + 2];
        const sp = ambientSeeds[i * 4 + 3];
        const angle = a0 + elapsedSec * 0.045 * sp;
        const y = 0.65 + ((y0 + elapsedSec * 0.14 * sp) % 7.5);
        aAttr.setXYZ(i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      }
      aAttr.needsUpdate = true;
    }

    // 2. Rising brazier embers
    if (emberPoints.visible && opts.brazierPositions.length > 0) {
      const eAttr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < emberCount; i += 1) {
        const bIdx = emberSeeds[i * 3] | 0;
        const phase = emberSeeds[i * 3 + 1];
        const spd = emberSeeds[i * 3 + 2];
        const [bx, , bz] = opts.brazierPositions[bIdx];
        const life = (phase + elapsedSec * spd * 0.45) % 1;
        const wobble = elapsedSec * 2.5 + i * 1.9;
        eAttr.setXYZ(
          i,
          bx + Math.sin(wobble) * (0.14 + life * 0.24),
          1.92 + life * 2.15,
          bz + Math.cos(wobble * 0.8) * (0.14 + life * 0.24),
        );
      }
      eAttr.needsUpdate = true;
    }

    // 3. Burst sparks
    let sparkDirty = false;
    const sPos = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    const sCol = sparkGeo.getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < maxSparks; i += 1) {
      const slot = sparkSlots[i];
      if (!slot.active) continue;
      sparkDirty = true;
      slot.age += safeDt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        sPos.setXYZ(i, 0, -50, 0);
        continue;
      }
      slot.vy -= 7.8 * safeDt;
      slot.px += slot.vx * safeDt;
      slot.py += slot.vy * safeDt;
      slot.pz += slot.vz * safeDt;
      if (slot.py < 0.05) {
        slot.py = 0.05;
        slot.vy *= -0.35;
        slot.vx *= 0.65;
        slot.vz *= 0.65;
      }
      const fade = 1 - slot.age / slot.maxAge;
      sPos.setXYZ(i, slot.px, slot.py, slot.pz);
      sCol.setXYZ(i, slot.r * fade, slot.g * fade, slot.b * fade);
    }
    if (sparkDirty) {
      sPos.needsUpdate = true;
      sCol.needsUpdate = true;
    }

    // 4. Billboarded volumetric smoke & dust puffs
    for (let i = 0; i < maxSmoke; i += 1) {
      const slot = smokeSlots[i];
      if (!slot.active) continue;
      const mesh = smokeMeshes[i];
      const mat = smokeMats[i];
      slot.age += safeDt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        mesh.visible = false;
        mat.opacity = 0;
        continue;
      }
      const t = slot.age / slot.maxAge;
      const easeOut = 1 - (1 - t) * (1 - t);
      slot.vx *= Math.max(0, 1 - safeDt * 1.9);
      slot.vz *= Math.max(0, 1 - safeDt * 1.9);
      slot.px += slot.vx * safeDt;
      slot.py += slot.vy * safeDt;
      slot.pz += slot.vz * safeDt;
      slot.rot += slot.spin * safeDt;

      mesh.visible = true;
      mesh.position.set(slot.px, slot.py, slot.pz);
      mesh.lookAt(cameraPos);
      mesh.rotateZ(slot.rot);
      mesh.scale.setScalar(slot.startScale + (slot.endScale - slot.startScale) * easeOut);
      mat.opacity = Math.sin(t * Math.PI) * slot.baseOpacity * (1 - t * 0.45);
    }

    // 4b. Additive glowing inner fire-core puffs
    for (let i = 0; i < maxFire; i += 1) {
      const slot = fireSlots[i];
      if (!slot.active) continue;
      const mesh = fireMeshes[i];
      const mat = fireMats[i];
      slot.age += safeDt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        mesh.visible = false;
        mat.opacity = 0;
        continue;
      }
      const t = slot.age / slot.maxAge;
      const easeOut = 1 - (1 - t) * (1 - t);
      slot.vx *= Math.max(0, 1 - safeDt * 2.5);
      slot.vz *= Math.max(0, 1 - safeDt * 2.5);
      slot.px += slot.vx * safeDt;
      slot.py += slot.vy * safeDt;
      slot.pz += slot.vz * safeDt;
      slot.rot += slot.spin * safeDt;

      mesh.visible = true;
      mesh.position.set(slot.px, slot.py, slot.pz);
      mesh.lookAt(cameraPos);
      mesh.rotateZ(slot.rot);
      mesh.scale.setScalar(slot.startScale + (slot.endScale - slot.startScale) * easeOut);
      // Hot yellow-white flash rapidly cools into burning deep orange
      mat.opacity = Math.pow(1 - t, 1.35) * slot.baseOpacity;
    }

    // 5. Instanced tumbling sandstone rock chips
    let debrisDirty = false;
    for (let i = 0; i < maxDebris; i += 1) {
      const slot = debrisSlots[i];
      if (!slot.active) continue;
      debrisDirty = true;
      slot.age += safeDt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        debrisInst.setMatrixAt(i, dummy.matrix);
        continue;
      }
      slot.vy -= 13.5 * safeDt;
      slot.px += slot.vx * safeDt;
      slot.py += slot.vy * safeDt;
      slot.pz += slot.vz * safeDt;
      if (slot.py < 0.06) {
        slot.py = 0.06;
        slot.vy = Math.abs(slot.vy) * 0.34;
        slot.vx *= 0.62;
        slot.vz *= 0.62;
      }
      slot.rx += slot.vrx * safeDt;
      slot.ry += slot.vry * safeDt;
      slot.rz += slot.vrz * safeDt;
      const t = slot.age / slot.maxAge;
      const shrink = t > 0.72 ? (1 - t) / 0.28 : 1;
      dummy.position.set(slot.px, slot.py, slot.pz);
      dummy.rotation.set(slot.rx, slot.ry, slot.rz);
      dummy.scale.setScalar(Math.max(0.01, slot.scale * shrink));
      dummy.updateMatrix();
      debrisInst.setMatrixAt(i, dummy.matrix);
    }
    if (debrisDirty) {
      debrisInst.instanceMatrix.needsUpdate = true;
    }

    // 6. Dynamic combat point light decay
    if (combatLight && combatLight.intensity > 0.01) {
      lightAge += safeDt;
      const lt = Math.min(1, lightAge / lightDuration);
      combatLight.intensity = lightPeakIntensity * Math.pow(1 - lt, 2.0);
      if (lt >= 1) combatLight.intensity = 0;
    }
  };

  const dispose = () => {
    debrisInst.dispose();
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore already disposed
      }
    });
  };

  return {group, spawnImpactBurst, flashCombatLight, setAmbientDustScale, update, dispose};
}

// --- Reusable Dynamic Ribbon Combat Motion Trails (Weapon Arcs & Fast Movement) ---

export interface CombatTrailHandle {
  mesh: THREE.Mesh;
  pushSample: (worldPos: THREE.Vector3, widthVec: THREE.Vector3) => void;
  setColor: (hex: string, opacity?: number) => void;
  clear: () => void;
  update: (dt: number, active: boolean) => void;
  dispose: () => void;
}

export function createRibbonTrail(
  maxSegments = 14,
  colorHex = '#FDE68A',
  baseOpacity = 0.65,
): CombatTrailHandle {
  const count = Math.max(4, maxSegments);
  const vertices = new Float32Array(count * 2 * 3);
  const colors = new Float32Array(count * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < count - 1; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: baseOpacity,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const baseColor = new THREE.Color(colorHex);
  const samplesA = Array.from({length: count}, () => new THREE.Vector3());
  const samplesB = Array.from({length: count}, () => new THREE.Vector3());
  let sampleCount = 0;
  let fadeOpacity = 0;

  const rebuildGeometry = () => {
    const pAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const cAttr = geo.getAttribute('color') as THREE.BufferAttribute;
    const denom = Math.max(1, sampleCount - 1);
    for (let i = 0; i < count; i += 1) {
      const idx = Math.min(i, Math.max(0, sampleCount - 1));
      const a = samplesA[idx];
      const b = samplesB[idx];
      pAttr.setXYZ(i * 2, a.x, a.y, a.z);
      pAttr.setXYZ(i * 2 + 1, b.x, b.y, b.z);
      const t = sampleCount > 1 ? 1 - idx / denom : 0;
      const gain = t * t;
      cAttr.setXYZ(i * 2, baseColor.r * gain, baseColor.g * gain, baseColor.b * gain);
      cAttr.setXYZ(i * 2 + 1, baseColor.r * gain * 0.8, baseColor.g * gain * 0.8, baseColor.b * gain * 0.8);
    }
    pAttr.needsUpdate = true;
    cAttr.needsUpdate = true;
  };

  const pushSample = (worldPos: THREE.Vector3, widthVec: THREE.Vector3) => {
    for (let i = count - 1; i > 0; i -= 1) {
      samplesA[i].copy(samplesA[i - 1]);
      samplesB[i].copy(samplesB[i - 1]);
    }
    samplesA[0].copy(worldPos).add(widthVec);
    samplesB[0].copy(worldPos).sub(widthVec);
    sampleCount = Math.min(count, sampleCount + 1);
    fadeOpacity = baseOpacity;
    if (sampleCount >= 2) {
      mesh.visible = true;
      rebuildGeometry();
    }
  };

  const setColor = (hex: string, opacity?: number) => {
    baseColor.set(hex);
    if (typeof opacity === 'number') {
      baseOpacity = opacity;
    }
  };

  const clear = () => {
    sampleCount = 0;
    fadeOpacity = 0;
    mesh.visible = false;
  };

  const update = (dt: number, active: boolean) => {
    if (!mesh.visible) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    if (!active) {
      fadeOpacity -= safeDt * 3.8;
      if (fadeOpacity <= 0.01) {
        clear();
        return;
      }
      mat.opacity = fadeOpacity;
    } else {
      mat.opacity = fadeOpacity;
    }
  };

  const dispose = () => {
    clear();
    geo.dispose();
    mat.dispose();
  };

  return {mesh, pushSample, setColor, clear, update, dispose};
}
