import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {
  buildOutdoorColiseumEnvMap,
  createArenaPbrMaps,
  type ArenaPbrMapSet,
} from '@/src/lib/arena3d/pbrMaterials';
import {createCanyonVisualShowcase} from '@/src/lib/arena3d/canyonVisualShowcase';
import {getArenaPerfProfile, type ArenaPerfProfile} from '@/src/lib/arena3d/perfConfig';
import type {ArenaCameraPreset} from '@/src/lib/types';

export interface ColiseumUpdateOptions {
  heroEyeHeight?: number;
  heroSpeedRatio?: number;
  heroGrounded?: boolean;
}

export interface ColiseumEnvironmentHandle {
  group: THREE.Group;
  fightingPlatformRadius: number;
  pbrMaps: ArenaPbrMapSet;
  brazierPositions: Array<[number, number, number]>;
  cameraTargets: Record<ArenaCameraPreset, {pos: THREE.Vector3; look: THREE.Vector3}>;
  setCameraPreset: (preset: ArenaCameraPreset, heroPos?: THREE.Vector3, oppPos?: THREE.Vector3) => void;
  cancelPresetTransition: () => void;
  nudgeChaseOrbit: (dYawRad: number, dPitchRad: number, dDist?: number) => void;
  setChaseOrbitTargets: (yawRad: number, pitchRad: number) => void;
  getChaseOrbit: () => {yaw: number; pitch: number; dist: number};
  resetChaseOrbit: (heroPos?: THREE.Vector3, oppPos?: THREE.Vector3) => void;
  frameFightEnd: (defeatedPos: THREE.Vector3, victorPos: THREE.Vector3) => void;
  setAbilityCameraKick: (strength?: number) => void;
  isChaseActive: () => boolean;
  isFirstPersonActive: () => boolean;
  isPlayerViewActive: () => boolean;
  triggerScreenShake: (strength?: number) => void;
  update: (
    elapsedSec: number,
    dt: number,
    heroPos: THREE.Vector3,
    oppPos: THREE.Vector3,
    options?: ColiseumUpdateOptions,
  ) => void;
  dispose: () => void;
}

/**
 * Deterministic lightweight 3D vertex displacement helper for weathered sandstone rock clusters.
 */
function buildWeatheredRockGeometry(radius: number): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n =
      Math.sin(vx * 3.7 + vy * 2.1 + vz * 1.9) * 0.14 +
      Math.cos(vx * 6.3 - vz * 4.8) * 0.08;
    const scale = 1.0 + n;
    // Slightly flatten bottoms so boulders nest firmly into sandstone dust
    const yScale = vy < 0 ? 0.68 : 0.92;
    pos.setXYZ(i, vx * scale * 1.18, vy * scale * yScale, vz * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Red & Blue hanging swallowtail banners with golden crest emblems matching the reference coliseum.
 */
function createBannerTexture(primaryHex: string, emblemHex: string, maxAniso: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, w, h);

  // Darker vertical fold shading
  const shade = ctx.createLinearGradient(0, 0, w, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0.22)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  shade.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  // Gold woven border
  ctx.strokeStyle = emblemHex;
  ctx.lineWidth = 7;
  ctx.strokeRect(7, 7, w - 14, h - 22);

  // Reference golden winged trident/crown insignia
  ctx.fillStyle = emblemHex;
  ctx.beginPath();
  ctx.moveTo(w / 2, h * 0.23);
  ctx.lineTo(w * 0.72, h * 0.36);
  ctx.lineTo(w * 0.62, h * 0.44);
  ctx.lineTo(w / 2, h * 0.62);
  ctx.lineTo(w * 0.38, h * 0.44);
  ctx.lineTo(w * 0.28, h * 0.36);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a vertical fluted shaft geometry approximating carved sandstone coliseum columns.
 */
function buildFlutedColumnGeometry(topR: number, botR: number, height: number, flutes = 16): THREE.BufferGeometry {
  const radialSegs = flutes * 2;
  const geo = new THREE.CylinderGeometry(topR, botR, height, radialSegs, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    // Keep top/bottom bands crisp while carving shallow vertical flutes along the shaft body
    const ny = Math.abs(vy) / (height * 0.5);
    if (ny < 0.88) {
      const r = Math.hypot(vx, vz);
      if (r > 0.01) {
        const angle = Math.atan2(vz, vx);
        const fluteDepth = Math.max(0, Math.cos(angle * flutes)) * 0.032 * (1 - ny * 0.35);
        const scale = (r - fluteDepth) / r;
        pos.setX(i, vx * scale);
        pos.setZ(i, vz * scale);
      }
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildColiseumEnvironment(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  renderer: THREE.WebGLRenderer,
  softwareGlOrPerf: boolean | ArenaPerfProfile,
): ColiseumEnvironmentHandle {
  const perf: ArenaPerfProfile =
    typeof softwareGlOrPerf === 'boolean'
      ? {
          ...getArenaPerfProfile(1.75),
          isSoftwareGl: softwareGlOrPerf,
          shadowsEnabled: !softwareGlOrPerf,
        }
      : softwareGlOrPerf;

  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const maxAniso = Math.min(perf.maxAnisotropy, renderer.capabilities.getMaxAnisotropy());
  const pbrMaps = createArenaPbrMaps(perf.proceduralTexSize, maxAniso);
  track(pbrMaps);

  // Sunlit outdoor sky backdrop, golden aerial depth haze, and matching outdoor PMREM IBL
  scene.background = pbrMaps.sunSkyTexture;
  scene.fog = new THREE.FogExp2('#E8C99B', 0.0072);

  const envTarget = track(buildOutdoorColiseumEnvMap(renderer));
  scene.environment = envTarget.texture;

  // Warm sunlit key + cool azure sky hemisphere + subtle bounce + crisp opposite rim backlight
  const hemi = new THREE.HemisphereLight('#BEE3F8', '#9C6B3B', 1.05);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight('#FFE5B4', 2.85);
  sunLight.position.set(18, 28, 16);
  if (perf.shadowsEnabled) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(perf.shadowMapSize, perf.shadowMapSize);
    sunLight.shadow.camera.near = 4;
    sunLight.shadow.camera.far = 62;
    const d = 13.5;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.032;
  }
  scene.add(sunLight);

  const warmBounce = new THREE.DirectionalLight('#FDBA74', 0.58);
  warmBounce.position.set(-16, 12, -16);
  scene.add(warmBounce);

  const rimBackLight = new THREE.DirectionalLight('#CFE8FF', 0.72);
  rimBackLight.position.set(-15, 16, 18);
  scene.add(rimBackLight);

  // Bounded 2 torch glow lights for entrance braziers (<= 3 point lights including pooled combat light)
  const northTorchLight = new THREE.PointLight('#FB923C', 3.1, 22, 1.6);
  northTorchLight.position.set(0, 3.6, -13.2);
  scene.add(northTorchLight);

  const southTorchLight = new THREE.PointLight('#FB923C', 3.1, 22, 1.6);
  southTorchLight.position.set(0, 3.6, 13.2);
  scene.add(southTorchLight);

  const redBannerTex = track(createBannerTexture('#A61B1B', '#F5C451', maxAniso));
  const blueBannerTex = track(createBannerTexture('#1E40AF', '#F5C451', maxAniso));

  const group = new THREE.Group();
  scene.add(group);

  // Shared PBR Materials with micro-detail normal & roughness maps
  const sandstoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#D4A96C',
      map: pbrMaps.wallAlbedo,
      normalMap: pbrMaps.wallNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: pbrMaps.wallRoughness,
      roughness: 0.92,
      metalness: 0.05,
      envMapIntensity: 0.72,
    }),
  );
  const darkSandstoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#9F7441',
      normalMap: pbrMaps.stoneDetailNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: pbrMaps.stoneDetailRoughness,
      roughness: 0.94,
      metalness: 0.04,
      envMapIntensity: 0.62,
    }),
  );
  const paleSandstoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E7C997',
      normalMap: pbrMaps.stoneDetailNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: pbrMaps.stoneDetailRoughness,
      roughness: 0.84,
      metalness: 0.06,
      envMapIntensity: 0.78,
    }),
  );
  const goldTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E0AB40',
      roughness: 0.28,
      metalness: 0.88,
      envMapIntensity: 1.35,
    }),
  );
  const bronzeStatueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#C79B52',
      normalMap: pbrMaps.stoneDetailNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.36,
      metalness: 0.78,
      envMapIntensity: 1.25,
    }),
  );
  const wroughtIronMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2A2522',
      roughness: 0.56,
      metalness: 0.78,
      envMapIntensity: 0.95,
    }),
  );
  const canopyRedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#A61B21',
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
      envMapIntensity: 0.55,
    }),
  );
  const redBannerMat = track(
    new THREE.MeshStandardMaterial({
      map: redBannerTex,
      roughness: 0.74,
      metalness: 0.06,
      side: THREE.DoubleSide,
      envMapIntensity: 0.62,
    }),
  );
  const blueBannerMat = track(
    new THREE.MeshStandardMaterial({
      map: blueBannerTex,
      roughness: 0.74,
      metalness: 0.06,
      side: THREE.DoubleSide,
      envMapIntensity: 0.62,
    }),
  );
  const timberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#6E472A',
      map: pbrMaps.woodAlbedo,
      normalMap: pbrMaps.woodNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.86,
      metalness: 0.06,
      envMapIntensity: 0.62,
    }),
  );
  const emberBedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#451A03',
      emissive: '#EA580C',
      emissiveIntensity: 2.35,
      roughness: 0.65,
      metalness: 0.1,
    }),
  );
  const outerFlameMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FDBA74',
      emissive: '#F97316',
      emissiveIntensity: 2.4,
      roughness: 0.25,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const innerFlameMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF9C3',
      emissive: '#FACC15',
      emissiveIntensity: 3.1,
      roughness: 0.2,
    }),
  );

  // 1. Wide outer sandy arena pit floor
  const pitGeo = track(new THREE.CircleGeometry(30, 48));
  const pitMesh = new THREE.Mesh(pitGeo, darkSandstoneMat);
  pitMesh.rotation.x = -Math.PI / 2;
  pitMesh.position.y = -0.38;
  pitMesh.receiveShadow = perf.shadowsEnabled;
  group.add(pitMesh);

  // 2. Large Circular Fighting Platform in Center (9.6m radius + concentric stone curb + bronze ticks + winged crest)
  const fightingPlatformRadius = 9.6;
  const platformBodyGeo = track(
    new THREE.CylinderGeometry(fightingPlatformRadius, fightingPlatformRadius + 0.45, 0.4, 56),
  );
  const platformFloorMat = track(
    new THREE.MeshStandardMaterial({
      map: pbrMaps.floorAlbedo,
      normalMap: pbrMaps.floorNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: pbrMaps.floorRoughness,
      roughness: 0.88,
      metalness: 0.1,
      envMapIntensity: 0.78,
    }),
  );
  const platformDiscGeo = track(new THREE.CircleGeometry(fightingPlatformRadius - 0.14, 56));

  const platformBody = new THREE.Mesh(platformBodyGeo, darkSandstoneMat);
  platformBody.position.y = -0.21;
  platformBody.receiveShadow = perf.shadowsEnabled;
  group.add(platformBody);

  const platformTop = new THREE.Mesh(platformDiscGeo, platformFloorMat);
  platformTop.rotation.x = -Math.PI / 2;
  platformTop.position.y = 0.002;
  platformTop.receiveShadow = perf.shadowsEnabled;
  group.add(platformTop);

  const curbGeo = track(new THREE.TorusGeometry(fightingPlatformRadius - 0.04, 0.2, 12, 64));
  const curbMesh = new THREE.Mesh(curbGeo, paleSandstoneMat);
  curbMesh.rotation.x = Math.PI / 2;
  curbMesh.position.y = 0.04;
  curbMesh.receiveShadow = perf.shadowsEnabled;
  group.add(curbMesh);

  const goldRingGeo = track(new THREE.TorusGeometry(fightingPlatformRadius - 0.46, 0.065, 10, 64));
  const goldRingMesh = new THREE.Mesh(goldRingGeo, goldTrimMat);
  goldRingMesh.rotation.x = Math.PI / 2;
  goldRingMesh.position.y = 0.028;
  group.add(goldRingMesh);

  // Bronze inlay medallion studs along the fighting ring curb
  const dummy = new THREE.Object3D();
  const curbTickGeo = track(new THREE.BoxGeometry(0.16, 0.08, 0.34));
  const curbTickCount = 32;
  const curbTickInst = new THREE.InstancedMesh(curbTickGeo, bronzeStatueMat, curbTickCount);
  for (let i = 0; i < curbTickCount; i += 1) {
    const a = (i / curbTickCount) * Math.PI * 2;
    const r = fightingPlatformRadius - 0.05;
    dummy.position.set(Math.cos(a) * r, 0.21, Math.sin(a) * r);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    curbTickInst.setMatrixAt(i, dummy.matrix);
  }
  curbTickInst.instanceMatrix.needsUpdate = true;
  curbTickInst.computeBoundingSphere();
  group.add(curbTickInst);

  // 3. Multi-level Stepped Spectator Stands (3 tiers)
  const standTiers = [
    {innerR: 13.8, outerR: 16.9, y: 0.75, h: 1.7},
    {innerR: 16.7, outerR: 20.0, y: 2.5, h: 1.9},
    {innerR: 19.8, outerR: 23.2, y: 4.5, h: 2.1},
  ];
  standTiers.forEach((tier, idx) => {
    const outerWallGeo = track(new THREE.CylinderGeometry(tier.outerR, tier.outerR, tier.h, 48, 1, true));
    const innerWallGeo = track(new THREE.CylinderGeometry(tier.innerR, tier.innerR, tier.h, 48, 1, true));
    const seatCapGeo = track(new THREE.RingGeometry(tier.innerR, tier.outerR, 48));

    const outerMesh = new THREE.Mesh(outerWallGeo, sandstoneMat);
    outerMesh.position.y = tier.y;
    const innerMesh = new THREE.Mesh(innerWallGeo, idx % 2 === 0 ? paleSandstoneMat : sandstoneMat);
    innerMesh.position.y = tier.y;
    const seatMesh = new THREE.Mesh(seatCapGeo, idx % 2 === 0 ? sandstoneMat : darkSandstoneMat);
    seatMesh.rotation.x = -Math.PI / 2;
    seatMesh.position.y = tier.y + tier.h * 0.5;
    seatMesh.receiveShadow = perf.shadowsEnabled;
    group.add(outerMesh, innerMesh, seatMesh);
  });

  // 4. Massive Surrounding Outer Coliseum Wall + Upper Arcade Battlements
  const outerShellGeo = track(new THREE.CylinderGeometry(24.6, 25.5, 13.0, 56, 1, true));
  const outerShellMat = track(
    new THREE.MeshStandardMaterial({
      color: '#C79B5F',
      map: pbrMaps.wallAlbedo,
      normalMap: pbrMaps.wallNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: pbrMaps.wallRoughness,
      roughness: 0.94,
      metalness: 0.04,
      side: THREE.DoubleSide,
      envMapIntensity: 0.68,
    }),
  );
  const outerShell = new THREE.Mesh(outerShellGeo, outerShellMat);
  outerShell.position.y = 6.1;
  group.add(outerShell);

  const upperCorniceGeo = track(new THREE.RingGeometry(22.6, 25.2, 48));
  const upperCornice = new THREE.Mesh(upperCorniceGeo, paleSandstoneMat);
  upperCornice.rotation.x = -Math.PI / 2;
  upperCornice.position.y = 12.6;
  group.add(upperCornice);

  // 5. Fluted Sandstone Columns + Beveled Base Rings + Capitals + Upper Arcade Lintels (InstancedMesh)
  const colShaftGeo = track(buildFlutedColumnGeometry(0.45, 0.55, 7.5, 14));
  const colPlinthGeo = track(new THREE.BoxGeometry(1.52, 0.82, 1.52));
  const colBaseRingGeo = track(new THREE.CylinderGeometry(0.64, 0.72, 0.28, 14));
  const colCapGeo = track(new THREE.BoxGeometry(1.42, 0.36, 1.42));
  const colLotusCapGeo = track(new THREE.CylinderGeometry(0.72, 0.46, 0.38, 12));

  const maxCol = 22;
  const colInst = new THREE.InstancedMesh(colShaftGeo, paleSandstoneMat, maxCol);
  const colPlinthInst = new THREE.InstancedMesh(colPlinthGeo, sandstoneMat, maxCol);
  const colBaseRingInst = new THREE.InstancedMesh(colBaseRingGeo, darkSandstoneMat, maxCol);
  const colLotusCapInst = new THREE.InstancedMesh(colLotusCapGeo, paleSandstoneMat, maxCol);
  const colCapInst = new THREE.InstancedMesh(colCapGeo, goldTrimMat, maxCol);
  colInst.castShadow = perf.shadowsEnabled;
  colInst.receiveShadow = perf.shadowsEnabled;

  let pIdx = 0;
  for (let i = 0; i < 24 && pIdx < maxCol; i += 1) {
    const angle = (i / 24) * Math.PI * 2;
    const sinA = Math.sin(angle);
    if (Math.abs(sinA) > 0.94 && Math.abs(Math.cos(angle)) < 0.36) continue;
    const radius = 13.45;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    dummy.position.set(x, 0.18, z);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colPlinthInst.setMatrixAt(pIdx, dummy.matrix);

    dummy.position.set(x, 0.72, z);
    dummy.updateMatrix();
    colBaseRingInst.setMatrixAt(pIdx, dummy.matrix);

    dummy.position.set(x, 4.18, z);
    dummy.updateMatrix();
    colInst.setMatrixAt(pIdx, dummy.matrix);

    dummy.position.set(x, 7.98, z);
    dummy.updateMatrix();
    colLotusCapInst.setMatrixAt(pIdx, dummy.matrix);

    dummy.position.set(x, 8.26, z);
    dummy.updateMatrix();
    colCapInst.setMatrixAt(pIdx, dummy.matrix);
    pIdx += 1;
  }
  [colInst, colPlinthInst, colBaseRingInst, colLotusCapInst, colCapInst].forEach((inst) => {
    inst.count = pIdx;
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
  });
  group.add(colPlinthInst, colBaseRingInst, colInst, colLotusCapInst, colCapInst);

  // Foreground Iconic Massive Fluted Coliseum Twin Pillars framing the Front View + detailed wooden cage gates
  const createForegroundGrandPillar = (x: number, z: number) => {
    const pg = new THREE.Group();
    pg.position.set(x, 0, z);
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 1.45, 2.15)), sandstoneMat);
    base.position.y = 0.55;
    const baseMolding = new THREE.Mesh(track(new THREE.CylinderGeometry(0.88, 1.0, 0.42, 16)), darkSandstoneMat);
    baseMolding.position.y = 1.45;
    const shaft = new THREE.Mesh(track(buildFlutedColumnGeometry(0.64, 0.75, 8.8, 16)), paleSandstoneMat);
    shaft.position.y = 5.6;
    shaft.castShadow = perf.shadowsEnabled;
    shaft.receiveShadow = perf.shadowsEnabled;
    const lotusCap = new THREE.Mesh(track(new THREE.CylinderGeometry(1.02, 0.66, 0.5, 14)), paleSandstoneMat);
    lotusCap.position.y = 10.0;
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(1.92, 0.55, 1.92)), goldTrimMat);
    cap.position.y = 10.42;

    // Detailed timber gate with iron bars flanking pillar base
    const gateDir = x < 0 ? 1.85 : -1.85;
    const gateFrame = new THREE.Mesh(track(new THREE.BoxGeometry(2.25, 2.55, 0.24)), timberMat);
    gateFrame.position.set(gateDir, 1.15, -0.4);
    for (let b = -2; b <= 2; b += 1) {
      const bar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.045, 0.045, 2.2, 6)), wroughtIronMat);
      bar.position.set(gateDir + b * 0.36, 1.15, -0.25);
      pg.add(bar);
    }
    const crossBar = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 0.14, 0.32)), wroughtIronMat);
    crossBar.position.set(gateDir, 1.68, -0.34);
    pg.add(base, baseMolding, shaft, lotusCap, cap, gateFrame, crossBar);
    return pg;
  };
  group.add(createForegroundGrandPillar(-7.6, 11.4), createForegroundGrandPillar(7.6, 11.4));

  // Upper Colonnade Rim Pillars + Stone Arch Lintels framing the red canopy
  const upperRimCount = 28;
  const upperColGeo = track(buildFlutedColumnGeometry(0.36, 0.43, 6.2, 10));
  const upperColInst = new THREE.InstancedMesh(upperColGeo, sandstoneMat, upperRimCount);
  const upperArchGeo = track(new THREE.TorusGeometry(2.58, 0.24, 6, 14, Math.PI));
  const upperArchInst = new THREE.InstancedMesh(upperArchGeo, paleSandstoneMat, upperRimCount);
  const merlonGeo = track(new THREE.BoxGeometry(1.15, 0.72, 0.7));
  const merlonInst = new THREE.InstancedMesh(merlonGeo, sandstoneMat, upperRimCount);

  for (let i = 0; i < upperRimCount; i += 1) {
    const angle = (i / upperRimCount) * Math.PI * 2;
    const midAngle = ((i + 0.5) / upperRimCount) * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 23.1, 9.3, Math.sin(angle) * 23.1);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    upperColInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(midAngle) * 23.0, 9.95, Math.sin(midAngle) * 23.0);
    dummy.rotation.set(0, -midAngle + Math.PI / 2, 0);
    dummy.scale.set(1, 0.65, 1);
    dummy.updateMatrix();
    upperArchInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.cos(angle) * 24.1, 12.95, Math.sin(angle) * 24.1);
    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    merlonInst.setMatrixAt(i, dummy.matrix);
  }
  [upperColInst, upperArchInst, merlonInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
  });
  group.add(upperColInst, upperArchInst, merlonInst);

  // 6. Red Fabric Canopy Covering the Upper Arena (Segmented Velarium Panels + Golden Rib Trim)
  const canopyPoints = [
    new THREE.Vector2(15.2, 11.2),
    new THREE.Vector2(19.2, 12.15),
    new THREE.Vector2(24.7, 12.85),
  ];
  const canopyGeo = track(new THREE.LatheGeometry(canopyPoints, 36));
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyRedMat);
  group.add(canopyMesh);

  const canopyEdgeGeo = track(new THREE.TorusGeometry(15.2, 0.16, 8, 48));
  const canopyEdge = new THREE.Mesh(canopyEdgeGeo, goldTrimMat);
  canopyEdge.rotation.x = Math.PI / 2;
  canopyEdge.position.y = 11.2;
  group.add(canopyEdge);

  // Scalloped draped crimson velarium panels hanging inward from the upper arcade
  const flapCount = 24;
  const flapGeo = track(new THREE.PlaneGeometry(2.15, 2.5));
  const flapInst = new THREE.InstancedMesh(flapGeo, canopyRedMat, flapCount);
  for (let i = 0; i < flapCount; i += 1) {
    const angle = (i / flapCount) * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 16.4, 10.65, Math.sin(angle) * 16.4);
    dummy.rotation.set(0.32, -angle + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    flapInst.setMatrixAt(i, dummy.matrix);
  }
  flapInst.instanceMatrix.needsUpdate = true;
  flapInst.computeBoundingSphere();
  group.add(flapInst);

  // 7. Red and Blue Hanging Flags & Banners around Grandstands (InstancedMesh)
  const bannerGeo = track(new THREE.PlaneGeometry(1.05, 3.4));
  const halfBanners = 12;
  const redBannersInst = new THREE.InstancedMesh(bannerGeo, redBannerMat, halfBanners);
  const blueBannersInst = new THREE.InstancedMesh(bannerGeo, blueBannerMat, halfBanners);
  for (let i = 0; i < 24; i += 1) {
    const angle = (i / 24) * Math.PI * 2 + Math.PI / 24;
    const radius = 19.65;
    dummy.position.set(Math.cos(angle) * radius, 8.65, Math.sin(angle) * radius);
    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    if (i % 2 === 0) {
      redBannersInst.setMatrixAt(i / 2, dummy.matrix);
    } else {
      blueBannersInst.setMatrixAt((i - 1) / 2, dummy.matrix);
    }
  }
  redBannersInst.instanceMatrix.needsUpdate = true;
  blueBannersInst.instanceMatrix.needsUpdate = true;
  redBannersInst.computeBoundingSphere();
  blueBannersInst.computeBoundingSphere();
  group.add(redBannersInst, blueBannersInst);

  // 8. Multi-Part Sculpted Guardian Statues + Monumental Stone Entrances
  const buildGuardianStatue = (scaleFactor: number) => {
    const st = new THREE.Group();
    const plinthBase = new THREE.Mesh(track(new THREE.BoxGeometry(2.15, 0.48, 2.15)), darkSandstoneMat);
    plinthBase.position.y = 0.24;
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(1.78, 1.05, 1.78)), sandstoneMat);
    plinth.position.y = 0.98;
    const plinthCap = new THREE.Mesh(track(new THREE.BoxGeometry(1.98, 0.18, 1.98)), goldTrimMat);
    plinthCap.position.y = 1.56;

    // Armored greaves & waist battle skirt
    const legL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.17, 1.55, 10)), bronzeStatueMat);
    legL.position.set(-0.24, 2.38, 0);
    const legR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.17, 1.55, 10)), bronzeStatueMat);
    legR.position.set(0.24, 2.38, 0);
    const skirt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.46, 0.62, 0.72, 10)), bronzeStatueMat);
    skirt.position.y = 3.12;
    const belt = new THREE.Mesh(track(new THREE.TorusGeometry(0.46, 0.06, 8, 16)), goldTrimMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 3.46;

    // Sculpted cuirass torso & pauldrons
    const torso = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.44, 1.38, 12)), bronzeStatueMat);
    torso.position.y = 4.16;
    const chestPlate = new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.72, 0.34)), goldTrimMat);
    chestPlate.position.set(0, 4.26, 0.32);
    const pauldronL = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 10, 8)), goldTrimMat);
    pauldronL.position.set(-0.68, 4.58, 0);
    pauldronL.scale.set(1.0, 0.78, 1.1);
    const pauldronR = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 10, 8)), goldTrimMat);
    pauldronR.position.set(0.68, 4.58, 0);
    pauldronR.scale.set(1.0, 0.78, 1.1);

    // Crested helm
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.34, 12, 12)), bronzeStatueMat);
    head.position.y = 5.2;
    const crestBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 12)), goldTrimMat);
    crestBase.position.y = 5.44;
    const crest = new THREE.Mesh(track(new THREE.ConeGeometry(0.26, 0.85, 8)), goldTrimMat);
    crest.position.y = 5.88;

    // Arms + round bronze shield (left) + bronze spear (right)
    const armL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.15, 0.13, 1.25, 8)), bronzeStatueMat);
    armL.position.set(-0.78, 3.92, 0.14);
    armL.rotation.z = 0.22;
    const shield = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 16)), bronzeStatueMat);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(-0.92, 3.55, 0.36);
    const shieldBoss = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 10, 8)), goldTrimMat);
    shieldBoss.position.set(-0.92, 3.55, 0.44);

    const armR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.15, 0.13, 1.25, 8)), bronzeStatueMat);
    armR.position.set(0.78, 3.92, 0.14);
    armR.rotation.z = -0.18;
    const spearShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.05, 0.05, 4.9, 8)), timberMat);
    spearShaft.position.set(0.96, 4.1, 0.22);
    const spearTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.12, 0.56, 6)), goldTrimMat);
    spearTip.position.set(0.96, 6.72, 0.22);

    st.add(
      plinthBase,
      plinth,
      plinthCap,
      legL,
      legR,
      skirt,
      belt,
      torso,
      chestPlate,
      pauldronL,
      pauldronR,
      head,
      crestBase,
      crest,
      armL,
      shield,
      shieldBoss,
      armR,
      spearShaft,
      spearTip,
    );
    st.scale.setScalar(scaleFactor);
    return st;
  };

  // Central heroic monument statue standing proudly at the North grandstand focal point
  const northStatue = buildGuardianStatue(1.08);
  northStatue.position.set(0, 0.85, -13.9);
  group.add(northStatue);

  const createStoneEntrance = (zSign: 1 | -1) => {
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, zSign * 14.5);
    if (zSign === -1) archGroup.rotation.y = Math.PI;

    const leftPier = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 6.4, 2.3)), paleSandstoneMat);
    leftPier.position.set(-2.7, 2.9, 0);
    const rightPier = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 6.4, 2.3)), paleSandstoneMat);
    rightPier.position.set(2.7, 2.9, 0);

    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(8.1, 1.45, 2.55)), sandstoneMat);
    lintel.position.set(0, 6.55, 0);

    const crestSeal = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.85, 0)), goldTrimMat);
    crestSeal.scale.set(1.1, 1.1, 0.35);
    crestSeal.position.set(0, 6.6, 1.32);

    // Flanking twin red banners mounted right onto the entrance piers
    const bannerL = new THREE.Mesh(track(new THREE.PlaneGeometry(1.1, 3.3)), redBannerMat);
    bannerL.position.set(-2.7, 3.5, 1.2);
    const bannerR = new THREE.Mesh(track(new THREE.PlaneGeometry(1.1, 3.3)), redBannerMat);
    bannerR.position.set(2.7, 3.5, 1.2);

    const portal = new THREE.Mesh(
      track(new THREE.PlaneGeometry(3.8, 5.4)),
      track(new THREE.MeshBasicMaterial({color: '#2B180C'})),
    );
    portal.position.set(0, 2.45, -0.3);

    archGroup.add(leftPier, rightPier, lintel, crestSeal, bannerL, bannerR, portal);
    return archGroup;
  };
  group.add(createStoneEntrance(1));

  // Twin Guardian Statues flanking the South Entrance Portal
  const southStatueL = buildGuardianStatue(0.82);
  southStatueL.position.set(-5.2, 0, 14.3);
  southStatueL.rotation.y = Math.PI;
  const southStatueR = buildGuardianStatue(0.82);
  southStatueR.position.set(5.2, 0, 14.3);
  southStatueR.rotation.y = Math.PI;
  group.add(southStatueL, southStatueR);

  // 9. Spectator Silhouettes in Tiered Stands (InstancedMesh)
  const crowdCount = perf.crowdCount;
  const crowdGeo = track(new THREE.CapsuleGeometry(0.22, 0.5, 4, 6));
  const crowdMat = track(new THREE.MeshStandardMaterial({color: '#FFFFFF', roughness: 0.9}));
  const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, crowdCount);
  const crowdPalette = [
    new THREE.Color('#B91C1C'),
    new THREE.Color('#1D4ED8'),
    new THREE.Color('#D97706'),
    new THREE.Color('#F59E0B'),
    new THREE.Color('#78350F'),
  ];
  for (let i = 0; i < crowdCount; i += 1) {
    const tierIdx = i % 3;
    const angle = (i / crowdCount) * Math.PI * 2 + tierIdx * 0.21;
    const r = standTiers[tierIdx].innerR + 1.35 + ((i * 7) % 10) * 0.1;
    const y = standTiers[tierIdx].y + standTiers[tierIdx].h * 0.5 + 0.52;
    dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    dummy.rotation.set(0, -angle - Math.PI / 2, 0);
    dummy.scale.set(1, 0.95 + (i % 3) * 0.08, 1);
    dummy.updateMatrix();
    crowdInst.setMatrixAt(i, dummy.matrix);
    crowdInst.setColorAt(i, crowdPalette[i % crowdPalette.length]);
  }
  crowdInst.instanceMatrix.needsUpdate = true;
  if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
  crowdInst.computeBoundingSphere();
  group.add(crowdInst);

  // 10. Carved Octagonal Braziers, Wrought-Iron Bowls, Ember Beds & Dual-Layer Flames
  const torchPositions: Array<[number, number, number]> = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = 10.95;
    torchPositions.push([Math.cos(angle) * r, 0, Math.sin(angle) * r]);
  }
  const brazierPedestalGeo = track(new THREE.CylinderGeometry(0.56, 0.68, 1.28, 8));
  const brazierTrimGeo = track(new THREE.CylinderGeometry(0.62, 0.6, 0.14, 8));
  const brazierBowlGeo = track(new THREE.CylinderGeometry(0.72, 0.34, 0.44, 12));
  const emberBedGeo = track(new THREE.CylinderGeometry(0.56, 0.48, 0.1, 10));
  const outerFlameGeo = track(new THREE.ConeGeometry(0.42, 0.96, 8));
  const innerFlameGeo = track(new THREE.ConeGeometry(0.23, 0.64, 7));

  const postInst = new THREE.InstancedMesh(brazierPedestalGeo, sandstoneMat, torchPositions.length);
  const postTrimInst = new THREE.InstancedMesh(brazierTrimGeo, goldTrimMat, torchPositions.length);
  const bowlInst = new THREE.InstancedMesh(brazierBowlGeo, wroughtIronMat, torchPositions.length);
  const emberInst = new THREE.InstancedMesh(emberBedGeo, emberBedMat, torchPositions.length);
  const flameInst = new THREE.InstancedMesh(outerFlameGeo, outerFlameMat, torchPositions.length);
  const innerFlameInst = new THREE.InstancedMesh(innerFlameGeo, innerFlameMat, torchPositions.length);

  torchPositions.forEach(([x, , z], idx) => {
    const yaw = Math.atan2(x, z);
    dummy.position.set(x, 0.56, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 1.22, z);
    dummy.updateMatrix();
    postTrimInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 1.48, z);
    dummy.updateMatrix();
    bowlInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 1.66, z);
    dummy.updateMatrix();
    emberInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 2.08, z);
    dummy.updateMatrix();
    flameInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 1.98, z);
    dummy.updateMatrix();
    innerFlameInst.setMatrixAt(idx, dummy.matrix);
  });
  [postInst, postTrimInst, bowlInst, emberInst, flameInst, innerFlameInst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
  });
  group.add(postInst, postTrimInst, bowlInst, emberInst, flameInst, innerFlameInst);

  // 10b. Weathered Sandstone Boulder Clusters strictly outside combat zone (r >= 10.2m)
  const rockCount = perf.qualityTier === 'desktop-high' ? 28 : 16;
  const rockGeo = track(buildWeatheredRockGeometry(0.46));
  const rockInst = new THREE.InstancedMesh(rockGeo, darkSandstoneMat, rockCount);
  for (let i = 0; i < rockCount; i += 1) {
    const angle = (i / rockCount) * Math.PI * 2 + ((i * 37) % 13) * 0.04;
    // Keep boulders between r=10.25 and r=13.05 and well clear of North/South entrance centerlines
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    let r = 10.3 + ((i * 19) % 7) * 0.38;
    if (Math.abs(sinA) > 0.88 && Math.abs(cosA) < 0.48) {
      r = 12.1 + (i % 3) * 0.32;
    }
    const sx = 0.55 + ((i * 13) % 9) * 0.11;
    const sy = 0.42 + ((i * 7) % 7) * 0.09;
    const sz = 0.58 + ((i * 17) % 8) * 0.11;
    dummy.position.set(cosA * r, -0.32 + sy * 0.14, sinA * r);
    dummy.rotation.set(((i * 5) % 4) * 0.12, angle + i * 0.9, ((i * 3) % 4) * 0.09);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  rockInst.receiveShadow = perf.shadowsEnabled;
  group.add(rockInst);

  // 10b. Exterior Eroded Canyon, Reflective River, Waterfall & Soaring Sculpted Fighter Jets
  const canyonShowcase = createCanyonVisualShowcase(perf);
  group.add(canyonShowcase.group);

  // 10c. Volumetric Sun God-Ray Shafts piercing canyon dust (additive Fresnel-faded, gated by perf.enableGodRays)
  let godRayUniforms: {uOpacity: {value: number}; uTime: {value: number}} | null = null;
  const godRayGroup = new THREE.Group();
  godRayGroup.name = 'arena_god_rays';
  if (perf.enableGodRays) {
    godRayUniforms = {
      uOpacity: {value: 0.145},
      uTime: {value: 0},
    };
    const godRayMat = track(
      new THREE.ShaderMaterial({
        uniforms: godRayUniforms,
        vertexShader: `
          varying vec2 vUv;
          varying float vViewFade;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vec3 viewDir = normalize(-mvPos.xyz);
            vec3 nrm = normalize(normalMatrix * normal);
            vViewFade = abs(dot(nrm, viewDir));
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform float uOpacity;
          uniform float uTime;
          varying vec2 vUv;
          varying float vViewFade;
          void main() {
            float edgeX = sin(vUv.x * 3.14159265);
            edgeX = pow(max(0.0, edgeX), 1.85);
            float vertFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
            float shimmer = 0.88 + 0.12 * sin(vUv.x * 12.0 + uTime * 0.45);
            float alpha = edgeX * vertFade * shimmer * vViewFade * uOpacity;
            vec3 warmRay = mix(vec3(1.0, 0.86, 0.56), vec3(1.0, 0.96, 0.84), vUv.y);
            gl_FragColor = vec4(warmRay, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );

    const rayGeo = track(new THREE.PlaneGeometry(6.8, 22.5));
    const rayConfigs = [
      {x: 3.4, y: 9.2, z: 1.6, ry: -0.45, rz: 0.34, s: 1.05},
      {x: -1.8, y: 9.8, z: -2.4, ry: 0.22, rz: 0.36, s: 1.2},
      {x: 6.2, y: 8.8, z: -3.2, ry: -0.82, rz: 0.32, s: 0.98},
      {x: -5.4, y: 9.0, z: 3.4, ry: 0.64, rz: 0.33, s: 0.95},
      {x: 0.8, y: 13.5, z: -12.0, ry: -0.18, rz: 0.35, s: 1.38},
    ];
    rayConfigs.forEach((rc) => {
      const m = new THREE.Mesh(rayGeo, godRayMat);
      m.position.set(rc.x, rc.y, rc.z);
      m.rotation.set(0, rc.ry, rc.rz);
      m.scale.setScalar(rc.s);
      m.renderOrder = 2;
      godRayGroup.add(m);
    });
    group.add(godRayGroup);
  }

  // 11. Smooth Damped Camera Controller (Third-Person Chase + First-Person Eye-Level + Arena Presets)
  const cameraTargets: Record<ArenaCameraPreset, {pos: THREE.Vector3; look: THREE.Vector3}> = {
    chase: {pos: new THREE.Vector3(-6.4, 2.6, 2.1), look: new THREE.Vector3(1.5, 1.35, -0.4)},
    firstPerson: {pos: new THREE.Vector3(-2.5, 1.88, 0.65), look: new THREE.Vector3(2.7, 1.55, -0.65)},
    front: {pos: new THREE.Vector3(0, 4.9, 13.4), look: new THREE.Vector3(0, 1.5, -1)},
    top: {pos: new THREE.Vector3(0, 23.0, 4.5), look: new THREE.Vector3(0, 0.2, 0)},
    side: {pos: new THREE.Vector3(12.2, 4.4, 0.6), look: new THREE.Vector3(0, 1.45, 0)},
    entrance: {pos: new THREE.Vector3(0, 3.1, 18.8), look: new THREE.Vector3(0, 2.1, -4)},
    ground: {pos: new THREE.Vector3(2.8, 1.7, 7.6), look: new THREE.Vector3(0, 1.35, -0.5)},
    intro: {pos: new THREE.Vector3(-4.0, 2.25, 5.4), look: new THREE.Vector3(-2.6, 1.45, 0)},
  };

  let transitioning = false;
  let cameraMode: 'preset' | 'chase' | 'firstPerson' | 'finish' = 'preset';
  const desiredCamPos = new THREE.Vector3().copy(cameraTargets.front.pos);
  const desiredLookAt = new THREE.Vector3().copy(cameraTargets.front.look);
  const chaseDirScratch = new THREE.Vector3();
  const chaseCamScratch = new THREE.Vector3();
  const chaseLookScratch = new THREE.Vector3();
  let shakeIntensity = 0;

  // Player-centered spherical orbit & eye-level look state (shared yaw preserves direction on view switch)
  let chaseYaw = Math.PI * 0.5;
  let targetChaseYaw = Math.PI * 0.5;
  let chasePitch = 0.24;
  let targetChasePitch = 0.24;
  let fpPitch = -0.06;
  let targetFpPitch = -0.06;
  let chaseDist = 7.2;
  let targetChaseDist = 7.2;
  let abilityKick = 0;
  let smoothEyeY = 1.88;
  let walkBobPhase = 0;

  const computeFacingYaw = (heroPos?: THREE.Vector3, oppPos?: THREE.Vector3): number => {
    if (heroPos && oppPos) {
      chaseDirScratch.subVectors(oppPos, heroPos);
      chaseDirScratch.y = 0;
      if (chaseDirScratch.lengthSq() > 0.01) {
        return Math.atan2(chaseDirScratch.x, chaseDirScratch.z);
      }
    } else if (heroPos) {
      return Math.atan2(-heroPos.x, -heroPos.z);
    }
    return Math.PI * 0.5;
  };

  const resetChaseOrbit = (heroPos?: THREE.Vector3, oppPos?: THREE.Vector3) => {
    targetChaseYaw = computeFacingYaw(heroPos, oppPos);
    chaseYaw = targetChaseYaw;
    targetChasePitch = 0.24;
    chasePitch = 0.24;
    targetFpPitch = -0.06;
    fpPitch = -0.06;
    targetChaseDist = 7.2;
    chaseDist = 7.2;
  };

  const setCameraPreset = (
    preset: ArenaCameraPreset,
    heroPos?: THREE.Vector3,
    oppPos?: THREE.Vector3,
  ) => {
    const prevMode = cameraMode;
    const target = cameraTargets[preset] || cameraTargets.front;

    if (preset === 'chase') {
      cameraMode = 'chase';
      controls.enabled = false;
      if (prevMode === 'firstPerson') {
        // Preserve yaw cleanly and map FPS vertical pitch back to gentle 3rd-person elevation
        targetChasePitch = THREE.MathUtils.clamp(0.28 - targetFpPitch * 0.45, 0.14, 0.85);
      } else if (prevMode !== 'chase') {
        resetChaseOrbit(heroPos, oppPos);
      }
      transitioning = false;
    } else if (preset === 'firstPerson') {
      cameraMode = 'firstPerson';
      controls.enabled = false;
      if (prevMode === 'chase') {
        // Preserve yaw cleanly and map 3rd-person elevation to natural eye-level horizon pitch
        targetFpPitch = THREE.MathUtils.clamp(-(targetChasePitch - 0.18) * 0.45, -0.42, 0.42);
      } else if (prevMode !== 'firstPerson') {
        targetChaseYaw = computeFacingYaw(heroPos, oppPos);
        chaseYaw = targetChaseYaw;
        targetFpPitch = -0.06;
        fpPitch = -0.06;
      }
      transitioning = false;
    } else {
      cameraMode = 'preset';
      controls.enabled = true;
      if (preset === 'intro' && heroPos) {
        const aspect = Math.max(camera.aspect || 1.78, 0.85);
        const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
        const halfH = halfV * aspect;
        if (oppPos) {
          const midX = (heroPos.x + oppPos.x) * 0.5;
          const midY = (heroPos.y + oppPos.y) * 0.5;
          const midZ = (heroPos.z + oppPos.z) * 0.5;
          const dx = oppPos.x - heroPos.x;
          const dz = oppPos.z - heroPos.z;
          const sep = Math.hypot(dx, dz);
          let perpX = 0;
          let perpZ = 1;
          if (sep > 0.05) {
            perpX = -dz / sep;
            perpZ = dx / sep;
            if (perpZ < 0) {
              perpX = -perpX;
              perpZ = -perpZ;
            }
          }
          const distForHeight = 2.65 / Math.max(halfV, 0.2);
          const distForWidth = (sep * 0.5 + 2.0) / Math.max(halfH, 0.2);
          const idealDist = THREE.MathUtils.clamp(Math.max(distForHeight, distForWidth, 7.6), 7.6, 11.4);
          let camX = midX + perpX * idealDist;
          let camZ = midZ + perpZ * idealDist;
          const r = Math.hypot(camX, camZ);
          if (r > 11.95) {
            const scale = 11.95 / r;
            camX *= scale;
            camZ *= scale;
          }
          desiredCamPos.set(camX, midY + THREE.MathUtils.clamp(idealDist * 0.3, 2.5, 4.1), camZ);
          desiredLookAt.set(midX, midY + 1.18, midZ);
        } else {
          const distForHeight = 2.45 / Math.max(halfV, 0.2);
          const dist = THREE.MathUtils.clamp(distForHeight, 6.2, 8.8);
          desiredCamPos.set(heroPos.x - 1.2, heroPos.y + 2.3, heroPos.z + dist);
          desiredLookAt.set(heroPos.x, heroPos.y + 1.2, heroPos.z);
        }
      } else {
        desiredCamPos.copy(target.pos);
        desiredLookAt.copy(target.look);
      }
      transitioning = true;
    }
  };

  const frameFightEnd = (defeatedPos: THREE.Vector3, victorPos: THREE.Vector3) => {
    cameraMode = 'finish';
    controls.enabled = true;
    const focusX = defeatedPos.x * 0.65 + victorPos.x * 0.35;
    const focusZ = defeatedPos.z * 0.65 + victorPos.z * 0.35;
    const dx = victorPos.x - defeatedPos.x;
    const dz = victorPos.z - defeatedPos.z;
    const sep = Math.hypot(dx, dz);
    let perpX = 0;
    let perpZ = 1;
    if (sep > 0.05) {
      perpX = -dz / sep;
      perpZ = dx / sep;
      // Pick the side closer to arena center so camera stays cleanly inside sandstone colonnade pillars
      const candAR = Math.hypot(focusX + perpX * 5.8, focusZ + perpZ * 5.8);
      const candBR = Math.hypot(focusX - perpX * 5.8, focusZ - perpZ * 5.8);
      if (candBR < candAR) {
        perpX = -perpX;
        perpZ = -perpZ;
      }
    }
    const camDist = THREE.MathUtils.clamp(5.6 + sep * 0.22, 5.6, 7.8);
    let camX = focusX + perpX * camDist + (defeatedPos.x - victorPos.x) * 0.14;
    let camZ = focusZ + perpZ * camDist + (defeatedPos.z - victorPos.z) * 0.14;
    const maxSafeR = fightingPlatformRadius - 1.1;
    const r = Math.hypot(camX, camZ);
    if (r > maxSafeR && r > 0) {
      camX = (camX / r) * maxSafeR;
      camZ = (camZ / r) * maxSafeR;
    }
    desiredCamPos.set(camX, 2.75, camZ);
    desiredLookAt.set(focusX, 0.72, focusZ);
    transitioning = true;
  };

  const cancelPresetTransition = () => {
    if (cameraMode !== 'preset' && cameraMode !== 'finish') return;
    transitioning = false;
  };

  const nudgeChaseOrbit = (dYawRad: number, dPitchRad: number, dDist = 0) => {
    targetChaseYaw += dYawRad;
    if (cameraMode === 'firstPerson') {
      // In FPS, positive vertical look raises gaze toward sky
      targetFpPitch = THREE.MathUtils.clamp(targetFpPitch - dPitchRad, -0.58, 0.72);
    } else {
      targetChasePitch = THREE.MathUtils.clamp(targetChasePitch + dPitchRad, 0.12, 0.96);
      if (dDist !== 0) {
        targetChaseDist = THREE.MathUtils.clamp(targetChaseDist + dDist, 4.4, 10.8);
      }
    }
  };

  const setChaseOrbitTargets = (yawRad: number, pitchRad: number) => {
    targetChaseYaw = yawRad;
    if (cameraMode === 'firstPerson') {
      targetFpPitch = THREE.MathUtils.clamp(pitchRad, -0.58, 0.72);
    } else {
      targetChasePitch = THREE.MathUtils.clamp(pitchRad, 0.12, 0.96);
    }
  };

  const setAbilityCameraKick = (strength = 0.6) => {
    abilityKick = Math.min(1.4, Math.max(abilityKick, strength));
  };

  const triggerScreenShake = (strength = 0.28) => {
    shakeIntensity = Math.min(0.65, Math.max(shakeIntensity, strength));
  };

  /**
   * Resolves simple ray-to-cylinder collision against the 8 arena brazier pedestals
   * and outer colonnade ring so the third-person camera never clips through stone pillars.
   */
  const resolveChaseCollision = (
    originX: number,
    originZ: number,
    camX: number,
    camZ: number,
  ): {x: number; z: number} => {
    let rx = camX;
    let rz = camZ;

    // 1. Keep camera strictly inside the sandstone colonnade pillars (pillars sit at r=13.45m)
    const maxColRadius = 11.95;
    const rSq = rx * rx + rz * rz;
    if (rSq > maxColRadius * maxColRadius) {
      const r = Math.sqrt(rSq);
      rx = (rx / r) * maxColRadius;
      rz = (rz / r) * maxColRadius;
    }

    // 2. Push camera slightly inward if line from hero intersects any of the 8 brazier pedestals (r=10.95m)
    const segX = rx - originX;
    const segZ = rz - originZ;
    const segLenSq = segX * segX + segZ * segZ;
    if (segLenSq > 0.01) {
      let bestT = 1.0;
      const obsRadius = 1.05;
      for (let i = 0; i < torchPositions.length; i += 1) {
        const tx = torchPositions[i][0];
        const tz = torchPositions[i][2];
        const toObsX = tx - originX;
        const toObsZ = tz - originZ;
        const t = THREE.MathUtils.clamp((toObsX * segX + toObsZ * segZ) / segLenSq, 0.15, 1.0);
        const closeX = originX + segX * t;
        const closeZ = originZ + segZ * t;
        const dSq = (tx - closeX) * (tx - closeX) + (tz - closeZ) * (tz - closeZ);
        if (dSq < obsRadius * obsRadius) {
          const pullBackT = Math.max(0.32, t - 0.14);
          if (pullBackT < bestT) bestT = pullBackT;
        }
      }
      if (bestT < 1.0) {
        rx = originX + segX * bestT;
        rz = originZ + segZ * bestT;
      }
    }

    return {x: rx, z: rz};
  };

  camera.position.copy(cameraTargets.front.pos);
  controls.target.copy(cameraTargets.front.look);
  controls.update();

  let lastFlameUpdateSec = -1;

  const update = (
    elapsedSec: number,
    dt: number,
    heroPos: THREE.Vector3,
    _oppPos: THREE.Vector3,
    options?: ColiseumUpdateOptions,
  ) => {
    const safeDt = Math.min(dt, 0.05);

    if (
      lastFlameUpdateSec < 0 ||
      perf.flameUpdateIntervalSec <= 0 ||
      elapsedSec - lastFlameUpdateSec >= perf.flameUpdateIntervalSec
    ) {
      lastFlameUpdateSec = elapsedSec;
      for (let i = 0; i < torchPositions.length; i += 1) {
        const [x, , z] = torchPositions[i];
        const pulse = 0.88 + Math.sin(elapsedSec * 9.5 + i * 1.37) * 0.18;
        const innerPulse = 0.9 + Math.cos(elapsedSec * 12.2 + i * 1.91) * 0.2;

        dummy.position.set(x, 2.04 + (pulse - 1) * 0.24, z);
        dummy.rotation.set(Math.sin(elapsedSec * 5 + i) * 0.06, elapsedSec * 1.4 + i, 0);
        dummy.scale.set(0.95, pulse * 1.15, 0.95);
        dummy.updateMatrix();
        flameInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, 1.94 + (innerPulse - 1) * 0.16, z);
        dummy.rotation.set(0, -elapsedSec * 2.1 + i * 0.7, Math.cos(elapsedSec * 6.5 + i) * 0.05);
        dummy.scale.set(0.9, innerPulse * 1.08, 0.9);
        dummy.updateMatrix();
        innerFlameInst.setMatrixAt(i, dummy.matrix);
      }
      flameInst.instanceMatrix.needsUpdate = true;
      innerFlameInst.instanceMatrix.needsUpdate = true;

      northTorchLight.intensity = 2.9 + Math.sin(elapsedSec * 8.1) * 0.45;
      southTorchLight.intensity = 2.9 + Math.cos(elapsedSec * 7.6) * 0.45;
    }

    canyonShowcase.update(safeDt, elapsedSec, camera.position);

    if (godRayUniforms) {
      godRayUniforms.uTime.value = elapsedSec;
      const targetOpacity = cameraMode === 'firstPerson' ? 0.0 : 0.145;
      godRayUniforms.uOpacity.value = THREE.MathUtils.damp(
        godRayUniforms.uOpacity.value,
        targetOpacity,
        8.0,
        safeDt,
      );
      godRayGroup.visible = godRayUniforms.uOpacity.value > 0.004;
    }

    const heroEyeTarget = options?.heroEyeHeight ?? 1.88;
    const speedRatio = Math.max(0, Math.min(1, options?.heroSpeedRatio ?? 0));
    const grounded = options?.heroGrounded ?? true;
    smoothEyeY = THREE.MathUtils.damp(smoothEyeY, heroEyeTarget, 14, safeDt);
    abilityKick = THREE.MathUtils.damp(abilityKick, 0, 6.5, safeDt);

    if (cameraMode === 'chase') {
      chaseYaw = THREE.MathUtils.damp(chaseYaw, targetChaseYaw, 14, safeDt);
      chasePitch = THREE.MathUtils.damp(chasePitch, targetChasePitch, 14, safeDt);
      chaseDist = THREE.MathUtils.damp(chaseDist, targetChaseDist, 10, safeDt);

      const aspectPad = Math.max(0, (1.45 - Math.max(camera.aspect || 1.78, 0.75)) * 2.4);
      const effectiveDist = THREE.MathUtils.clamp(chaseDist + aspectPad + abilityKick, 4.4, 11.4);
      const horizDist = Math.cos(chasePitch) * effectiveDist;
      const sinYaw = Math.sin(chaseYaw);
      const cosYaw = Math.cos(chaseYaw);

      const rawX = heroPos.x - sinYaw * horizDist;
      const rawZ = heroPos.z - cosYaw * horizDist;
      const resolved = resolveChaseCollision(heroPos.x, heroPos.z, rawX, rawZ);
      const jumpFollow = Math.max(0, heroEyeTarget - 1.88) * 0.42;

      chaseCamScratch.set(
        resolved.x,
        Math.max(0.85, heroPos.y + 1.38 + jumpFollow + Math.sin(chasePitch) * effectiveDist),
        resolved.z,
      );

      const lookAhead = 1.65;
      const oppBlendX = _oppPos ? (_oppPos.x - heroPos.x) * 0.14 : 0;
      const oppBlendZ = _oppPos ? (_oppPos.z - heroPos.z) * 0.14 : 0;
      chaseLookScratch.set(
        heroPos.x + sinYaw * lookAhead + oppBlendX,
        heroPos.y + 1.15 + jumpFollow * 0.6,
        heroPos.z + cosYaw * lookAhead + oppBlendZ,
      );

      const posLambda = 11.5;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, chaseCamScratch.x, posLambda, safeDt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, chaseCamScratch.y, posLambda, safeDt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, chaseCamScratch.z, posLambda, safeDt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, chaseLookScratch.x, posLambda, safeDt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, chaseLookScratch.y, posLambda, safeDt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, chaseLookScratch.z, posLambda, safeDt);
      camera.lookAt(controls.target);
      transitioning = false;
    } else if (cameraMode === 'firstPerson') {
      chaseYaw = THREE.MathUtils.damp(chaseYaw, targetChaseYaw, 18, safeDt);
      fpPitch = THREE.MathUtils.damp(fpPitch, targetFpPitch, 18, safeDt);

      if (grounded && speedRatio > 0.08) {
        walkBobPhase += safeDt * (6.8 + speedRatio * 4.5);
      }
      const bobY = grounded && speedRatio > 0.08 ? Math.sin(walkBobPhase * 2) * 0.04 * speedRatio : 0;
      const sinYaw = Math.sin(chaseYaw);
      const cosYaw = Math.cos(chaseYaw);
      const cosPitch = Math.cos(fpPitch);
      const sinPitch = Math.sin(fpPitch);

      // Slight subtle kick-back on ability cast so player feels impact without disorientation
      const eyeOffsetFwd = 0.14 - abilityKick * 0.18;
      chaseCamScratch.set(
        heroPos.x + sinYaw * eyeOffsetFwd,
        Math.max(0.85, heroPos.y + smoothEyeY + bobY),
        heroPos.z + cosYaw * eyeOffsetFwd,
      );

      // Clamp FPS camera inside fighting platform rim so player never pokes into stone walls
      const fpR = Math.hypot(chaseCamScratch.x, chaseCamScratch.z);
      if (fpR > fightingPlatformRadius - 0.65) {
        const s = (fightingPlatformRadius - 0.65) / fpR;
        chaseCamScratch.x *= s;
        chaseCamScratch.z *= s;
      }

      chaseLookScratch.set(
        chaseCamScratch.x + sinYaw * cosPitch * 8.0,
        chaseCamScratch.y + sinPitch * 8.0,
        chaseCamScratch.z + cosYaw * cosPitch * 8.0,
      );

      const posLambda = 13.5;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, chaseCamScratch.x, posLambda, safeDt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, chaseCamScratch.y, posLambda, safeDt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, chaseCamScratch.z, posLambda, safeDt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, chaseLookScratch.x, 20, safeDt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, chaseLookScratch.y, 20, safeDt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, chaseLookScratch.z, 20, safeDt);
      camera.lookAt(controls.target);
      transitioning = false;
    } else if (transitioning) {
      const lambda = 5.2;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, lambda, safeDt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, lambda, safeDt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, lambda, safeDt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredLookAt.x, lambda, safeDt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredLookAt.y, lambda, safeDt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredLookAt.z, lambda, safeDt);

      if (
        camera.position.distanceToSquared(desiredCamPos) < 0.002 &&
        controls.target.distanceToSquared(desiredLookAt) < 0.002
      ) {
        transitioning = false;
      }
    }

    if (shakeIntensity > 0.005) {
      const shakeScale = cameraMode === 'firstPerson' ? 0.45 : 1.0;
      camera.position.x += Math.sin(elapsedSec * 55) * shakeIntensity * 0.42 * shakeScale;
      camera.position.y += Math.cos(elapsedSec * 62) * shakeIntensity * 0.28 * shakeScale;
      shakeIntensity = THREE.MathUtils.damp(shakeIntensity, 0, 14, safeDt);
    }
  };

  const dispose = () => {
    curbTickInst.dispose();
    colInst.dispose();
    colPlinthInst.dispose();
    colBaseRingInst.dispose();
    colLotusCapInst.dispose();
    colCapInst.dispose();
    upperColInst.dispose();
    upperArchInst.dispose();
    merlonInst.dispose();
    flapInst.dispose();
    redBannersInst.dispose();
    blueBannersInst.dispose();
    crowdInst.dispose();
    postInst.dispose();
    postTrimInst.dispose();
    bowlInst.dispose();
    emberInst.dispose();
    flameInst.dispose();
    innerFlameInst.dispose();
    rockInst.dispose();
    canyonShowcase.dispose();
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
    }
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resource
      }
    });
  };

  return {
    group,
    fightingPlatformRadius,
    pbrMaps,
    brazierPositions: torchPositions,
    cameraTargets,
    setCameraPreset,
    cancelPresetTransition,
    nudgeChaseOrbit,
    setChaseOrbitTargets,
    getChaseOrbit: () => ({
      yaw: targetChaseYaw,
      pitch: cameraMode === 'firstPerson' ? targetFpPitch : targetChasePitch,
      dist: targetChaseDist,
    }),
    resetChaseOrbit,
    frameFightEnd,
    setAbilityCameraKick,
    isChaseActive: () => cameraMode === 'chase',
    isFirstPersonActive: () => cameraMode === 'firstPerson',
    isPlayerViewActive: () => cameraMode === 'chase' || cameraMode === 'firstPerson',
    triggerScreenShake,
    update,
    dispose,
  };
}
