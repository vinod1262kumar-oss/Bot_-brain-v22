import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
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
  cameraTargets: Record<ArenaCameraPreset, {pos: THREE.Vector3; look: THREE.Vector3}>;
  setCameraPreset: (preset: ArenaCameraPreset, heroPos?: THREE.Vector3, oppPos?: THREE.Vector3) => void;
  cancelPresetTransition: () => void;
  nudgeChaseOrbit: (dYawRad: number, dPitchRad: number, dDist?: number) => void;
  setChaseOrbitTargets: (yawRad: number, pitchRad: number) => void;
  getChaseOrbit: () => {yaw: number; pitch: number; dist: number};
  resetChaseOrbit: (heroPos?: THREE.Vector3, oppPos?: THREE.Vector3) => void;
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
 * High-detail 512px procedural sandstone fighting floor matching the reference Floor Design:
 * Concentric golden rings, ashlar stone blocks, radial spokes, and the central winged crest emblem.
 */
function createSandstoneFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, size * 0.52);
  grad.addColorStop(0, '#E3BA7D');
  grad.addColorStop(0.55, '#CFA366');
  grad.addColorStop(0.86, '#B8894F');
  grad.addColorStop(1, '#8D6234');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle carved ashlar stone grain
  for (let i = 0; i < 2400; i += 1) {
    const x = ((i * 73) % size) + ((i * 19) % 7) - 3;
    const y = ((i * 137) % size) + ((i * 23) % 7) - 3;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 58, 24, 0.11)' : 'rgba(255, 238, 198, 0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Concentric carved rings matching the reference floor
  const rings = [
    {r: size * 0.47, color: 'rgba(104, 64, 24, 0.72)', w: 6},
    {r: size * 0.42, color: 'rgba(214, 159, 64, 0.72)', w: 4},
    {r: size * 0.34, color: 'rgba(108, 66, 26, 0.52)', w: 3},
    {r: size * 0.23, color: 'rgba(218, 164, 66, 0.75)', w: 4},
    {r: size * 0.145, color: 'rgba(108, 66, 26, 0.6)', w: 3},
  ];
  rings.forEach((ring) => {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = ring.w;
    ctx.stroke();
  });

  // Radial ancient stone block seams
  ctx.strokeStyle = 'rgba(94, 56, 22, 0.38)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (size * 0.145), cy + Math.sin(a) * (size * 0.145));
    ctx.lineTo(cx + Math.cos(a) * (size * 0.47), cy + Math.sin(a) * (size * 0.47));
    ctx.stroke();
  }

  // Decorative rune ticks between the outer rings
  ctx.fillStyle = 'rgba(176, 118, 34, 0.68)';
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * (size * 0.38), cy + Math.sin(a) * (size * 0.38));
    ctx.rotate(a + Math.PI / 2);
    ctx.fillRect(-5, -3, 10, 6);
    ctx.restore();
  }

  // Central Winged Crest / Trident Shield Emblem matching the reference centerpiece
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(182, 123, 36, 0.85)';
  ctx.strokeStyle = 'rgba(96, 56, 18, 0.82)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 44);
  ctx.lineTo(-26, -8);
  ctx.lineTo(-48, -22);
  ctx.lineTo(-20, -24);
  ctx.lineTo(0, -48);
  ctx.lineTo(20, -24);
  ctx.lineTo(48, -22);
  ctx.lineTo(26, -8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner crown diamond
  ctx.fillStyle = '#F5C451';
  ctx.beginPath();
  ctx.moveTo(0, 22);
  ctx.lineTo(-12, -8);
  ctx.lineTo(0, -28);
  ctx.lineTo(12, -8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createSandstoneWallTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#C99F64';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const cols = 4;
  const colW = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const shade = ((r * 7 + c * 13) & 3) * 6 - 9;
      ctx.fillStyle = `rgb(${201 + shade}, ${158 + shade}, ${99 + shade})`;
      ctx.fillRect(c * colW + offset + 2, r * rowH + 2, colW - 4, rowH - 4);
      ctx.strokeStyle = 'rgba(104, 66, 28, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(c * colW + offset + 1, r * rowH + 1, colW - 2, rowH - 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 2);
  tex.anisotropy = Math.min(4, maxAniso);
  tex.needsUpdate = true;
  return tex;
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
 * Bright sunlit daytime sky dome with soft horizon glow & stylized clouds matching reference Front/Top/Entrance views.
 */
function createSunlitSkyTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2B6CB0');
  grad.addColorStop(0.45, '#63B3ED');
  grad.addColorStop(0.78, '#BFE2FA');
  grad.addColorStop(1, '#F6DFB6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  for (let i = 0; i < 18; i += 1) {
    const cx = ((i * 89) % w);
    const cy = 62 + ((i * 29) % 72);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 34 + (i % 3) * 14, 10 + (i % 2) * 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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

  // Bright sunlit daytime sky & warm golden haze matching the reference
  const skyTex = track(createSunlitSkyTexture());
  scene.background = skyTex;
  scene.fog = new THREE.Fog('#EAD0A8', 36, 92);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = track(pmrem.fromScene(roomEnv, 0.04));
  roomEnv.dispose();
  scene.environment = envTarget.texture;
  pmrem.dispose();

  // Warm sunlight + crisp sky hemisphere lighting
  const hemi = new THREE.HemisphereLight('#BEE3F8', '#9C6B3B', 1.1);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight('#FFE5B4', 2.6);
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
    sunLight.shadow.normalBias = 0.03;
  }
  scene.add(sunLight);

  const warmBounce = new THREE.DirectionalLight('#FDBA74', 0.65);
  warmBounce.position.set(-16, 12, -16);
  scene.add(warmBounce);

  // Bounded 2 torch glow lights for entrance braziers (<= 3 point/dir lights for mobile FPS)
  const northTorchLight = new THREE.PointLight('#FB923C', 2.8, 20, 1.6);
  northTorchLight.position.set(0, 3.6, -13.2);
  scene.add(northTorchLight);

  const southTorchLight = new THREE.PointLight('#FB923C', 2.8, 20, 1.6);
  southTorchLight.position.set(0, 3.6, 13.2);
  scene.add(southTorchLight);

  const maxAniso = Math.min(perf.maxAnisotropy, renderer.capabilities.getMaxAnisotropy());
  const floorTex = track(createSandstoneFloorTexture(maxAniso));
  const wallTex = track(createSandstoneWallTexture(maxAniso));
  const redBannerTex = track(createBannerTexture('#A61B1B', '#F5C451', maxAniso));
  const blueBannerTex = track(createBannerTexture('#1E40AF', '#F5C451', maxAniso));

  const group = new THREE.Group();
  scene.add(group);

  // Shared PBR Materials
  const sandstoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#D4A96C',
      map: wallTex,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );
  const darkSandstoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#9F7441',
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const paleSandstoneMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E7C997',
      roughness: 0.78,
      metalness: 0.06,
    }),
  );
  const goldTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: '#DDA93E',
      roughness: 0.34,
      metalness: 0.82,
    }),
  );
  const bronzeStatueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#C79B52',
      roughness: 0.42,
      metalness: 0.65,
    }),
  );
  const canopyRedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#A61B21',
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const redBannerMat = track(
    new THREE.MeshStandardMaterial({
      map: redBannerTex,
      roughness: 0.68,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  const blueBannerMat = track(
    new THREE.MeshStandardMaterial({
      map: blueBannerTex,
      roughness: 0.68,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  const timberMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5C3A21',
      roughness: 0.85,
      metalness: 0.08,
    }),
  );
  const flameMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FEF08A',
      emissive: '#F97316',
      emissiveIntensity: 2.2,
      roughness: 0.25,
    }),
  );

  // 1. Wide outer sandy arena pit floor
  const pitGeo = track(new THREE.CircleGeometry(30, 48));
  const pitMesh = new THREE.Mesh(pitGeo, darkSandstoneMat);
  pitMesh.rotation.x = -Math.PI / 2;
  pitMesh.position.y = -0.38;
  pitMesh.receiveShadow = perf.shadowsEnabled;
  group.add(pitMesh);

  // 2. Large Circular Fighting Platform in Center (9.6m radius + concentric stone curb + winged crest)
  const fightingPlatformRadius = 9.6;
  const platformBodyGeo = track(
    new THREE.CylinderGeometry(fightingPlatformRadius, fightingPlatformRadius + 0.45, 0.4, 48),
  );
  const platformFloorMat = track(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.74,
      metalness: 0.08,
    }),
  );
  const platformDiscGeo = track(new THREE.CircleGeometry(fightingPlatformRadius - 0.14, 48));

  const platformBody = new THREE.Mesh(platformBodyGeo, darkSandstoneMat);
  platformBody.position.y = -0.21;
  platformBody.receiveShadow = perf.shadowsEnabled;
  group.add(platformBody);

  const platformTop = new THREE.Mesh(platformDiscGeo, platformFloorMat);
  platformTop.rotation.x = -Math.PI / 2;
  platformTop.position.y = 0.002;
  platformTop.receiveShadow = perf.shadowsEnabled;
  group.add(platformTop);

  const curbGeo = track(new THREE.TorusGeometry(fightingPlatformRadius - 0.04, 0.2, 10, 64));
  const curbMesh = new THREE.Mesh(curbGeo, paleSandstoneMat);
  curbMesh.rotation.x = Math.PI / 2;
  curbMesh.position.y = 0.04;
  group.add(curbMesh);

  const goldRingGeo = track(new THREE.TorusGeometry(fightingPlatformRadius - 0.46, 0.06, 8, 64));
  const goldRingMesh = new THREE.Mesh(goldRingGeo, goldTrimMat);
  goldRingMesh.rotation.x = Math.PI / 2;
  goldRingMesh.position.y = 0.025;
  group.add(goldRingMesh);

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
  const outerShellGeo = track(new THREE.CylinderGeometry(24.6, 25.5, 13.0, 48, 1, true));
  const outerShellMat = track(
    new THREE.MeshStandardMaterial({
      color: '#C79B5F',
      map: wallTex,
      roughness: 0.88,
      side: THREE.DoubleSide,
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

  // 5. Tall Sandstone Columns + Upper Arcade Pillars (InstancedMesh)
  const dummy = new THREE.Object3D();
  const colShaftGeo = track(new THREE.CylinderGeometry(0.45, 0.54, 7.6, 12));
  const colPlinthGeo = track(new THREE.BoxGeometry(1.45, 0.85, 1.45));
  const colCapGeo = track(new THREE.BoxGeometry(1.32, 0.5, 1.32));

  const maxCol = 22;
  const colInst = new THREE.InstancedMesh(colShaftGeo, paleSandstoneMat, maxCol);
  const colPlinthInst = new THREE.InstancedMesh(colPlinthGeo, sandstoneMat, maxCol);
  const colCapInst = new THREE.InstancedMesh(colCapGeo, goldTrimMat, maxCol);
  colInst.castShadow = perf.shadowsEnabled;

  let pIdx = 0;
  for (let i = 0; i < 24 && pIdx < maxCol; i += 1) {
    const angle = (i / 24) * Math.PI * 2;
    const sinA = Math.sin(angle);
    if (Math.abs(sinA) > 0.94 && Math.abs(Math.cos(angle)) < 0.36) continue;
    const radius = 13.45;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    dummy.position.set(x, 0.2, z);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colPlinthInst.setMatrixAt(pIdx, dummy.matrix);

    dummy.position.set(x, 4.1, z);
    dummy.updateMatrix();
    colInst.setMatrixAt(pIdx, dummy.matrix);

    dummy.position.set(x, 8.05, z);
    dummy.updateMatrix();
    colCapInst.setMatrixAt(pIdx, dummy.matrix);
    pIdx += 1;
  }
  colInst.count = pIdx;
  colPlinthInst.count = pIdx;
  colCapInst.count = pIdx;
  colInst.instanceMatrix.needsUpdate = true;
  colPlinthInst.instanceMatrix.needsUpdate = true;
  colCapInst.instanceMatrix.needsUpdate = true;
  colInst.computeBoundingSphere();
  colPlinthInst.computeBoundingSphere();
  colCapInst.computeBoundingSphere();
  group.add(colPlinthInst, colInst, colCapInst);

  // Foreground Iconic Massive Coliseum Twin Pillars framing the Front View + wooden cage gates
  const createForegroundGrandPillar = (x: number, z: number) => {
    const pg = new THREE.Group();
    pg.position.set(x, 0, z);
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.5, 2.1)), sandstoneMat);
    base.position.y = 0.55;
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.64, 0.74, 9.2, 14)), paleSandstoneMat);
    shaft.position.y = 5.4;
    shaft.castShadow = perf.shadowsEnabled;
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(1.85, 0.75, 1.85)), goldTrimMat);
    cap.position.y = 10.2;

    // Wooden cage gate beside pillar base matching reference Front View left/right walls
    const gateFrame = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 2.5, 0.22)), timberMat);
    gateFrame.position.set(x < 0 ? 1.8 : -1.8, 1.15, -0.4);
    pg.add(base, shaft, cap, gateFrame);
    return pg;
  };
  group.add(createForegroundGrandPillar(-7.6, 11.4), createForegroundGrandPillar(7.6, 11.4));

  // Upper Colonnade Rim Pillars (28 arches framing the red canopy)
  const upperRimCount = 28;
  const upperColGeo = track(new THREE.CylinderGeometry(0.36, 0.42, 6.2, 10));
  const upperColInst = new THREE.InstancedMesh(upperColGeo, sandstoneMat, upperRimCount);
  for (let i = 0; i < upperRimCount; i += 1) {
    const angle = (i / upperRimCount) * Math.PI * 2;
    dummy.position.set(Math.cos(angle) * 23.1, 9.3, Math.sin(angle) * 23.1);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    upperColInst.setMatrixAt(i, dummy.matrix);
  }
  upperColInst.instanceMatrix.needsUpdate = true;
  upperColInst.computeBoundingSphere();
  group.add(upperColInst);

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

  // 8. Colossal Guardian Statues + Monumental Stone Entrances (Matching Reference Front & Entrance Views)
  const buildGuardianStatue = (scaleFactor: number) => {
    const st = new THREE.Group();
    const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(1.8, 1.5, 1.8)), sandstoneMat);
    plinth.position.y = 0.75;
    const legs = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.5, 1.8, 10)), bronzeStatueMat);
    legs.position.y = 2.4;
    const torso = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.45, 1.65, 10)), bronzeStatueMat);
    torso.position.y = 4.05;
    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.36, 10, 10)), bronzeStatueMat);
    head.position.y = 5.2;
    const crest = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.75, 6)), goldTrimMat);
    crest.position.y = 5.75;
    const armL = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.4, 0.28)), bronzeStatueMat);
    armL.position.set(-0.78, 3.85, 0.12);
    armL.rotation.z = 0.18;
    const armR = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.4, 0.28)), bronzeStatueMat);
    armR.position.set(0.78, 3.85, 0.12);
    armR.rotation.z = -0.18;
    st.add(plinth, legs, torso, head, crest, armL, armR);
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

  // 10. Stone Brazier Bowls on Carved Pedestals with Flames around the Ring (InstancedMesh)
  const torchPositions: Array<[number, number, number]> = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = 10.95;
    torchPositions.push([Math.cos(angle) * r, 0, Math.sin(angle) * r]);
  }
  const brazierPedestalGeo = track(new THREE.BoxGeometry(1.15, 1.35, 1.15));
  const brazierBowlGeo = track(new THREE.CylinderGeometry(0.68, 0.34, 0.48, 12));
  const flameGeo = track(new THREE.ConeGeometry(0.38, 0.92, 8));

  const postInst = new THREE.InstancedMesh(brazierPedestalGeo, sandstoneMat, torchPositions.length);
  const bowlInst = new THREE.InstancedMesh(brazierBowlGeo, goldTrimMat, torchPositions.length);
  const flameInst = new THREE.InstancedMesh(flameGeo, flameMat, torchPositions.length);

  torchPositions.forEach(([x, , z], idx) => {
    dummy.position.set(x, 0.55, z);
    dummy.rotation.set(0, Math.atan2(x, z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 1.42, z);
    dummy.updateMatrix();
    bowlInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 2.02, z);
    dummy.updateMatrix();
    flameInst.setMatrixAt(idx, dummy.matrix);
  });
  postInst.instanceMatrix.needsUpdate = true;
  bowlInst.instanceMatrix.needsUpdate = true;
  flameInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  bowlInst.computeBoundingSphere();
  flameInst.computeBoundingSphere();
  group.add(postInst, bowlInst, flameInst);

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
  let cameraMode: 'preset' | 'chase' | 'firstPerson' = 'preset';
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

  const cancelPresetTransition = () => {
    if (cameraMode !== 'preset') return;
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
        dummy.position.set(x, 1.98 + (pulse - 1) * 0.25, z);
        dummy.rotation.set(0, elapsedSec * 1.4 + i, 0);
        dummy.scale.set(0.95, pulse * 1.15, 0.95);
        dummy.updateMatrix();
        flameInst.setMatrixAt(i, dummy.matrix);
      }
      flameInst.instanceMatrix.needsUpdate = true;

      northTorchLight.intensity = 2.6 + Math.sin(elapsedSec * 8.1) * 0.4;
      southTorchLight.intensity = 2.6 + Math.cos(elapsedSec * 7.6) * 0.4;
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
    colInst.dispose();
    colPlinthInst.dispose();
    colCapInst.dispose();
    upperColInst.dispose();
    flapInst.dispose();
    redBannersInst.dispose();
    blueBannersInst.dispose();
    crowdInst.dispose();
    postInst.dispose();
    bowlInst.dispose();
    flameInst.dispose();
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
    setAbilityCameraKick,
    isChaseActive: () => cameraMode === 'chase',
    isFirstPersonActive: () => cameraMode === 'firstPerson',
    isPlayerViewActive: () => cameraMode === 'chase' || cameraMode === 'firstPerson',
    triggerScreenShake,
    update,
    dispose,
  };
}
