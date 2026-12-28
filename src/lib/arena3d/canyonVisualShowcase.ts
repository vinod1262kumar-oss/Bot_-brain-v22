import * as THREE from 'three';
import {createRibbonTrail, type CombatTrailHandle} from '@/src/lib/arena3d/arenaVfxEngine';
import {createHeroErosionPbrMaterial, sampleErosion3D} from '@/src/lib/arena3d/proceduralErosionPbr';
import type {ArenaPerfProfile} from '@/src/lib/arena3d/perfConfig';

export interface CanyonVisualShowcaseHandle {
  group: THREE.Group;
  update: (dt: number, elapsedSec: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

interface JetFlightUnit {
  pivot: THREE.Group;
  tipLeftAnchor: THREE.Object3D;
  tipRightAnchor: THREE.Object3D;
  afterburnerL: THREE.Mesh;
  afterburnerR: THREE.Mesh;
  coreL: THREE.Mesh;
  coreR: THREE.Mesh;
  trailL: CombatTrailHandle;
  trailR: CombatTrailHandle;
  orbitA: number;
  orbitB: number;
  baseY: number;
  yAmp: number;
  speed: number;
  phase: number;
  freqY: number;
  prevPos: THREE.Vector3;
  prevDir: THREE.Vector3;
  curPos: THREE.Vector3;
  curDir: THREE.Vector3;
  bankSmoothed: number;
  trailSampleAccum: number;
  initialized: boolean;
}

/**
 * Computes the height of the carved wind-and-water eroded canyon terrain outside the coliseum wall.
 * Includes stratified sandstone benches and a deep meandering river channel cutting behind & around the rim.
 */
function sampleCanyonHeight(x: number, z: number): {height: number; riverMask: number} {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  // Carved winding river gorge sweeping from the NW canyon notch around the back (north) to the east
  const gorgeCenterR = 41.0 + Math.sin(angle * 2.0 + 0.6) * 7.5;
  const distToGorge = Math.abs(r - gorgeCenterR);
  const gorgeWidth = 9.8;
  const riverMask = THREE.MathUtils.clamp(1.0 - distToGorge / gorgeWidth, 0, 1);
  const riverCut = riverMask * riverMask * (3.0 - 2.0 * riverMask);

  // Outer canyon amphitheater walls rise steeply beyond the river channel
  const outerT = THREE.MathUtils.clamp((r - 36.0) / 56.0, 0, 1);
  const baseWall = Math.pow(outerT, 1.38) * 38.0;

  // Hydraulic gullies & wind-carved flutes driven by 3D erosion noise
  const ridgeNoise = sampleErosion3D(x * 0.045, 0.35, z * 0.045, 1.15, 73);
  const gullyNoise = Math.abs(sampleErosion3D(x * 0.085, 1.1, z * 0.085, 1.4, 211));
  const angularMesa =
    0.76 +
    0.24 * Math.sin(angle * 3.0 - 0.5) +
    0.16 * Math.cos(angle * 5.0 + 1.2) +
    0.12 * Math.sin(angle * 7.0 + 0.3);

  let h = (baseWall + ridgeNoise * 13.5 * outerT + gullyNoise * 5.8 * outerT) * angularMesa;

  // Terraced horizontal sedimentary sandstone strata carved by ancient wind & water
  if (h > 4.0) {
    const strataStep = 4.2;
    const band = Math.floor(h / strataStep);
    const frac = (h - band * strataStep) / strataStep;
    const terrace = (band + THREE.MathUtils.smoothstep(frac, 0.52, 0.96)) * strataStep;
    h = THREE.MathUtils.lerp(h, terrace, 0.44 * outerT);
  }

  // Keep the immediate coliseum floor foundation flat below the arena skirt
  const coliseumBlend = THREE.MathUtils.smoothstep(r, 25.0, 32.5);
  h *= coliseumBlend;

  // Carve the north-west canyon river channel deep below the river surface (y = -0.35)
  const lowerChannel = -2.4 * riverCut * THREE.MathUtils.smoothstep(r, 28.0, 34.0);
  const height = THREE.MathUtils.lerp(h + lowerChannel, -2.55, riverCut * 0.85);

  // Subtle scenic valley notch facing the front camera (-Z vista) so sky + river + waterfall frame cleanly
  const notchFactor = Math.exp(-Math.pow(((angle + Math.PI / 2 + Math.PI * 3) % (Math.PI * 2)) - Math.PI, 2) * 3.2);
  const adjustedHeight = height * (1.0 - notchFactor * 0.22 * THREE.MathUtils.smoothstep(r, 45.0, 75.0));

  return {height: adjustedHeight, riverMask: riverCut};
}

/**
 * Builds stratified wind-and-water eroded canyon terrain ring with vertex-color sandstone strata & cavity AO.
 */
function buildErodedCanyonGeometry(radialSegs: number, angularSegs: number): THREE.BufferGeometry {
  const innerR = 24.4;
  const outerR = 112.0;
  const vertCount = (radialSegs + 1) * (angularSegs + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const cSand = new THREE.Color('#D39A63');
  const cOchre = new THREE.Color('#B86D3E');
  const cIronRed = new THREE.Color('#8D422A');
  const cPaleCap = new THREE.Color('#E2BE89');
  const cWetBank = new THREE.Color('#4B463F');
  const cShadowBase = new THREE.Color('#5E3F2B');
  const tmpColor = new THREE.Color();

  for (let ir = 0; ir <= radialSegs; ir += 1) {
    const rt = ir / radialSegs;
    // Denser ring sampling near the river gorge and cliff front
    const r = innerR + (outerR - innerR) * Math.pow(rt, 1.18);
    for (let ia = 0; ia <= angularSegs; ia += 1) {
      const at = ia / angularSegs;
      const angle = at * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const {height, riverMask} = sampleCanyonHeight(x, z);

      const idx = ir * (angularSegs + 1) + ia;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = height;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = at * 18.0;
      uvs[idx * 2 + 1] = rt * 7.5;

      // Horizontal sedimentary strata banding tinted by erosion depth
      const strataWave = Math.sin(height * 0.62 + sampleErosion3D(x * 0.08, height * 0.05, z * 0.08, 1.0, 19) * 1.8);
      if (height < 1.2) {
        tmpColor.copy(cWetBank).lerp(cSand, THREE.MathUtils.clamp((height + 1.2) / 2.4, 0, 1));
      } else if (strataWave < -0.35) {
        tmpColor.copy(cIronRed);
      } else if (strataWave < 0.28) {
        tmpColor.copy(cOchre).lerp(cSand, (strataWave + 0.35) / 0.63);
      } else {
        tmpColor.copy(cSand).lerp(cPaleCap, (strataWave - 0.28) / 0.72);
      }

      // Darken carved riverbanks and deep crevices (cavity AO approximation)
      const ao = THREE.MathUtils.lerp(1.0, 0.56, riverMask * 0.85);
      tmpColor.lerp(cShadowBase, THREE.MathUtils.clamp((1.0 - rt) * 0.28, 0, 0.28));
      tmpColor.multiplyScalar(ao);

      colors[idx * 3] = tmpColor.r;
      colors[idx * 3 + 1] = tmpColor.g;
      colors[idx * 3 + 2] = tmpColor.b;
    }
  }

  for (let ir = 0; ir < radialSegs; ir += 1) {
    for (let ia = 0; ia < angularSegs; ia += 1) {
      const a = ir * (angularSegs + 1) + ia;
      const b = a + angularSegs + 1;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds sculpted vertical canyon monolith spires rising behind the coliseum rim so
 * eroded rock silhouettes are prominently framed behind the fighters from every angle.
 */
function buildErodedSpireGeometry(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 0.42, radius * 1.18, height, 18, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);
  const cLow = new THREE.Color('#6F4329');
  const cMid = new THREE.Color('#BC6F3E');
  const cTop = new THREE.Color('#E3BE88');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i += 1) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const yt = (vy + height * 0.5) / height;
    const n1 = sampleErosion3D(vx * 0.14, vy * 0.12, vz * 0.14, 1.35, seed);
    const strata = Math.sin(vy * 0.95 + n1 * 1.2) * 0.11;
    const taper = THREE.MathUtils.lerp(1.16, 0.72, Math.pow(yt, 1.5));
    const scaleXZ = Math.max(0.28, taper + n1 * 0.24 + strata);
    pos.setXYZ(i, vx * scaleXZ, vy + (yt > 0.94 ? n1 * 1.4 : 0), vz * scaleXZ);

    // Horizontal sandstone strata vertex shading
    if (yt < 0.35) {
      tmp.copy(cLow).lerp(cMid, yt / 0.35);
    } else {
      tmp.copy(cMid).lerp(cTop, (yt - 0.35) / 0.65);
    }
    const bandDark = 0.88 + 0.12 * Math.sin(vy * 1.6);
    tmp.multiplyScalar(bandDark);
    colArr[i * 3] = tmp.r;
    colArr[i * 3 + 1] = tmp.g;
    colArr[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single aerodynamic multi-part sculpted fighter jet / mythological sky-vimana
 * using LatheGeometry fuselage, ExtrudeGeometry swept delta wings, canards, twin canted tail fins,
 * glossy bubble canopy, metallic intake nacelles, and glowing emissive afterburners.
 * Zero boxy primitives!
 */
function buildSculptedFighterJet(
  hullMat: THREE.Material,
  goldTrimMat: THREE.Material,
  darkAlloyMat: THREE.Material,
  canopyMat: THREE.Material,
  flameMat: THREE.Material,
  coreMat: THREE.Material,
  track: <T extends {dispose: () => void}>(item: T) => T,
  maxTrailSegments: number,
  worldGroup: THREE.Group,
): JetFlightUnit {
  const pivot = new THREE.Group();
  pivot.name = 'canyon_fighter_jet';

  // Local jet coordinate space: nose points along +Z, wingspan along X, dorsal up along +Y
  // 1. Sleek Lathe fuselage & pointed nose cone
  const fuselageProfile = [
    new THREE.Vector2(0.0, 2.75), // needle nose tip
    new THREE.Vector2(0.11, 2.38),
    new THREE.Vector2(0.24, 1.8),
    new THREE.Vector2(0.36, 1.0),
    new THREE.Vector2(0.41, 0.2),
    new THREE.Vector2(0.42, -0.7),
    new THREE.Vector2(0.38, -1.65),
    new THREE.Vector2(0.31, -2.18), // engine tail fairing
    new THREE.Vector2(0.0, -2.22),
  ];
  const fuselageGeo = track(new THREE.LatheGeometry(fuselageProfile, 16));
  fuselageGeo.rotateX(Math.PI / 2);
  fuselageGeo.scale(1.12, 0.72, 1.0); // Sleek wide-body flattened profile
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  pivot.add(fuselage);

  // Golden spearhead nose trim ring
  const noseBandGeo = track(new THREE.TorusGeometry(0.22, 0.025, 8, 20));
  const noseBand = new THREE.Mesh(noseBandGeo, goldTrimMat);
  noseBand.position.set(0, 0, 1.66);
  noseBand.scale.set(1.1, 0.78, 1);
  pivot.add(noseBand);

  // 2. Sculpted glossy fighter bubble canopy
  const canopyGeo = track(new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56));
  canopyGeo.scale(0.84, 0.92, 2.85);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.22, 0.95);
  pivot.add(canopy);

  // 3. Swept delta main wings (extruded with beveled aerodynamic airfoil edges)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.28, 0.92);
  wingShape.lineTo(2.45, -1.02);
  wingShape.lineTo(2.38, -1.52);
  wingShape.lineTo(0.32, -1.68);
  wingShape.closePath();

  const wingExtrudeGeo = track(
    new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.045,
      bevelSegments: 2,
    }),
  );
  wingExtrudeGeo.rotateX(Math.PI / 2);

  const wingRight = new THREE.Mesh(wingExtrudeGeo, hullMat);
  wingRight.position.set(0, 0.02, 0.05);
  const wingLeft = new THREE.Mesh(wingExtrudeGeo, hullMat);
  wingLeft.scale.x = -1;
  wingLeft.position.set(0, 0.02, 0.05);
  pivot.add(wingRight, wingLeft);

  // Gold leading-edge royal trim stripes on both swept wings
  const trimGeo = track(new THREE.CylinderGeometry(0.024, 0.018, 2.82, 8));
  trimGeo.rotateZ(Math.PI / 2);
  const trimR = new THREE.Mesh(trimGeo, goldTrimMat);
  trimR.position.set(1.36, 0.04, -0.02);
  trimR.rotation.y = 0.72;
  const trimL = trimR.clone();
  trimL.position.x = -1.36;
  trimL.rotation.y = -0.72;
  pivot.add(trimR, trimL);

  // 4. Forward swept canards
  const canardShape = new THREE.Shape();
  canardShape.moveTo(0.24, 1.56);
  canardShape.lineTo(0.96, 1.05);
  canardShape.lineTo(0.92, 0.84);
  canardShape.lineTo(0.26, 1.02);
  canardShape.closePath();
  const canardGeo = track(
    new THREE.ExtrudeGeometry(canardShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.02,
      bevelSegments: 1,
    }),
  );
  canardGeo.rotateX(Math.PI / 2);
  const canardR = new THREE.Mesh(canardGeo, goldTrimMat);
  canardR.position.set(0, 0.04, 0);
  const canardL = new THREE.Mesh(canardGeo, goldTrimMat);
  canardL.scale.x = -1;
  canardL.position.set(0, 0.04, 0);
  pivot.add(canardR, canardL);

  // 5. Twin canted vertical tail stabilizers
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-0.98, 0);
  finShape.lineTo(-1.38, 0.92);
  finShape.lineTo(-1.02, 0.98);
  finShape.lineTo(-0.18, 0.14);
  finShape.closePath();
  const finGeo = track(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.018,
      bevelSegments: 1,
    }),
  );
  finGeo.rotateY(Math.PI / 2);
  const finR = new THREE.Mesh(finGeo, hullMat);
  finR.position.set(0.32, 0.14, -0.82);
  finR.rotation.z = -0.34;
  const finL = new THREE.Mesh(finGeo, hullMat);
  finL.position.set(-0.36, 0.14, -0.82);
  finL.rotation.z = 0.34;
  pivot.add(finR, finL);

  // 6. Twin metallic engine nacelles & titanium exhaust nozzles
  const nacelleGeo = track(new THREE.CylinderGeometry(0.18, 0.21, 1.95, 14));
  nacelleGeo.rotateX(Math.PI / 2);
  const nozzleGeo = track(new THREE.CylinderGeometry(0.19, 0.15, 0.44, 14, 1, true));
  nozzleGeo.rotateX(Math.PI / 2);

  const nacelleL = new THREE.Mesh(nacelleGeo, darkAlloyMat);
  nacelleL.position.set(-0.24, -0.05, -1.16);
  const nacelleR = new THREE.Mesh(nacelleGeo, darkAlloyMat);
  nacelleR.position.set(0.24, -0.05, -1.16);

  const nozzleL = new THREE.Mesh(nozzleGeo, darkAlloyMat);
  nozzleL.position.set(-0.24, -0.05, -2.14);
  const nozzleR = new THREE.Mesh(nozzleGeo, darkAlloyMat);
  nozzleR.position.set(0.24, -0.05, -2.14);
  pivot.add(nacelleL, nacelleR, nozzleL, nozzleR);

  // 7. Emissive burning jet engine cores + layered afterburner cones
  const coreGeo = track(new THREE.SphereGeometry(0.135, 12, 10));
  coreGeo.scale(0.95, 0.95, 2.2);
  const coreL = new THREE.Mesh(coreGeo, coreMat);
  coreL.position.set(-0.24, -0.05, -2.26);
  const coreR = new THREE.Mesh(coreGeo, coreMat);
  coreR.position.set(0.24, -0.05, -2.26);

  const burnerGeo = track(new THREE.ConeGeometry(0.165, 2.45, 12, 1, true));
  burnerGeo.rotateX(-Math.PI / 2); // Tip points backward along -Z
  burnerGeo.translate(0, 0, -1.22);
  const afterburnerL = new THREE.Mesh(burnerGeo, flameMat);
  afterburnerL.position.set(-0.24, -0.05, -2.18);
  const afterburnerR = new THREE.Mesh(burnerGeo, flameMat);
  afterburnerR.position.set(0.24, -0.05, -2.18);
  pivot.add(coreL, coreR, afterburnerL, afterburnerR);

  // 8. Wingtip anchors for crisp white condensation vapor trails
  const tipLeftAnchor = new THREE.Object3D();
  tipLeftAnchor.position.set(-2.42, 0.03, -1.35);
  const tipRightAnchor = new THREE.Object3D();
  tipRightAnchor.position.set(2.42, 0.03, -1.35);
  pivot.add(tipLeftAnchor, tipRightAnchor);

  const trailL = createRibbonTrail(maxTrailSegments, '#F8FAFC', 0.62);
  const trailR = createRibbonTrail(maxTrailSegments, '#F8FAFC', 0.62);
  worldGroup.add(trailL.mesh, trailR.mesh);

  // Slight dramatic aerospace scale so jets read crisply flying over the coliseum
  pivot.scale.setScalar(1.35);
  worldGroup.add(pivot);

  return {
    pivot,
    tipLeftAnchor,
    tipRightAnchor,
    afterburnerL,
    afterburnerR,
    coreL,
    coreR,
    trailL,
    trailR,
    orbitA: 42,
    orbitB: 30,
    baseY: 22,
    yAmp: 3.5,
    speed: 0.48,
    phase: 0,
    freqY: 2.0,
    prevPos: new THREE.Vector3(),
    prevDir: new THREE.Vector3(0, 0, 1),
    curPos: new THREE.Vector3(),
    curDir: new THREE.Vector3(0, 0, 1),
    bankSmoothed: 0,
    trailSampleAccum: 0,
    initialized: false,
  };
}

/**
 * Builds the complete exterior canyon visual showcase surrounding the Bot_ brain coliseum:
 * - Stratified wind- and water-carved canyon cliffs & monolith spires (Erosion + Procedural Modeling)
 * - Moving reflective canyon river + cliffside waterfall (Water Simulation)
 * - 3 soaring sculpted metallic fighter jets with burning engine fire (PBR Metals + Emissive Light)
 * - Dynamic white wingtip condensation vapor trails on hard banking turns (Vapor Trails)
 */
export function createCanyonVisualShowcase(perf: ArenaPerfProfile): CanyonVisualShowcaseHandle {
  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  group.name = 'arena_canyon_showcase';

  // --- 1. Wind- & Water-Carved Stratified Canyon Rim ---
  const radialSegs = perf.isSoftwareGl || perf.isMobileViewport ? 22 : 34;
  const angularSegs = perf.isSoftwareGl || perf.isMobileViewport ? 48 : 76;
  const canyonGeo = track(buildErodedCanyonGeometry(radialSegs, angularSegs));
  const canyonMat = track(
    createHeroErosionPbrMaterial('stone', '#FFFFFF', {
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.03,
      envMapIntensity: 0.65,
    }),
  );
  const canyonMesh = new THREE.Mesh(canyonGeo, canyonMat);
  canyonMesh.name = 'eroded_canyon_terrain';
  canyonMesh.receiveShadow = perf.shadowsEnabled;
  group.add(canyonMesh);

  // Monumental sculpted sandstone spires framing the horizon behind the arena
  const spireConfigs = [
    {x: -36, z: -48, r: 9.5, h: 36, seed: 101},
    {x: 0, z: -56, r: 12.2, h: 42, seed: 207},
    {x: 34, z: -46, r: 9.0, h: 33, seed: 313},
    {x: -52, z: -12, r: 10.5, h: 34, seed: 419},
    {x: 52, z: -10, r: 10.8, h: 36, seed: 521},
    {x: -44, z: 36, r: 9.4, h: 30, seed: 631},
    {x: 44, z: 38, r: 9.2, h: 32, seed: 739},
  ];
  const spireMat = track(
    createHeroErosionPbrMaterial('stone', '#FFFFFF', {
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.04,
      envMapIntensity: 0.72,
    }),
  );
  spireConfigs.forEach((sc, idx) => {
    const spireGeo = track(buildErodedSpireGeometry(sc.r, sc.h, sc.seed));
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.set(sc.x, sc.h * 0.42 - 4.0, sc.z);
    spire.rotation.y = idx * 1.1;
    group.add(spire);
  });

  // --- 2. Moving Reflective Canyon River & Waterfall (Water Simulation Shader) ---
  const riverUniforms = {
    uTime: {value: 0},
    uSunDir: {value: new THREE.Vector3(18, 28, 16).normalize()},
  };
  const riverMat = track(
    new THREE.ShaderMaterial({
      uniforms: riverUniforms,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.x * 0.24 + uTime * 2.1) * 0.09 + cos(p.z * 0.29 - uTime * 1.7) * 0.08;
          p.y += wave;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }

        void main() {
          float ang = atan(vWorldPos.z, vWorldPos.x);
          float rad = length(vWorldPos.xz);
          vec2 flowA = vec2(ang * 22.0 - uTime * 1.65, rad * 0.55 + uTime * 0.18);
          vec2 flowB = vec2(ang * 36.0 - uTime * 2.25, rad * 0.85 - uTime * 0.25);

          float h0 = vnoise(flowA) * 0.6 + vnoise(flowB) * 0.4;
          float hx = vnoise(flowA + vec2(0.28, 0.0)) * 0.6 + vnoise(flowB + vec2(0.28, 0.0)) * 0.4;
          float hz = vnoise(flowA + vec2(0.0, 0.28)) * 0.6 + vnoise(flowB + vec2(0.0, 0.28)) * 0.4;
          vec3 N = normalize(vec3((h0 - hx) * 2.4, 1.0, (h0 - hz) * 2.4));

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 R = reflect(-V, N);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

          // Mirror sky azure + warm sunlit canyon rock bands across the ripples
          vec3 skyRefl = mix(vec3(0.95, 0.82, 0.62), vec3(0.45, 0.72, 0.96), clamp(R.y * 1.6, 0.0, 1.0));
          vec3 rockRefl = mix(vec3(0.54, 0.28, 0.16), vec3(0.84, 0.58, 0.34), smoothstep(0.0, 0.5, h0));
          vec3 envRefl = mix(rockRefl, skyRefl, clamp(0.48 + 0.52 * sin(ang * 2.0 + R.x * 2.0), 0.0, 1.0));

          vec3 deepWater = vec3(0.05, 0.25, 0.31);
          vec3 shallowWater = vec3(0.14, 0.48, 0.50);
          vec3 baseCol = mix(deepWater, shallowWater, smoothstep(0.25, 0.85, h0));

          vec3 col = mix(baseCol, envRefl, clamp(0.32 + fresnel * 0.68, 0.0, 0.92));

          // Sun specular sparkle glints
          float spec = pow(max(dot(R, uSunDir), 0.0), 86.0);
          col += vec3(1.0, 0.92, 0.72) * spec * 1.45;

          // Subtle flowing white rapids & riverbank foam
          float riverCenter = 41.0 + sin(ang * 2.0 + 0.6) * 7.5;
          float bankDist = abs(rad - riverCenter);
          float bankFoam = smoothstep(5.4, 8.6, bankDist) * smoothstep(0.35, 0.75, h0);
          float rapidFoam = smoothstep(0.76, 0.93, h0) * 0.42;
          col = mix(col, vec3(0.95, 0.97, 0.98), clamp(bankFoam * 0.65 + rapidFoam, 0.0, 0.78));

          gl_FragColor = vec4(col, 0.93);
        }
      `,
      transparent: true,
    }),
  );
  const riverGeo = track(new THREE.RingGeometry(28.0, 56.0, 72, 6));
  riverGeo.rotateX(-Math.PI / 2);
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.name = 'canyon_reflective_river';
  riverMesh.position.y = -0.35;
  group.add(riverMesh);

  // Towering sunlit waterfall cascading down the north canyon cliff into the river
  const waterfallUniforms = {
    uTime: {value: 0},
  };
  const waterfallMat = track(
    new THREE.ShaderMaterial({
      uniforms: waterfallUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float streamA = sin(vUv.x * 28.0 + sin(vUv.y * 12.0 + uTime * 6.0) * 0.6);
          float streamB = cos(vUv.x * 46.0 - vUv.y * 16.0 - uTime * 9.5);
          float streak = smoothstep(-0.2, 0.85, streamA * 0.55 + streamB * 0.45);
          float edge = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float topFade = smoothstep(1.0, 0.88, vUv.y);
          float splash = smoothstep(0.32, 0.0, vUv.y);
          vec3 col = mix(vec3(0.34, 0.68, 0.78), vec3(0.96, 0.98, 1.0), clamp(streak * 0.7 + splash * 0.85, 0.0, 1.0));
          float alpha = edge * topFade * (0.48 + streak * 0.35 + splash * 0.2);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const waterfallGeo = track(new THREE.PlaneGeometry(7.2, 26.0, 1, 8));
  const waterfallMesh = new THREE.Mesh(waterfallGeo, waterfallMat);
  waterfallMesh.name = 'canyon_waterfall';
  waterfallMesh.position.set(-1.5, 11.8, -46.8);
  waterfallMesh.rotation.x = 0.14;
  group.add(waterfallMesh);

  // --- 3. Sculpted Metallic Fighter Jets (Procedural Modeling + PBR Metal + Emissive Engines + Vapor Trails) ---
  const jetHullMat = track(
    createHeroErosionPbrMaterial('iron', '#C2CCD8', {
      metalness: 0.96,
      roughness: 0.42,
      anisotropy: 0.78,
      clearcoat: 0.36,
      clearcoatRoughness: 0.18,
      envMapIntensity: 2.05,
    }),
  );
  const jetGoldTrimMat = track(
    createHeroErosionPbrMaterial('gold', '#E3AF4F', {
      metalness: 0.96,
      roughness: 0.34,
      envMapIntensity: 1.9,
    }),
  );
  const jetDarkAlloyMat = track(
    createHeroErosionPbrMaterial('bronze', '#4E5157', {
      metalness: 0.94,
      roughness: 0.48,
      envMapIntensity: 1.5,
    }),
  );
  const jetCanopyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#102438',
      metalness: 0.15,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.55,
      envMapIntensity: 2.2,
    }),
  );
  const jetFlameMat = track(
    new THREE.MeshBasicMaterial({
      color: '#FF7E1D',
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const jetCoreMat = track(
    new THREE.MeshBasicMaterial({
      color: '#FFF6CF',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const jetCount = perf.isSoftwareGl || perf.isMobileViewport ? 2 : 3;
  const maxTrailSegs = perf.isSoftwareGl || perf.isMobileViewport ? 14 : 24;
  const jetConfigs = [
    {orbitA: 36, orbitB: 28, baseY: 18.8, yAmp: 3.4, speed: 0.56, phase: 0.3, freqY: 2.0},
    {orbitA: 42, orbitB: 32, baseY: 23.2, yAmp: 4.1, speed: -0.46, phase: 2.4, freqY: 3.0},
    {orbitA: 30, orbitB: 24, baseY: 26.5, yAmp: 2.8, speed: 0.62, phase: 4.4, freqY: 2.0},
  ];

  const jets: JetFlightUnit[] = [];
  for (let i = 0; i < jetCount; i += 1) {
    const unit = buildSculptedFighterJet(
      jetHullMat,
      jetGoldTrimMat,
      jetDarkAlloyMat,
      jetCanopyMat,
      jetFlameMat,
      jetCoreMat,
      track,
      maxTrailSegs,
      group,
    );
    const cfg = jetConfigs[i % jetConfigs.length];
    unit.orbitA = cfg.orbitA;
    unit.orbitB = cfg.orbitB;
    unit.baseY = cfg.baseY;
    unit.yAmp = cfg.yAmp;
    unit.speed = cfg.speed;
    unit.phase = cfg.phase;
    unit.freqY = cfg.freqY;
    jets.push(unit);
  }

  // Reusable zero-GC scratch math objects
  const lookMat = new THREE.Matrix4();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tipWorldL = new THREE.Vector3();
  const tipWorldR = new THREE.Vector3();
  const wingWidthVec = new THREE.Vector3();
  const crossVec = new THREE.Vector3();

  const sampleJetPos = (unit: JetFlightUnit, t: number, out: THREE.Vector3) => {
    const a = unit.phase + t * unit.speed;
    // Dynamic figure-8 swooping canyon flight path so jets constantly bank hard across the sky
    out.set(
      Math.sin(a) * unit.orbitA,
      unit.baseY + Math.sin(a * unit.freqY) * unit.yAmp,
      Math.cos(a * 0.5) * unit.orbitB * 0.45 - Math.abs(Math.sin(a)) * 18.0 - 4.0,
    );
  };

  const update = (dt: number, elapsedSec: number, _cameraPos: THREE.Vector3) => {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);

    riverUniforms.uTime.value = elapsedSec;
    waterfallUniforms.uTime.value = elapsedSec;

    // Pulse burning engine fire glow slightly across all jets
    const flicker = 0.85 + Math.sin(elapsedSec * 36.0) * 0.15;

    for (let i = 0; i < jets.length; i += 1) {
      const unit = jets[i];
      sampleJetPos(unit, elapsedSec, unit.curPos);
      sampleJetPos(unit, elapsedSec + 0.06, unit.prevPos);
      unit.curDir.subVectors(unit.prevPos, unit.curPos).normalize();

      if (!unit.initialized) {
        unit.prevDir.copy(unit.curDir);
        unit.initialized = true;
      }

      // Compute lateral turn curvature to drive realistic aerodynamic banking angle
      crossVec.crossVectors(unit.prevDir, unit.curDir);
      const turnRate = safeDt > 0.0001 ? crossVec.y / safeDt : 0;
      const targetBank = THREE.MathUtils.clamp(-turnRate * 0.65, -0.95, 0.95);
      unit.bankSmoothed = THREE.MathUtils.damp(unit.bankSmoothed, targetBank, 5.5, safeDt);
      unit.prevDir.copy(unit.curDir);

      unit.pivot.position.copy(unit.curPos);
      lookMat.lookAt(unit.curPos, unit.prevPos, upVec);
      unit.pivot.quaternion.setFromRotationMatrix(lookMat);
      // Rotate Y by PI so +Z nose faces forward along travel direction, then roll into the turn
      unit.pivot.rotateY(Math.PI);
      unit.pivot.rotateZ(unit.bankSmoothed);

      // Thruster afterburner length surges during hard turns
      const bankIntensity = Math.min(1, Math.abs(unit.bankSmoothed) / 0.55);
      const burnScaleZ = (0.95 + bankIntensity * 0.85) * flicker;
      unit.afterburnerL.scale.set(0.95 + bankIntensity * 0.25, 0.95 + bankIntensity * 0.25, burnScaleZ);
      unit.afterburnerR.scale.set(0.95 + bankIntensity * 0.25, 0.95 + bankIntensity * 0.25, burnScaleZ);
      unit.coreL.scale.setScalar(0.92 + bankIntensity * 0.28 * flicker);
      unit.coreR.scale.setScalar(0.92 + bankIntensity * 0.28 * flicker);

      // Pull crisp white wingtip vapor trails during turns & high speed
      unit.trailSampleAccum += safeDt;
      if (unit.trailSampleAccum >= 0.025) {
        unit.trailSampleAccum = 0;
        unit.pivot.updateMatrixWorld(true);
        unit.tipLeftAnchor.getWorldPosition(tipWorldL);
        unit.tipRightAnchor.getWorldPosition(tipWorldR);
        wingWidthVec.set(0, 0.08 + bankIntensity * 0.18, 0);
        unit.trailL.setColor('#F8FAFC', 0.26 + bankIntensity * 0.58);
        unit.trailR.setColor('#F8FAFC', 0.26 + bankIntensity * 0.58);
        unit.trailL.pushSample(tipWorldL, wingWidthVec);
        unit.trailR.pushSample(tipWorldR, wingWidthVec);
      }
      unit.trailL.update(safeDt, true);
      unit.trailR.update(safeDt, true);
    }
  };

  const dispose = () => {
    for (let i = 0; i < jets.length; i += 1) {
      jets[i].trailL.dispose();
      jets[i].trailR.dispose();
    }
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resource
      }
    });
  };

  return {group, update, dispose};
}
