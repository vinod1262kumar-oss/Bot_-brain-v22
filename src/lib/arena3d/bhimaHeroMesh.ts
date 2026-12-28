/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  applyProceduralErosionToGeometry,
  createHeroErosionPbrMaterial,
} from './proceduralErosionPbr';

/**
 * Custom-designed, anatomically sculpted composite 3D Bhima ("Bhim G") hero model
 * built completely procedurally in Three.js with:
 * - Multi-part sculpted warrior anatomy (broad traps, pecs, abs, lats, delts, calves, toes)
 * - 3D procedural erosion & cavity AO on the ribbed golden Gada, armor cuffs, and belt buckle
 * - Physically based `MeshPhysicalMaterial` classes (pore-textured skin with subtle sheen,
 *   silk-sheen cobalt dhoti, brushed oxidized royal gold, forged bronze, scuffed leather,
 *   faceted sapphire jewel, anisotropic flowing warrior hair)
 * - Full articulated bone hierarchy compatible with all Arena & Showcase animation states
 *
 * Matches the official Bot_ brain Bhima palette (`public/assets/characters/bhima-front.png`).
 */

export interface SculptedBhimaJoints {
  pelvis: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  headAnchor: THREE.Group;
  shoulderL: THREE.Group;
  elbowL: THREE.Group;
  shoulderR: THREE.Group;
  elbowR: THREE.Group;
  handR: THREE.Group;
  weaponTip: THREE.Object3D;
  hipL: THREE.Group;
  kneeL: THREE.Group;
  hipR: THREE.Group;
  kneeR: THREE.Group;
  capeGroup: THREE.Group;
  gadaGlowMat: THREE.MeshStandardMaterial;
  restPelvisY: number;
  dispose: () => void;
}

/**
 * High-resolution 512×512 procedural Bhima warrior face texture:
 * fierce sculpted eyebrows, intense eyes with specular catchlight,
 * sacred crimson tilak, warm cheek/brow ambient occlusion, and natural sun-bronze skin tone.
 */
function createBhimaFaceTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base warm bronze-golden skin tone with natural vertical warmth gradient
  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0, '#C88456');
  skinGrad.addColorStop(0.45, '#DF9D6C');
  skinGrad.addColorStop(0.75, '#C98254');
  skinGrad.addColorStop(1, '#9E5D36');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle cheekbone blush & eye-socket depth AO
  const cx = w * 0.5;
  const addSoftShadow = (x: number, y: number, rx: number, ry: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Forehead temple depth + eye sockets
  addSoftShadow(cx - 38, h * 0.445, 28, 16, 'rgba(72, 32, 14, 0.34)');
  addSoftShadow(cx + 38, h * 0.445, 28, 16, 'rgba(72, 32, 14, 0.34)');
  // Cheek warmth
  addSoftShadow(cx - 56, h * 0.555, 28, 18, 'rgba(150, 52, 24, 0.16)');
  addSoftShadow(cx + 56, h * 0.555, 28, 18, 'rgba(150, 52, 24, 0.16)');
  // Nose bridge highlight
  addSoftShadow(cx, h * 0.48, 8, 28, 'rgba(255, 224, 185, 0.28)');

  // Crimson warrior Tilak between brows
  const tilakGrad = ctx.createLinearGradient(cx, h * 0.25, cx, h * 0.38);
  tilakGrad.addColorStop(0, '#991B1B');
  tilakGrad.addColorStop(0.5, '#DC2626');
  tilakGrad.addColorStop(1, '#F59E0B');
  ctx.fillStyle = tilakGrad;
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.255);
  ctx.quadraticCurveTo(cx + 10, h * 0.32, cx + 6, h * 0.38);
  ctx.quadraticCurveTo(cx, h * 0.395, cx - 6, h * 0.38);
  ctx.quadraticCurveTo(cx - 10, h * 0.32, cx, h * 0.255);
  ctx.fill();

  // Fierce determined eyes
  const drawEye = (ex: number, dir: number) => {
    // Upper lash shadow
    ctx.fillStyle = '#18100C';
    ctx.beginPath();
    ctx.ellipse(ex, h * 0.455, 21, 10.5, dir * 0.08, 0, Math.PI * 2);
    ctx.fill();
    // Sclera
    ctx.fillStyle = '#F5ECE4';
    ctx.beginPath();
    ctx.ellipse(ex, h * 0.458, 17, 7.6, dir * 0.07, 0, Math.PI * 2);
    ctx.fill();
    // Dark amber-brown iris
    ctx.fillStyle = '#2B160C';
    ctx.beginPath();
    ctx.arc(ex, h * 0.458, 7.4, 0, Math.PI * 2);
    ctx.fill();
    // Pupil
    ctx.fillStyle = '#090605';
    ctx.beginPath();
    ctx.arc(ex, h * 0.458, 3.8, 0, Math.PI * 2);
    ctx.fill();
    // Specular catchlight
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + 2.8, h * 0.445, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // Strong thick angled warrior eyebrow
    ctx.fillStyle = '#14110F';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 24, h * 0.415);
    ctx.quadraticCurveTo(ex, h * 0.378, ex + dir * 22, h * 0.41);
    ctx.lineTo(ex + dir * 18, h * 0.428);
    ctx.quadraticCurveTo(ex, h * 0.398, ex - dir * 21, h * 0.432);
    ctx.closePath();
    ctx.fill();
  };
  drawEye(cx - 34, 1);
  drawEye(cx + 34, -1);

  // Subtle stubble & beard blend around lower jaw on texture so 3D beard merges seamlessly
  const stubble = ctx.createRadialGradient(cx, h * 0.72, 24, cx, h * 0.72, 118);
  stubble.addColorStop(0, 'rgba(20, 14, 12, 0.78)');
  stubble.addColorStop(0.55, 'rgba(24, 16, 14, 0.32)');
  stubble.addColorStop(1, 'rgba(24, 16, 14, 0)');
  ctx.fillStyle = stubble;
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.72, 115, 76, 0, 0, Math.PI * 2);
  ctx.fill();

  // Confident stoic mouth
  ctx.strokeStyle = '#5C2418';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 20, h * 0.618);
  ctx.quadraticCurveTo(cx, h * 0.608, cx + 20, h * 0.618);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a fluted/sculpted LatheGeometry limb or torso segment with natural muscle taper.
 */
function createMuscleLathe(
  profile: Array<[number, number]>,
  radialSegs = 20,
  scaleX = 1,
  scaleZ = 1,
): THREE.LatheGeometry {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
    geo.computeVertexNormals();
  }
  return geo;
}

/**
 * Builds the pleated royal cobalt-blue dhoti hip skirt with sinusoidal cloth fold ripples.
 */
function createPleatedDhotiSkirt(radiusTop: number, radiusBottom: number, height: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 32, 8, true);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const vNorm = 1.0 - (y + height * 0.5) / height; // 0 top -> 1 bottom hem
    const pleat = Math.sin(angle * 11) * 0.018 * (0.25 + vNorm * 0.95);
    const flare = vNorm * vNorm * 0.045;
    const r = Math.hypot(x, z);
    if (r > 1e-4) {
      const nr = r + pleat + flare;
      // Flatten slightly front-to-back like natural draped thighs
      pos.setXYZ(i, (x / r) * nr * 1.12, y, (z / r) * nr * 0.88);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds Bhima's monumental 12-ribbed eroded golden Gada (war mace) head.
 */
function createRibbedGadaHead(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -0.2),
    new THREE.Vector2(0.085, -0.175),
    new THREE.Vector2(0.145, -0.12),
    new THREE.Vector2(0.205, -0.04),
    new THREE.Vector2(0.228, 0.04),
    new THREE.Vector2(0.21, 0.13),
    new THREE.Vector2(0.155, 0.2),
    new THREE.Vector2(0.088, 0.245),
    new THREE.Vector2(0.018, 0.27),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.025) {
      const angle = Math.atan2(z, x);
      const bellyMask = Math.max(0, 1 - Math.abs((y - 0.04) / 0.24));
      // 12 sculpted royal lotus ribs curving vertically along the mace head
      const flute = Math.pow(Math.abs(Math.cos(angle * 6)), 0.72) * 0.032 * bellyMask;
      const scale = (r + flute) / r;
      pos.setXYZ(i, x * scale, y, z * scale);
    }
  }
  pos.needsUpdate = true;
  // Apply real 3D procedural erosion + hammered cavity AO!
  applyProceduralErosionToGeometry(geo, {
    amplitude: 0.0085,
    frequency: 18,
    seed: 707,
    cavityAo: true,
    cavityStrength: 0.42,
  });
  return geo;
}

/**
 * Builds the beveled royal gold central dhoti front sash panel.
 */
function createDhotiSashGeometry(width: number, length: number, depth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-width * 0.5, 0);
  s.lineTo(width * 0.5, 0);
  s.lineTo(width * 0.56, -length * 0.8);
  s.lineTo(0, -length);
  s.lineTo(-width * 0.56, -length * 0.8);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.008,
    bevelThickness: 0.008,
  });
  geo.center();
  return geo;
}

/**
 * Constructs the full articulated sculpted 3D Bhim G character.
 */
export function buildSculptedBhimaHero(castShadow = true): SculptedBhimaJoints {
  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const addShadow = (m: THREE.Mesh) => {
    m.castShadow = castShadow;
    m.receiveShadow = castShadow;
    return m;
  };

  // --- Physically Based Procedural Erosion Material Palette ---
  const skinMat = track(createHeroErosionPbrMaterial('skin', '#DC9968'));
  const faceTex = track(createBhimaFaceTexture());
  const headFaceMat = track(
    createHeroErosionPbrMaterial('skin', '#FFFFFF', {
      map: faceTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.58,
      clearcoat: 0.14,
      sheen: 0.22,
      sheenColor: new THREE.Color('#D97757'),
    }),
  );
  const goldMat = track(
    createHeroErosionPbrMaterial('gold', '#EBB844', {vertexColors: true}),
  );
  const goldSmoothMat = track(createHeroErosionPbrMaterial('gold', '#F0BE4A'));
  const bronzeMat = track(createHeroErosionPbrMaterial('bronze', '#9A6B32'));
  const armorBlueMat = track(
    createHeroErosionPbrMaterial('iron', '#1D3E82', {
      roughness: 0.52,
      metalness: 0.72,
      clearcoat: 0.28,
      clearcoatRoughness: 0.28,
    }),
  );
  const dhotiBlueMat = track(
    createHeroErosionPbrMaterial('fabric', '#1658B8', {
      sheenColor: new THREE.Color('#60A5FA'),
      sheen: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  const dhotiDeepMat = track(
    createHeroErosionPbrMaterial('fabric', '#0E3378', {
      sheenColor: new THREE.Color('#3B82F6'),
      sheen: 0.72,
      side: THREE.DoubleSide,
    }),
  );
  const capeMat = track(
    createHeroErosionPbrMaterial('fabric', '#102A63', {
      sheenColor: new THREE.Color('#F5C451'),
      sheen: 0.65,
      side: THREE.DoubleSide,
    }),
  );
  const leatherMat = track(createHeroErosionPbrMaterial('leather', '#4A2B18'));
  const hairMat = track(createHeroErosionPbrMaterial('hair', '#171210'));
  const sapphireMat = track(
    createHeroErosionPbrMaterial('gem', '#2563EB', {
      emissive: new THREE.Color('#1D4ED8'),
      emissiveIntensity: 0.45,
    }),
  );
  const gadaGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FDE047',
      emissive: '#F59E0B',
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.6,
    }),
  );

  // Rest pelvis height matches exact lowest bare-foot sole (y=0)
  const restPelvisY = 0.92;
  const pelvis = new THREE.Group();
  pelvis.name = 'bhima_pelvis';
  pelvis.position.y = restPelvisY;

  // --- PELVIS, WAIST BELT (KAMARBANDH) & ROYAL DHOTI ---
  const pelvisCore = addShadow(
    new THREE.Mesh(
      track(
        createMuscleLathe(
          [
            [0.14, -0.14],
            [0.24, -0.06],
            [0.26, 0.06],
            [0.23, 0.14],
          ],
          18,
          1.12,
          0.78,
        ),
      ),
      dhotiDeepMat,
    ),
  );
  pelvis.add(pelvisCore);

  // Layered pleated royal blue dhoti skirt
  const skirtOuter = addShadow(
    new THREE.Mesh(track(createPleatedDhotiSkirt(0.255, 0.36, 0.46)), dhotiBlueMat),
  );
  skirtOuter.position.y = -0.16;
  pelvis.add(skirtOuter);

  // Central royal front sash panel (blue silk + gilded border trim)
  const sashGoldBack = addShadow(
    new THREE.Mesh(track(createDhotiSashGeometry(0.18, 0.54, 0.02)), goldSmoothMat),
  );
  sashGoldBack.position.set(0, -0.22, 0.215);
  sashGoldBack.rotation.x = -0.06;
  pelvis.add(sashGoldBack);

  const sashBlueFront = addShadow(
    new THREE.Mesh(track(createDhotiSashGeometry(0.125, 0.49, 0.026)), dhotiBlueMat),
  );
  sashBlueFront.position.set(0, -0.205, 0.222);
  sashBlueFront.rotation.x = -0.06;
  pelvis.add(sashBlueFront);

  // Flared side gold sash streamers
  for (const side of [-1, 1] as const) {
    const flankGold = addShadow(
      new THREE.Mesh(track(createDhotiSashGeometry(0.065, 0.42, 0.016)), goldSmoothMat),
    );
    flankGold.position.set(side * 0.145, -0.18, 0.185);
    flankGold.rotation.z = side * -0.24;
    flankGold.rotation.x = -0.08;
    pelvis.add(flankGold);
  }

  // Heavy royal Kamarbandh belt (leather core + double eroded gold rims + sapphire medallion)
  const beltLeather = addShadow(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.268, 0.278, 0.12, 24)), leatherMat),
  );
  beltLeather.scale.set(1.12, 1, 0.8);
  beltLeather.position.y = 0.085;
  pelvis.add(beltLeather);

  for (const ry of [0.138, 0.032]) {
    const rim = addShadow(
      new THREE.Mesh(track(new THREE.TorusGeometry(0.272, 0.022, 10, 28)), goldSmoothMat),
    );
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.12, 0.8, 1);
    rim.position.y = ry;
    pelvis.add(rim);
  }

  const buckleGeo = applyProceduralErosionToGeometry(new THREE.CylinderGeometry(0.088, 0.095, 0.045, 8), {
    amplitude: 0.004,
    frequency: 24,
    seed: 101,
    cavityStrength: 0.35,
  });
  const buckle = addShadow(new THREE.Mesh(track(buckleGeo), goldMat));
  buckle.rotation.x = Math.PI / 2;
  buckle.position.set(0, 0.085, 0.228);
  pelvis.add(buckle);

  const beltGem = addShadow(
    new THREE.Mesh(track(new THREE.OctahedronGeometry(0.048, 0)), sapphireMat),
  );
  beltGem.scale.set(1, 1.08, 0.55);
  beltGem.position.set(0, 0.085, 0.254);
  pelvis.add(beltGem);

  // --- TORSO (POWERFUL V-TAPER, PECS, ABS, LATS & BACK MUSCULATURE) ---
  const torso = new THREE.Group();
  torso.name = 'bhima_torso';
  torso.position.y = 0.14;
  pelvis.add(torso);

  const torsoCore = addShadow(
    new THREE.Mesh(
      track(
        createMuscleLathe(
          [
            [0.215, 0.0],
            [0.23, 0.14],
            [0.28, 0.29],
            [0.345, 0.44],
            [0.33, 0.54],
            [0.18, 0.6],
          ],
          24,
          1.12,
          0.74,
        ),
      ),
      skinMat,
    ),
  );
  torso.add(torsoCore);

  // Sculpted Pectoral Plates
  const pecGeo = track(new THREE.SphereGeometry(0.148, 16, 12));
  for (const side of [-1, 1] as const) {
    const pec = addShadow(new THREE.Mesh(pecGeo, skinMat));
    pec.scale.set(1.18, 0.84, 0.72);
    pec.position.set(side * 0.145, 0.415, 0.155);
    pec.rotation.y = side * -0.18;
    torso.add(pec);
  }

  // Sculpted 6-Pack Abdominal Relief
  const abGeo = track(new THREE.SphereGeometry(0.056, 10, 8));
  for (let row = 0; row < 3; row += 1) {
    const ay = 0.265 - row * 0.088;
    for (const side of [-1, 1] as const) {
      const ab = addShadow(new THREE.Mesh(abGeo, skinMat));
      ab.scale.set(1.22, 0.76, 0.55);
      ab.position.set(side * 0.068, ay, 0.185 - row * 0.01);
      torso.add(ab);
    }
  }

  // Broad Trapezius Slope & Upper Back Lats (great back-view silhouette!)
  const trapGeo = track(new THREE.SphereGeometry(0.16, 14, 10));
  for (const side of [-1, 1] as const) {
    const trap = addShadow(new THREE.Mesh(trapGeo, skinMat));
    trap.scale.set(1.1, 0.62, 0.78);
    trap.position.set(side * 0.155, 0.54, -0.02);
    trap.rotation.z = side * -0.35;
    torso.add(trap);

    const latBack = addShadow(new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 12, 10)), skinMat));
    latBack.scale.set(0.95, 1.32, 0.65);
    latBack.position.set(side * 0.145, 0.36, -0.145);
    torso.add(latBack);
  }

  // Royal Golden Kantha Collar Necklace + Long Chest Pendant
  const kanthaGeo = track(new THREE.TorusGeometry(0.185, 0.026, 10, 26));
  const kantha = addShadow(new THREE.Mesh(kanthaGeo, goldSmoothMat));
  kantha.rotation.x = Math.PI * 0.42;
  kantha.scale.set(1.1, 0.92, 1);
  kantha.position.set(0, 0.515, 0.075);
  torso.add(kantha);

  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.14, 0.51, 0.14),
    new THREE.Vector3(-0.08, 0.38, 0.255),
    new THREE.Vector3(0, 0.3, 0.275),
    new THREE.Vector3(0.08, 0.38, 0.255),
    new THREE.Vector3(0.14, 0.51, 0.14),
  ]);
  const longChain = addShadow(
    new THREE.Mesh(track(new THREE.TubeGeometry(chainCurve, 24, 0.012, 8, false)), goldSmoothMat),
  );
  torso.add(longChain);

  const chestPendant = addShadow(
    new THREE.Mesh(track(new THREE.OctahedronGeometry(0.036, 0)), sapphireMat),
  );
  chestPendant.position.set(0, 0.295, 0.28);
  torso.add(chestPendant);

  // Sacred thread (Janeu) diagonally across broad chest
  const janeuCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.17, 0.56, 0.02),
    new THREE.Vector3(-0.06, 0.4, 0.255),
    new THREE.Vector3(0.16, 0.18, 0.21),
    new THREE.Vector3(0.24, 0.08, 0.0),
    new THREE.Vector3(0.08, 0.24, -0.22),
    new THREE.Vector3(-0.14, 0.52, -0.14),
  ]);
  const janeu = addShadow(
    new THREE.Mesh(track(new THREE.TubeGeometry(janeuCurve, 28, 0.0085, 6, true)), goldSmoothMat),
  );
  torso.add(janeu);

  // Royal Flowing Rear Cape / Uttariya Sash
  const capeGroup = new THREE.Group();
  capeGroup.position.set(0, 0.54, -0.15);
  torso.add(capeGroup);

  const capeGeo = new THREE.PlaneGeometry(0.56, 1.18, 8, 12);
  const cPos = capeGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i += 1) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const v = 0.5 - y / 1.18; // 0 top shoulders -> 1 bottom hem
    const widen = 1 + v * 0.48;
    const wave = Math.sin(x * 9) * 0.028 * v;
    const billow = -v * v * 0.24 + wave;
    cPos.setXYZ(i, x * widen, y - 0.59, billow);
  }
  cPos.needsUpdate = true;
  capeGeo.computeVertexNormals();
  const capeMesh = addShadow(new THREE.Mesh(track(capeGeo), capeMat));
  capeGroup.add(capeMesh);

  // Gold shoulder clasp brooches holding the cape
  for (const side of [-1, 1] as const) {
    const clasp = addShadow(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.042, 0.024, 8)), goldSmoothMat),
    );
    clasp.rotation.x = Math.PI * 0.35;
    clasp.position.set(side * 0.24, 0.01, 0.08);
    capeGroup.add(clasp);
  }

  // --- HEAD, BEARD, MUSTACHE, FLOWING HAIR & KUNDAL ---
  const headGroup = new THREE.Group();
  headGroup.name = 'bhima_head';
  headGroup.position.y = 0.58;
  torso.add(headGroup);

  const neck = addShadow(
    new THREE.Mesh(
      track(
        createMuscleLathe(
          [
            [0.125, 0.0],
            [0.105, 0.08],
            [0.098, 0.145],
          ],
          16,
          1.05,
          0.95,
        ),
      ),
      skinMat,
    ),
  );
  headGroup.add(neck);

  // Sculpted Heroic Cranium & Strong Jawline (u=0.5 faces +Z)
  const headGeo = track(new THREE.SphereGeometry(0.185, 24, 20));
  headGeo.scale(0.92, 1.09, 0.96);
  const headMesh = addShadow(new THREE.Mesh(headGeo, headFaceMat));
  headMesh.position.y = 0.255;
  headMesh.rotation.y = -Math.PI / 2;
  headGroup.add(headMesh);

  // Subtle 3D Nose Bridge & Jaw Chin
  const nose = addShadow(new THREE.Mesh(track(new THREE.ConeGeometry(0.024, 0.068, 6)), skinMat));
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.255, 0.18);
  headGroup.add(nose);

  // Sculpted Full Beard + Sweeping Mustache
  const beardGeo = new THREE.SphereGeometry(0.145, 16, 12);
  beardGeo.scale(0.98, 0.92, 0.72);
  const beard = addShadow(new THREE.Mesh(track(beardGeo), hairMat));
  beard.position.set(0, 0.155, 0.095);
  headGroup.add(beard);

  for (const side of [-1, 1] as const) {
    const stacheCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.212, 0.172),
      new THREE.Vector3(side * 0.055, 0.205, 0.165),
      new THREE.Vector3(side * 0.102, 0.184, 0.13),
    ]);
    const stache = addShadow(
      new THREE.Mesh(track(new THREE.TubeGeometry(stacheCurve, 10, 0.017, 7, false)), hairMat),
    );
    headGroup.add(stache);
  }

  // Swept-back Royal Hair Crown Cap + Dynamic Flowing Shoulder Locks
  const hairCap = addShadow(
    new THREE.Mesh(
      track(new THREE.SphereGeometry(0.194, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6)),
      hairMat,
    ),
  );
  hairCap.scale.set(0.94, 1.06, 1.02);
  hairCap.position.set(0, 0.275, -0.022);
  headGroup.add(hairCap);

  // Topknot bound by royal gold circlet
  const hairBun = addShadow(new THREE.Mesh(track(new THREE.SphereGeometry(0.072, 12, 10)), hairMat));
  hairBun.position.set(0, 0.455, -0.095);
  headGroup.add(hairBun);

  const bunBand = addShadow(
    new THREE.Mesh(track(new THREE.TorusGeometry(0.068, 0.015, 8, 18)), goldSmoothMat),
  );
  bunBand.rotation.x = Math.PI * 0.35;
  bunBand.position.set(0, 0.425, -0.075);
  headGroup.add(bunBand);

  // Gold Warrior Forehead Band / Circlet with tiny ruby/sapphire crest
  const circlet = addShadow(
    new THREE.Mesh(track(new THREE.TorusGeometry(0.172, 0.014, 8, 28, Math.PI * 1.15)), goldSmoothMat),
  );
  circlet.rotation.x = Math.PI / 2 - 0.15;
  circlet.rotation.z = -Math.PI * 0.08;
  circlet.position.set(0, 0.35, 0.02);
  headGroup.add(circlet);

  // Flowing sculpted dark hair locks cascading behind neck onto upper shoulders
  for (let l = -3; l <= 3; l += 1) {
    const spread = l * 0.048;
    const lockCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(spread * 0.65, 0.34, -0.09),
      new THREE.Vector3(spread * 1.05, 0.22, -0.175),
      new THREE.Vector3(spread * 1.32, 0.07, -0.19 - Math.abs(l) * 0.006),
      new THREE.Vector3(spread * 1.45, -0.04, -0.13),
    ]);
    const lockMesh = addShadow(
      new THREE.Mesh(
        track(new THREE.TubeGeometry(lockCurve, 12, 0.036 - Math.abs(l) * 0.002, 7, false)),
        hairMat,
      ),
    );
    headGroup.add(lockMesh);
  }

  // Royal Golden Earrings (Kundal)
  for (const side of [-1, 1] as const) {
    const earRing = addShadow(
      new THREE.Mesh(track(new THREE.TorusGeometry(0.034, 0.011, 8, 14)), goldSmoothMat),
    );
    earRing.rotation.y = Math.PI / 2;
    earRing.position.set(side * 0.175, 0.215, 0.01);
    headGroup.add(earRing);
  }

  const headAnchor = new THREE.Group();
  headAnchor.position.y = 0.72;
  headGroup.add(headAnchor);

  // --- ARMS (MASSIVE DELTOIDS, BICEPS, GOLD ARMLETS, ROYAL BLUE BRACERS & FISTS) ---
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'bhima_shoulder_l' : 'bhima_shoulder_r';
    shoulder.position.set(side * 0.415, 0.455, 0);
    torso.add(shoulder);

    // Massive rounded deltoid cap
    const delt = addShadow(new THREE.Mesh(track(new THREE.SphereGeometry(0.135, 16, 12)), skinMat));
    delt.scale.set(1.06, 1.0, 0.96);
    shoulder.add(delt);

    // Sculpted upper arm / bicep taper
    const upperGeo = track(
      createMuscleLathe(
        [
          [0.095, -0.34],
          [0.118, -0.22],
          [0.128, -0.1],
          [0.105, 0.0],
        ],
        16,
        1.02,
        1.08,
      ),
    );
    const upperArm = addShadow(new THREE.Mesh(upperGeo, skinMat));
    shoulder.add(upperArm);

    // Royal Gold Biceps Armlet (Bazubandh) + Sapphire boss
    const armlet = addShadow(
      new THREE.Mesh(track(new THREE.TorusGeometry(0.116, 0.02, 8, 18)), goldSmoothMat),
    );
    armlet.rotation.x = Math.PI / 2;
    armlet.position.y = -0.14;
    shoulder.add(armlet);

    const armGem = addShadow(
      new THREE.Mesh(track(new THREE.OctahedronGeometry(0.024, 0)), sapphireMat),
    );
    armGem.position.set(side * 0.13, -0.14, 0.02);
    shoulder.add(armGem);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'bhima_elbow_l' : 'bhima_elbow_r';
    elbow.position.y = -0.34;
    shoulder.add(elbow);

    const forearmGeo = track(
      createMuscleLathe(
        [
          [0.068, -0.31],
          [0.088, -0.17],
          [0.1, -0.04],
          [0.084, 0.02],
        ],
        16,
      ),
    );
    const forearm = addShadow(new THREE.Mesh(forearmGeo, skinMat));
    elbow.add(forearm);

    // Royal Cobalt-Blue & Eroded Gold Forearm Bracer (Gauntlet)
    const bracerSleeveGeo = applyProceduralErosionToGeometry(
      new THREE.CylinderGeometry(0.095, 0.078, 0.2, 14),
      {amplitude: 0.003, frequency: 24, seed: side < 0 ? 31 : 47},
    );
    const bracerSleeve = addShadow(new THREE.Mesh(track(bracerSleeveGeo), armorBlueMat));
    bracerSleeve.position.y = -0.185;
    elbow.add(bracerSleeve);

    for (const [cy, cr] of [
      [-0.088, 0.099],
      [-0.28, 0.083],
    ] as const) {
      const cuff = addShadow(
        new THREE.Mesh(track(new THREE.TorusGeometry(cr, 0.017, 8, 18)), goldSmoothMat),
      );
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = cy;
      elbow.add(cuff);
    }

    // Small flared golden wing guard on elbow outer ridge
    const fin = addShadow(new THREE.Mesh(track(new THREE.ConeGeometry(0.036, 0.1, 6)), goldSmoothMat));
    fin.position.set(side * 0.095, -0.06, -0.02);
    fin.rotation.z = side * -0.45;
    elbow.add(fin);

    // Clenched Heroic Fist
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.34, 0.01);
    elbow.add(handGroup);

    const palm = addShadow(new THREE.Mesh(track(new THREE.BoxGeometry(0.096, 0.105, 0.088)), skinMat));
    palm.position.y = -0.02;
    const knuckles = addShadow(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.038, 0.038, 0.102, 10)), skinMat),
    );
    knuckles.rotation.z = Math.PI / 2;
    knuckles.position.set(0, -0.055, 0.034);
    const thumb = addShadow(
      new THREE.Mesh(track(new THREE.CapsuleGeometry(0.022, 0.048, 4, 8)), skinMat),
    );
    thumb.position.set(-side * 0.042, -0.025, 0.048);
    thumb.rotation.z = side * 0.65;
    handGroup.add(palm, knuckles, thumb);

    return {shoulder, elbow, handGroup};
  };

  const armL = buildArm(-1);
  const armR = buildArm(1);

  // --- MONUMENTAL ERODED ROYAL GADA (WAR MACE) IN RIGHT FIST ---
  const gadaGroup = new THREE.Group();
  gadaGroup.name = 'bhima_gada_weapon';
  // Gripped comfortably forward-upward like a real heavy mace
  gadaGroup.position.set(0, -0.02, 0.03);
  gadaGroup.rotation.x = Math.PI * 0.46;
  armR.handGroup.add(gadaGroup);

  // Butt-cap pommel jewel at bottom of grip
  const pommel = addShadow(
    new THREE.Mesh(track(new THREE.SphereGeometry(0.048, 12, 10)), goldSmoothMat),
  );
  pommel.position.y = -0.24;
  gadaGroup.add(pommel);

  const pommelGem = addShadow(
    new THREE.Mesh(track(new THREE.OctahedronGeometry(0.028, 0)), sapphireMat),
  );
  pommelGem.position.y = -0.285;
  gadaGroup.add(pommelGem);

  // Leather wrapped grip section
  const grip = addShadow(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.03, 0.34, 12)), leatherMat),
  );
  grip.position.y = -0.05;
  gadaGroup.add(grip);

  // Spiral gold wire binding rings on grip
  for (let i = 0; i < 4; i += 1) {
    const ring = addShadow(
      new THREE.Mesh(track(new THREE.TorusGeometry(0.034, 0.006, 6, 14)), goldSmoothMat),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.17 + i * 0.08;
    gadaGroup.add(ring);
  }

  // Long tapered forged bronze/gold shaft
  const shaftGeo = track(
    createMuscleLathe(
      [
        [0.032, 0.12],
        [0.038, 0.42],
        [0.048, 0.66],
        [0.072, 0.78],
      ],
      14,
    ),
  );
  const shaft = addShadow(new THREE.Mesh(shaftGeo, bronzeMat));
  gadaGroup.add(shaft);

  // Decorative glowing rune band right beneath the warhead collar
  const runeRing = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.072, 0.015, 8, 20)),
    gadaGlowMat,
  );
  runeRing.rotation.x = Math.PI / 2;
  runeRing.position.y = 0.77;
  gadaGroup.add(runeRing);

  // Fluted lotus guard collar
  const collar = addShadow(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.072, 0.08, 12)), goldSmoothMat),
  );
  collar.position.y = 0.82;
  gadaGroup.add(collar);

  // Monumental 12-ribbed procedurally eroded golden mace warhead
  const gadaHead = addShadow(new THREE.Mesh(track(createRibbedGadaHead()), goldMat));
  gadaHead.position.y = 1.03;
  gadaGroup.add(gadaHead);

  // Equatorial spiked battle ring around mace head
  const eqRing = addShadow(
    new THREE.Mesh(track(new THREE.TorusGeometry(0.228, 0.018, 8, 24)), bronzeMat),
  );
  eqRing.rotation.x = Math.PI / 2;
  eqRing.position.y = 1.06;
  gadaGroup.add(eqRing);

  // Crown finial spire
  const spireBase = addShadow(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.055, 0.085, 0.06, 8)), goldSmoothMat),
  );
  spireBase.position.y = 1.29;
  const spire = addShadow(new THREE.Mesh(track(new THREE.ConeGeometry(0.052, 0.19, 8)), goldSmoothMat));
  spire.position.y = 1.4;
  gadaGroup.add(spireBase, spire);

  // Invisible weapon-tip anchor for VFX streaks & impact flashes
  const weaponTip = new THREE.Object3D();
  weaponTip.position.y = 1.12;
  gadaGroup.add(weaponTip);

  // --- LEGS (VOLUMINOUS ROYAL DHOTI TROUSERS, GOLD SHIN GREAVES, ANKLETS & BARE FEET) ---
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'bhima_hip_l' : 'bhima_hip_r';
    hip.position.set(side * 0.175, -0.06, 0);
    pelvis.add(hip);

    // Full draped royal cobalt-blue dhoti pant leg
    const thighGeo = track(
      createMuscleLathe(
        [
          [0.115, -0.44],
          [0.175, -0.28],
          [0.188, -0.14],
          [0.145, 0.0],
        ],
        18,
        1.04,
        1.0,
      ),
    );
    const thigh = addShadow(new THREE.Mesh(thighGeo, dhotiBlueMat));
    hip.add(thigh);

    // Gold vertical outer seam embroidery stripe on thigh
    const stripe = addShadow(new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.36, 0.032)), goldSmoothMat));
    stripe.position.set(side * 0.168, -0.22, 0.04);
    hip.add(stripe);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'bhima_knee_l' : 'bhima_knee_r';
    knee.position.y = -0.42;
    hip.add(knee);

    // Lower leg billowing trouser cuff narrowing into golden shin band
    const calfWrap = addShadow(
      new THREE.Mesh(
        track(
          createMuscleLathe(
            [
              [0.095, -0.28],
              [0.132, -0.12],
              [0.118, 0.02],
            ],
            16,
          ),
        ),
        dhotiDeepMat,
      ),
    );
    knee.add(calfWrap);

    // Eroded gold shin guard collar + dark cuff wrap
    const shinGold = addShadow(
      new THREE.Mesh(track(new THREE.TorusGeometry(0.105, 0.024, 8, 20)), goldSmoothMat),
    );
    shinGold.rotation.x = Math.PI / 2;
    shinGold.position.y = -0.275;
    knee.add(shinGold);

    const ankleSkin = addShadow(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.068, 0.14, 14)), skinMat),
    );
    ankleSkin.position.y = -0.34;
    knee.add(ankleSkin);

    // Golden anklet
    const anklet = addShadow(
      new THREE.Mesh(track(new THREE.TorusGeometry(0.076, 0.014, 8, 16)), goldSmoothMat),
    );
    anklet.rotation.x = Math.PI / 2;
    anklet.position.y = -0.375;
    knee.add(anklet);

    // Grounded bare sculpted warrior foot (bottom sits flush at knee.y - 0.44 => y = 0!)
    const footBridge = addShadow(
      new THREE.Mesh(track(new THREE.BoxGeometry(0.132, 0.068, 0.25)), skinMat),
    );
    footBridge.position.set(0, -0.406, 0.065);
    knee.add(footBridge);

    // Sculpted subtle toes row
    for (let t = 0; t < 4; t += 1) {
      const tx = (t - 1.5) * 0.032 * -side;
      const toe = addShadow(
        new THREE.Mesh(track(new THREE.SphereGeometry(0.02, 8, 6)), skinMat),
      );
      toe.scale.set(0.85, 0.72, 1.35);
      toe.position.set(tx, -0.422, 0.195 - t * 0.008);
      knee.add(toe);
    }

    return {hip, knee};
  };

  const legL = buildLeg(-1);
  const legR = buildLeg(1);

  const dispose = () => {
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore
      }
    });
  };

  return {
    pelvis,
    torso,
    headGroup,
    headAnchor,
    shoulderL: armL.shoulder,
    elbowL: armL.elbow,
    shoulderR: armR.shoulder,
    elbowR: armR.elbow,
    handR: armR.handGroup,
    weaponTip,
    hipL: legL.hip,
    kneeL: legL.knee,
    hipR: legR.hip,
    kneeR: legR.knee,
    capeGroup,
    gadaGlowMat,
    restPelvisY,
    dispose,
  };
}
