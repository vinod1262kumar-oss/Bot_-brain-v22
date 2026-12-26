/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {getSharedSmokeSprite} from './pbrMaterials';

export interface CharacterDefeatVfxHandle {
  group: THREE.Group;
  trigger: (durationSec?: number, impactAtSec?: number) => void;
  stop: () => void;
  update: (dt: number) => void;
  dispose: () => void;
}

interface DefeatParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  angle: number;
  baseSpeed: number;
  riseSpeed: number;
  spinSpeed: number;
  maxScale: number;
  delayRatio: number;
}

function resolveDefeatPalette(
  characterId: string,
  accentHex: string,
): {primary: string; secondary: string; spark: string} {
  if (characterId === 'bhima') {
    return {
      primary: '#D97706',
      secondary: '#F59E0B',
      spark: '#FEF08A',
    };
  }
  if (characterId === 'shri-ram') {
    return {
      primary: '#9333EA',
      secondary: '#C084FC',
      spark: '#F3E8FF',
    };
  }
  return {
    primary: accentHex || '#F59E0B',
    secondary: '#D97706',
    spark: '#FEF3C7',
  };
}

/**
 * Character-specific Defeat VFX triggered strictly ONCE when entering `defeat` animation state.
 * Remains completely hidden in idle/walk/run/attack/superpower states and disposes all GPU resources cleanly.
 */
export function createCharacterDefeatVfx(
  characterId: string,
  accentHex = '#F59E0B',
  isLowMemMobile = false,
): CharacterDefeatVfxHandle {
  const palette = resolveDefeatPalette(characterId, accentHex);
  const group = new THREE.Group();
  group.visible = false;

  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Floor impact shockwave ring + dust ripple (frames fallen fighter cleanly without obscuring body)
  const ringGeo = track(new THREE.RingGeometry(0.32, 0.5, 32));
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: palette.secondary,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const impactRing = new THREE.Mesh(ringGeo, ringMat);
  impactRing.rotation.x = -Math.PI / 2;
  impactRing.position.set(0, 0.045, -0.35);
  impactRing.visible = false;
  group.add(impactRing);

  const haloGeo = track(new THREE.RingGeometry(0.18, 0.78, 28));
  const haloMat = track(
    new THREE.MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const impactHalo = new THREE.Mesh(haloGeo, haloMat);
  impactHalo.rotation.x = -Math.PI / 2;
  impactHalo.position.set(0, 0.03, -0.35);
  impactHalo.visible = false;
  group.add(impactHalo);

  // Radial embers / light dispersion particles (subtle & non-graphic)
  const particleCount = isLowMemMobile ? 10 : 16;
  const particleGeo = track(new THREE.OctahedronGeometry(0.068, 0));
  const particles: DefeatParticle[] = [];
  for (let i = 0; i < particleCount; i += 1) {
    const mat = track(
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? palette.spark : palette.secondary,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    particles.push({
      mesh,
      mat,
      angle: (i / particleCount) * Math.PI * 2 + (i % 3) * 0.14,
      baseSpeed: 1.05 + (i % 4) * 0.28,
      riseSpeed: 0.55 + (i % 3) * 0.22,
      spinSpeed: (i % 2 === 0 ? 1 : -1) * (3.2 + (i % 3) * 1.1),
      maxScale: 0.75 + (i % 3) * 0.25,
      delayRatio: (i % 4) * 0.05,
    });
  }

  // Soft volumetric sandstone dust puffs triggered on defeat landing (strictly hidden outside defeat state)
  const dustCount = isLowMemMobile ? 4 : 6;
  const smokeSprite = getSharedSmokeSprite();
  const dustPuffs: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    angle: number;
    speed: number;
    maxScale: number;
  }> = [];
  for (let i = 0; i < dustCount; i += 1) {
    const dMat = track(
      new THREE.SpriteMaterial({
        map: smokeSprite,
        color: '#C7A275',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const sp = new THREE.Sprite(dMat);
    sp.visible = false;
    group.add(sp);
    dustPuffs.push({
      sprite: sp,
      mat: dMat,
      angle: (i / dustCount) * Math.PI * 2 + 0.35,
      speed: 0.72 + (i % 3) * 0.24,
      maxScale: 0.95 + (i % 2) * 0.38,
    });
  }

  let active = false;
  let elapsed = 0;
  let totalDurationSec = 2.15;
  let impactAt = 0.68;

  const resetVisuals = () => {
    group.visible = false;
    impactRing.visible = false;
    impactHalo.visible = false;
    ringMat.opacity = 0;
    haloMat.opacity = 0;
    for (let i = 0; i < particles.length; i += 1) {
      particles[i].mesh.visible = false;
      particles[i].mat.opacity = 0;
    }
    for (let i = 0; i < dustPuffs.length; i += 1) {
      dustPuffs[i].sprite.visible = false;
      dustPuffs[i].mat.opacity = 0;
    }
  };

  const trigger = (durationSec = 1.15, impactAtSec = durationSec * 0.6) => {
    active = true;
    elapsed = 0;
    impactAt = Math.max(0.25, impactAtSec);
    totalDurationSec = impactAt + 1.35;
    group.visible = true;
  };

  const stop = () => {
    active = false;
    elapsed = 0;
    resetVisuals();
  };

  const update = (dt: number) => {
    if (!active) return;
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    elapsed += safeDt;

    if (elapsed >= totalDurationSec) {
      stop();
      return;
    }

    // Phase 1: Floor impact shockwave synchronized with defeat fall landing
    if (elapsed >= impactAt) {
      const impactElapsed = elapsed - impactAt;
      const ringDur = 0.95;
      const rt = Math.min(1, impactElapsed / ringDur);
      if (rt < 1) {
        const ease = 1 - Math.pow(1 - rt, 2.2);
        impactRing.visible = true;
        impactRing.scale.setScalar(0.55 + ease * 3.15);
        ringMat.opacity = (1 - rt) * 0.82;

        impactHalo.visible = true;
        impactHalo.scale.setScalar(0.5 + ease * 2.4);
        haloMat.opacity = (1 - rt) * 0.45;
      } else {
        impactRing.visible = false;
        impactHalo.visible = false;
      }

      const dustDur = 1.05;
      const dtNorm = Math.min(1, impactElapsed / dustDur);
      for (let i = 0; i < dustPuffs.length; i += 1) {
        const dp = dustPuffs[i];
        if (dtNorm < 1) {
          const ease = 1 - Math.pow(1 - dtNorm, 2.0);
          dp.sprite.visible = true;
          const r = 0.28 + ease * dp.speed * 1.15;
          dp.sprite.position.set(Math.cos(dp.angle) * r, 0.22 + ease * 0.42, -0.35 + Math.sin(dp.angle) * r);
          const sc = 0.42 + ease * dp.maxScale;
          dp.sprite.scale.set(sc, sc * 0.78, 1);
          dp.mat.opacity = Math.sin(dtNorm * Math.PI) * 0.46;
        } else {
          dp.sprite.visible = false;
          dp.mat.opacity = 0;
        }
      }
    }

    // Phase 2: Gentle dissolving light embers drifting outward (peaks right around landing, never covers body)
    const particleWindow = totalDurationSec - impactAt * 0.35;
    const baseElapsed = Math.max(0, elapsed - impactAt * 0.35);
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const localT = (baseElapsed - p.delayRatio * particleWindow) / Math.max(0.6, particleWindow * 0.85);
      if (localT <= 0 || localT >= 1) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.visible = true;
      const radialDist = 0.48 + localT * p.baseSpeed * 1.45;
      const liftY = 0.14 + Math.sin(localT * Math.PI * 0.85) * p.riseSpeed * 0.85;
      p.mesh.position.set(
        Math.cos(p.angle) * radialDist,
        liftY,
        -0.32 + Math.sin(p.angle) * radialDist,
      );
      p.mesh.rotation.y += p.spinSpeed * safeDt;
      p.mesh.rotation.x += p.spinSpeed * 0.6 * safeDt;
      const scale = p.maxScale * (1 - localT * 0.55);
      p.mesh.scale.setScalar(Math.max(0.05, scale));
      p.mat.opacity = Math.sin(localT * Math.PI) * 0.85;
    }
  };

  const dispose = () => {
    stop();
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore
      }
    });
  };

  return {
    group,
    trigger,
    stop,
    update,
    dispose,
  };
}
