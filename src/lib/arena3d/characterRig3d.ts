import * as THREE from 'three';
import type {ArenaAbilitySlot} from '@/src/lib/types';
import {
  disposeClonedGlbInstance,
  getEffectiveHeroGlbConfig,
  getGlbFailure,
  hasEmbeddedWeaponNode,
  instantiateClonedGlbCharacter,
  isGlbCached,
  isRequiredGlbHero,
  preloadCharacterGlb,
  retryCharacterGlb,
  type AnimSourceKind,
  type CachedGlbEntry,
  type WeaponSocketConfig,
} from './glbLoader';
import {
  BHIMA_PROCEDURAL_CLIP_SPECS,
  buildProceduralMixamoClips,
  createBhimaSuperpowerVfx,
  type SuperpowerVfxHandle,
} from './bhimaProceduralAnim';
import {buildSculptedBhimaHero, type SculptedBhimaJoints} from './bhimaHeroMesh';
import {
  applyProceduralErosionToGeometry,
  createHeroErosionPbrMaterial,
} from './proceduralErosionPbr';
import {
  SHRI_RAM_CLIP_SPECS,
  attachShriRamBowAndArrowController,
  buildShriRamMixamoOverrideClips,
  createShriRamSuperpowerVfx,
  type ShriRamBowControllerHandle,
  type ShriRamSuperpowerMode,
  type ShriRamSuperpowerVfxHandle,
} from './shriRamProceduralAnim';
import {SHARED_DEFEAT_DURATION_SEC} from './sharedDefeatAnim';
import {createCharacterDefeatVfx, type CharacterDefeatVfxHandle} from './defeatVfx';

export type CharacterAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'intro'
  | 'bow_aim'
  | 'attack_basic'
  | 'attack_super'
  | 'superpower_1'
  | 'superpower_2'
  | 'superpower_3'
  | 'jump'
  | 'landing'
  | 'defend'
  | 'hit'
  | 'victory'
  | 'defeat';

export interface HeroAppearanceSpec {
  skinHex: string;
  armorPrimaryHex: string;
  armorSecondaryHex: string;
  dhotiHex: string;
  capeHex: string;
  hairHex: string;
  tilakStyle: 'vaishnava' | 'bindi' | 'tripundra' | 'warrior' | 'none';
  weaponKind: 'bow' | 'gada' | 'chakra' | 'sword' | 'trident' | 'axe' | 'construct';
  scaleFactor: number;
  chestBreadth?: number;
  hasTripleCrown?: boolean;
  hasPeacockCrest?: boolean;
  hasBeard?: boolean;
  hasMustache?: boolean;
  hasTail?: boolean;
  hasHorns?: boolean;
  hasTopknot?: boolean;
  hasFlute?: boolean;
  hasKavachArmor?: boolean;
  hasWings?: boolean;
}

const HERO_APPEARANCES: Record<string, HeroAppearanceSpec> = {
  'shri-ram': {
    skinHex: '#E8B182',
    armorPrimaryHex: '#EA580C',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#F59E0B',
    capeHex: '#EA580C',
    hairHex: '#1C1512',
    tilakStyle: 'vaishnava',
    weaponKind: 'bow',
    scaleFactor: 1.01,
    hasTopknot: true,
  },
  'shri-krishna': {
    skinHex: '#3B82F6',
    armorPrimaryHex: '#1D4ED8',
    armorSecondaryHex: '#FACC15',
    dhotiHex: '#F59E0B',
    capeHex: '#2563EB',
    hairHex: '#0F172A',
    tilakStyle: 'vaishnava',
    weaponKind: 'chakra',
    scaleFactor: 0.99,
    hasPeacockCrest: true,
    hasFlute: true,
  },
  hanuman: {
    skinHex: '#DF925E',
    armorPrimaryHex: '#DC2626',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#B91C1C',
    capeHex: '#EA580C',
    hairHex: '#291810',
    tilakStyle: 'bindi',
    weaponKind: 'gada',
    scaleFactor: 1.06,
    chestBreadth: 1.12,
    hasTail: true,
  },
  lakshmana: {
    skinHex: '#EBB88C',
    armorPrimaryHex: '#059669',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#EAB308',
    capeHex: '#047857',
    hairHex: '#1C1512',
    tilakStyle: 'vaishnava',
    weaponKind: 'bow',
    scaleFactor: 0.98,
    hasTopknot: true,
  },
  arjuna: {
    skinHex: '#E7AF7E',
    armorPrimaryHex: '#F8FAFC',
    armorSecondaryHex: '#38BDF8',
    dhotiHex: '#1E40AF',
    capeHex: '#2563EB',
    hairHex: '#171717',
    tilakStyle: 'warrior',
    weaponKind: 'bow',
    scaleFactor: 1.01,
  },
  bhima: {
    skinHex: '#DEA170',
    armorPrimaryHex: '#1E3A8A',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#1D4ED8',
    capeHex: '#1E3A8A',
    hairHex: '#171717',
    tilakStyle: 'warrior',
    weaponKind: 'gada',
    scaleFactor: 1.14,
    chestBreadth: 1.24,
    hasBeard: true,
    hasMustache: true,
    hasTopknot: true,
  },
  karna: {
    skinHex: '#E3A876',
    armorPrimaryHex: '#F59E0B',
    armorSecondaryHex: '#DC2626',
    dhotiHex: '#991B1B',
    capeHex: '#B91C1C',
    hairHex: '#1C1512',
    tilakStyle: 'bindi',
    weaponKind: 'bow',
    scaleFactor: 1.03,
    hasKavachArmor: true,
  },
  bhishma: {
    skinHex: '#E8BEA0',
    armorPrimaryHex: '#CBD5E1',
    armorSecondaryHex: '#38BDF8',
    dhotiHex: '#E2E8F0',
    capeHex: '#F1F5F9',
    hairHex: '#F1F5F9',
    tilakStyle: 'tripundra',
    weaponKind: 'bow',
    scaleFactor: 1.05,
    chestBreadth: 1.08,
    hasBeard: true,
    hasMustache: true,
  },
  ghatotkacha: {
    skinHex: '#8474A1',
    armorPrimaryHex: '#6D28D9',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#5B21B6',
    capeHex: '#4C1D95',
    hairHex: '#111827',
    tilakStyle: 'tripundra',
    weaponKind: 'gada',
    scaleFactor: 1.17,
    chestBreadth: 1.25,
    hasHorns: false,
    hasBeard: true,
    hasMustache: true,
    hasTopknot: true,
  },
  ravana: {
    skinHex: '#C78A5B',
    armorPrimaryHex: '#7F1D1D',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#991B1B',
    capeHex: '#450A0A',
    hairHex: '#0F0E0E',
    tilakStyle: 'tripundra',
    weaponKind: 'sword',
    scaleFactor: 1.09,
    chestBreadth: 1.14,
    hasTripleCrown: true,
    hasMustache: true,
  },
  // Expanded 10-Hero Roster (present & upcoming mythological warriors)
  duryodhana: {
    skinHex: '#D89A68',
    armorPrimaryHex: '#7C2D12',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#991B1B',
    capeHex: '#7F1D1D',
    hairHex: '#181412',
    tilakStyle: 'warrior',
    weaponKind: 'gada',
    scaleFactor: 1.09,
    chestBreadth: 1.18,
    hasMustache: true,
    hasKavachArmor: true,
  },
  yudhishthira: {
    skinHex: '#E5B486',
    armorPrimaryHex: '#0284C7',
    armorSecondaryHex: '#FACC15',
    dhotiHex: '#0369A1',
    capeHex: '#0C4A6E',
    hairHex: '#1C1917',
    tilakStyle: 'vaishnava',
    weaponKind: 'trident',
    scaleFactor: 1.02,
    hasMustache: true,
    hasTopknot: true,
  },
  indrajit: {
    skinHex: '#C58A62',
    armorPrimaryHex: '#581C87',
    armorSecondaryHex: '#C084FC',
    dhotiHex: '#4C1D95',
    capeHex: '#2E1065',
    hairHex: '#0F0E13',
    tilakStyle: 'tripundra',
    weaponKind: 'bow',
    scaleFactor: 1.05,
    chestBreadth: 1.08,
    hasMustache: true,
  },
  sugriva: {
    skinHex: '#CF844E',
    armorPrimaryHex: '#D97706',
    armorSecondaryHex: '#FBBF24',
    dhotiHex: '#B45309',
    capeHex: '#92400E',
    hairHex: '#2A1810',
    tilakStyle: 'bindi',
    weaponKind: 'gada',
    scaleFactor: 1.04,
    chestBreadth: 1.12,
    hasTail: true,
  },
  angada: {
    skinHex: '#C98350',
    armorPrimaryHex: '#B45309',
    armorSecondaryHex: '#F59E0B',
    dhotiHex: '#78350F',
    capeHex: '#92400E',
    hairHex: '#24140D',
    tilakStyle: 'warrior',
    weaponKind: 'gada',
    scaleFactor: 1.0,
    chestBreadth: 1.06,
    hasTail: true,
  },
  parashurama: {
    skinHex: '#DEB082',
    armorPrimaryHex: '#047857',
    armorSecondaryHex: '#34D399',
    dhotiHex: '#EA580C',
    capeHex: '#064E3B',
    hairHex: '#1C1917',
    tilakStyle: 'tripundra',
    weaponKind: 'axe',
    scaleFactor: 1.06,
    chestBreadth: 1.14,
    hasBeard: true,
    hasMustache: true,
    hasTopknot: true,
  },
  dronacharya: {
    skinHex: '#E6BC98',
    armorPrimaryHex: '#92400E',
    armorSecondaryHex: '#FBBF24',
    dhotiHex: '#F59E0B',
    capeHex: '#78350F',
    hairHex: '#E2E8F0',
    tilakStyle: 'tripundra',
    weaponKind: 'bow',
    scaleFactor: 1.01,
    hasBeard: true,
    hasMustache: true,
    hasTopknot: true,
  },
  kumbhakarna: {
    skinHex: '#9A6E58',
    armorPrimaryHex: '#7F1D1D',
    armorSecondaryHex: '#F97316',
    dhotiHex: '#450A0A',
    capeHex: '#7C2D12',
    hairHex: '#111827',
    tilakStyle: 'tripundra',
    weaponKind: 'gada',
    scaleFactor: 1.24,
    chestBreadth: 1.32,
    hasBeard: true,
    hasMustache: true,
    hasHorns: true,
  },
  jatayu: {
    skinHex: '#C47D4A',
    armorPrimaryHex: '#C2410C',
    armorSecondaryHex: '#FDBA74',
    dhotiHex: '#9A3412',
    capeHex: '#7C2D12',
    hairHex: '#78350F',
    tilakStyle: 'warrior',
    weaponKind: 'sword',
    scaleFactor: 1.03,
    chestBreadth: 1.08,
    hasWings: true,
  },
  vibhishana: {
    skinHex: '#D59C70',
    armorPrimaryHex: '#0369A1',
    armorSecondaryHex: '#38BDF8',
    dhotiHex: '#075985',
    capeHex: '#0C4A6E',
    hairHex: '#18181B',
    tilakStyle: 'vaishnava',
    weaponKind: 'sword',
    scaleFactor: 1.02,
    hasMustache: true,
  },
  // AI Guardian Constructs
  'ai-vedic-automaton': {
    skinHex: '#C08A54',
    armorPrimaryHex: '#0EA5E9',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#0369A1',
    capeHex: '#0C4A6E',
    hairHex: '#1E293B',
    tilakStyle: 'warrior',
    weaponKind: 'construct',
    scaleFactor: 0.80,
  },
  'ai-tarka-sentinel': {
    skinHex: '#94A3B8',
    armorPrimaryHex: '#7E22CE',
    armorSecondaryHex: '#C084FC',
    dhotiHex: '#581C87',
    capeHex: '#3B0764',
    hairHex: '#1E1B4B',
    tilakStyle: 'tripundra',
    weaponKind: 'trident',
    scaleFactor: 1.04,
  },
  'ai-astra-mirror': {
    skinHex: '#D4A857',
    armorPrimaryHex: '#D97706',
    armorSecondaryHex: '#FEF08A',
    dhotiHex: '#B45309',
    capeHex: '#78350F',
    hairHex: '#1C1917',
    tilakStyle: 'bindi',
    weaponKind: 'sword',
    scaleFactor: 1.06,
  },
  'ai-chakravyuha-warden': {
    skinHex: '#64748B',
    armorPrimaryHex: '#B91C1C',
    armorSecondaryHex: '#F5C451',
    dhotiHex: '#7F1D1D',
    capeHex: '#450A0A',
    hairHex: '#0F172A',
    tilakStyle: 'warrior',
    weaponKind: 'gada',
    scaleFactor: 1.14,
    chestBreadth: 1.16,
  },
};

/**
 * Generates a high-clarity procedural 256x256 character face texture (eyes, brows, tilak, gentle mouth)
 * mapped cleanly onto the front (+Z) hemisphere of the 3D head mesh.
 */
function createHeroFaceTexture(spec: HeroAppearanceSpec): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base skin fill
  ctx.fillStyle = spec.skinHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle cheek shading
  ctx.fillStyle = 'rgba(130, 50, 20, 0.12)';
  ctx.beginPath();
  ctx.ellipse(w * 0.41, h * 0.56, 13, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.59, h * 0.56, 13, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  const cx = w * 0.5;

  // Forehead Sacred Tilak
  if (spec.tilakStyle === 'vaishnava') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - 7, h * 0.25);
    ctx.lineTo(cx - 5, h * 0.38);
    ctx.lineTo(cx + 5, h * 0.38);
    ctx.lineTo(cx + 7, h * 0.25);
    ctx.stroke();
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(cx - 2, h * 0.27, 4, 17);
  } else if (spec.tilakStyle === 'tripundra') {
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(cx - 14, h * 0.29, 28, 3);
    ctx.fillRect(cx - 12, h * 0.34, 24, 3);
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(cx, h * 0.36, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.tilakStyle === 'bindi' || spec.tilakStyle === 'warrior') {
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.ellipse(cx, h * 0.33, 3.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive Eyes + Brows (positioned centered around u=0.5, v=0.48)
  const drawEye = (ex: number, flip: number) => {
    // Sclera
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(ex, h * 0.47, 10, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    // Iris
    ctx.fillStyle = '#1E1B18';
    ctx.beginPath();
    ctx.arc(ex, h * 0.47, 4.5, 0, Math.PI * 2);
    ctx.fill();
    // Specular glint
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + 1.5, h * 0.455, 1.7, 0, Math.PI * 2);
    ctx.fill();
    // Upper eyelid & eyebrow
    ctx.strokeStyle = spec.hairHex === '#F1F5F9' ? '#E2E8F0' : '#181412';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - 11 * flip, h * 0.42);
    ctx.quadraticCurveTo(ex, h * 0.39, ex + 10 * flip, h * 0.425);
    ctx.stroke();
  };
  drawEye(cx - 19, 1);
  drawEye(cx + 19, -1);

  // Nose shadow hint
  ctx.strokeStyle = 'rgba(72, 34, 16, 0.35)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.48);
  ctx.lineTo(cx - 2, h * 0.56);
  ctx.lineTo(cx + 3, h * 0.57);
  ctx.stroke();

  // Serene heroic mouth
  ctx.strokeStyle = '#7C2D12';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(cx - 10, h * 0.635);
  ctx.quadraticCurveTo(cx, h * 0.665, cx + 10, h * 0.635);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface CharacterModelLoadState {
  status: 'loading' | 'ready' | 'error';
  stage?: string;
  detail?: string;
}

export interface ArticulatedCharacterRig {
  root: THREE.Group;
  headAnchor: THREE.Group;
  setAnimState: (state: CharacterAnimState, durationSec?: number) => void;
  getAnimState: () => CharacterAnimState;
  getAnimationSources: () => Record<string, AnimSourceKind>;
  getModelLoadState: () => CharacterModelLoadState;
  retryModelLoad: () => void;
  triggerJump: () => boolean;
  isJumping: () => boolean;
  setShieldActive: (active: boolean) => void;
  setFirstPersonHidden: (hidden: boolean) => void;
  getEyeHeight: () => number;
  getWeaponTipWorldPos: (out: THREE.Vector3) => boolean;
  update: (elapsedSec: number, dt: number, targetWorldPos?: THREE.Vector3 | null) => void;
  dispose: () => void;
}

export function buildArticulatedCharacter(
  characterId: string,
  options: {
    stage?: 1 | 2 | 3;
    auraHex?: string | null;
    castShadow?: boolean;
    onImpact?: (state: CharacterAnimState) => void;
    onModelState?: (state: CharacterModelLoadState) => void;
  } = {},
): ArticulatedCharacterRig {
  const spec = HERO_APPEARANCES[characterId] || HERO_APPEARANCES['ai-vedic-automaton'];
  const stage = options.stage ?? 1;
  const castShadow = options.castShadow ?? false;
  const chestW = spec.chestBreadth ?? 1.0;
  const disposables: Array<{dispose: () => void}> = [];
  const track = <T extends {dispose: () => void}>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const faceTex = track(createHeroFaceTexture(spec));
  const isVedicAutomatonInit = characterId === 'ai-vedic-automaton';
  // Every present & future procedural character uses full MeshPhysicalMaterial procedural erosion PBR maps
  const skinMat = track(
    createHeroErosionPbrMaterial(isVedicAutomatonInit ? 'iron' : 'skin', spec.skinHex),
  );
  const headFaceMat = track(
    createHeroErosionPbrMaterial('skin', '#FFFFFF', {
      map: faceTex,
      roughness: 0.56,
      normalScale: new THREE.Vector2(0.28, 0.28),
    }),
  );
  const primaryMat = track(
    createHeroErosionPbrMaterial(
      spec.hasKavachArmor || isVedicAutomatonInit ? 'bronze' : 'fabric',
      spec.armorPrimaryHex,
    ),
  );
  const dhotiMat = track(
    createHeroErosionPbrMaterial('fabric', spec.dhotiHex),
  );
  const goldMat = track(
    createHeroErosionPbrMaterial('gold', spec.armorSecondaryHex),
  );
  const capeMat = track(
    createHeroErosionPbrMaterial('fabric', spec.capeHex, {side: THREE.DoubleSide}),
  );
  const hairMat = track(
    createHeroErosionPbrMaterial('hair', spec.hairHex),
  );

  const root = new THREE.Group();
  root.scale.setScalar(spec.scaleFactor);

  const isVedicAutomaton = characterId === 'ai-vedic-automaton';
  let disposed = false;
  let glbRoot: THREE.Group | null = null;
  let glbMixer: THREE.AnimationMixer | null = null;
  let glbActions: Record<string, THREE.AnimationAction> = {};
  let glbAnimSources: Record<string, AnimSourceKind> = isVedicAutomaton
    ? {
        idle: 'procedural_temporary',
        walk: 'procedural_temporary',
        run: 'procedural_temporary',
        intro: 'procedural_temporary',
        attack_basic: 'procedural_temporary',
        attack_super: 'procedural_temporary',
        superpower_1: 'procedural_temporary',
        superpower_2: 'procedural_temporary',
        jump: 'procedural_temporary',
        defend: 'procedural_temporary',
        hit: 'procedural_temporary',
        victory: 'procedural_temporary',
        defeat: 'procedural_temporary',
      }
    : {};
  let glbRightHandSocket: THREE.Object3D | null = null;
  let glbLeftHandSocket: THREE.Object3D | null = null;
  let superpowerVfx: SuperpowerVfxHandle | null = null;
  let shriRamVfx: ShriRamSuperpowerVfxHandle | null = null;
  let shriRamBowController: ShriRamBowControllerHandle | null = null;
  let defeatVfxTriggered = false;
  let currentGlbAction: THREE.AnimationAction | null = null;
  let glbBaseOffsetY = 0;
  let firstPersonHidden = false;
  let lastShieldRequested = false;
  let impactFiredForState = false;
  const onImpactCb = options.onImpact;
  const onModelStateCb = options.onModelState;
  const requiresGlbOnly = isRequiredGlbHero(characterId);
  const isLowMemMobile =
    typeof window !== 'undefined' &&
    ((typeof navigator !== 'undefined' &&
      'deviceMemory' in navigator &&
      Number((navigator as {deviceMemory?: number}).deviceMemory) <= 4) ||
      window.innerWidth < 768);

  const glbCfg = getEffectiveHeroGlbConfig(characterId);
  const useSculptedBhima = characterId === 'bhima' && !glbCfg?.isCustomUpload;
  let modelLoadState: CharacterModelLoadState =
    useSculptedBhima || !glbCfg || isGlbCached(characterId) ? {status: 'ready'} : {status: 'loading'};
  const notifyModelState = (nextState: CharacterModelLoadState) => {
    modelLoadState = nextState;
    onModelStateCb?.(nextState);
  };
  if (onModelStateCb) {
    onModelStateCb(modelLoadState);
  }
  if (useSculptedBhima) {
    glbAnimSources = {
      idle: 'procedural_temporary',
      walk: 'procedural_temporary',
      run: 'procedural_temporary',
      intro: 'procedural_temporary',
      attack_basic: 'procedural_temporary',
      attack_super: 'procedural_temporary',
      superpower_1: 'procedural_temporary',
      superpower_2: 'procedural_temporary',
      jump: 'procedural_temporary',
      landing: 'procedural_temporary',
      defend: 'procedural_temporary',
      hit: 'procedural_temporary',
      victory: 'procedural_temporary',
      defeat: 'procedural_temporary',
    };
  }

  // Eagerly attach character-specific strictly superpower-gated VFX groups on root
  if (characterId === 'shri-ram') {
    shriRamVfx = createShriRamSuperpowerVfx(isLowMemMobile);
    root.add(shriRamVfx.group);
  } else if (glbCfg?.gadaRigidRepair || characterId === 'bhima') {
    superpowerVfx = createBhimaSuperpowerVfx(isLowMemMobile);
    root.add(superpowerVfx.group);
  }

  const isSuperpowerState = (
    s: CharacterAnimState,
  ): s is 'superpower_1' | 'superpower_2' | 'superpower_3' =>
    s === 'superpower_1' || s === 'superpower_2' || s === 'superpower_3';

  const getClipSpec = (s: CharacterAnimState) => {
    if (characterId === 'shri-ram' && s in SHRI_RAM_CLIP_SPECS) {
      return SHRI_RAM_CLIP_SPECS[s as keyof typeof SHRI_RAM_CLIP_SPECS];
    }
    if (s in BHIMA_PROCEDURAL_CLIP_SPECS) {
      return BHIMA_PROCEDURAL_CLIP_SPECS[s as keyof typeof BHIMA_PROCEDURAL_CLIP_SPECS];
    }
    return undefined;
  };

  const switchGlbAnimation = (state: CharacterAnimState, fadeSec = 0.16, seekSec = 0) => {
    const nextAction = glbActions[state] || (state !== 'idle' ? glbActions['idle'] : undefined);
    if (!nextAction) return;

    const isOneShot =
      state === 'intro' ||
      state === 'attack_basic' ||
      state === 'attack_super' ||
      state === 'superpower_1' ||
      state === 'superpower_2' ||
      state === 'superpower_3' ||
      state === 'jump' ||
      state === 'landing' ||
      state === 'hit' ||
      state === 'defeat';

    if (currentGlbAction === nextAction && !isOneShot && !nextAction.paused) {
      return;
    }

    if (state === 'defeat') {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    }

    for (const act of Object.values(glbActions)) {
      if (act !== nextAction && act !== currentGlbAction) {
        act.stop();
      }
    }

    const prevAction = currentGlbAction;
    if (prevAction === nextAction) {
      nextAction.stop();
    } else if (prevAction) {
      if (prevAction.paused) {
        prevAction.stop();
      } else {
        prevAction.fadeOut(Math.max(0.05, Math.min(0.14, fadeSec)));
      }
    }

    nextAction.enabled = true;
    nextAction.paused = false;
    nextAction.reset();
    if (seekSec > 0) {
      const clipDur = Math.max(0.05, nextAction.getClip().duration - 0.02);
      nextAction.time = Math.min(Math.max(0, seekSec), clipDur);
    }
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    if (prevAction && prevAction !== nextAction && !prevAction.paused) {
      nextAction.fadeIn(Math.max(0.05, Math.min(0.14, fadeSec)));
    }
    nextAction.play();
    currentGlbAction = nextAction;
  };

  const attachSocketWeaponIfMissing = (
    socket: THREE.Group | null,
    specCfg: WeaponSocketConfig | undefined,
    modelRoot: THREE.Group,
    suppressFallback = false,
  ) => {
    if (suppressFallback || !socket || !specCfg || hasEmbeddedWeaponNode(modelRoot, specCfg.kind)) {
      return;
    }
    if (specCfg.kind === 'gada') {
      const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.03, 0.78, 8)), goldMat);
      shaft.position.y = 0.32;
      const headBall = new THREE.Mesh(track(new THREE.SphereGeometry(0.17, 12, 10)), goldMat);
      headBall.position.y = 0.74;
      const crownSpike = new THREE.Mesh(track(new THREE.ConeGeometry(0.06, 0.16, 6)), goldMat);
      crownSpike.position.y = 0.94;
      socket.add(shaft, headBall, crownSpike);
    } else if (specCfg.kind === 'bow') {
      const bowArc = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.56, 0.032, 8, 20, Math.PI * 1.15)),
        goldMat,
      );
      bowArc.rotation.z = -Math.PI * 0.575;
      bowArc.rotation.y = Math.PI / 2;
      const bowString = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.008, 0.008, 1.02, 6)),
        track(new THREE.MeshBasicMaterial({color: '#FEF3C7'})),
      );
      bowString.position.set(0, 0, -0.2);
      socket.add(bowArc, bowString);
    } else if (specCfg.kind === 'quiver') {
      const quiver = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.065, 0.58, 8)), goldMat);
      const arrowFletch = new THREE.Mesh(track(new THREE.ConeGeometry(0.065, 0.12, 6)), capeMat);
      arrowFletch.position.set(0, 0.31, 0);
      socket.add(quiver, arrowFletch);
    } else if (specCfg.kind === 'chakra') {
      const chakraMat = track(
        new THREE.MeshStandardMaterial({
          color: '#FDE047',
          emissive: '#38BDF8',
          emissiveIntensity: 1.45,
          metalness: 0.85,
          roughness: 0.18,
        }),
      );
      const disc = new THREE.Mesh(track(new THREE.TorusGeometry(0.25, 0.038, 8, 24)), chakraMat);
      socket.add(disc);
    } else if (specCfg.kind === 'sword') {
      const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.94, 0.12)), goldMat);
      blade.position.y = 0.45;
      const hilt = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.05, 0.08)), primaryMat);
      hilt.position.y = 0.04;
      socket.add(blade, hilt);
    }
  };

  let loadEpoch = 0;
  const attachCachedGlb = (cached: CachedGlbEntry) => {
    if (disposed || glbRoot || !glbCfg) return;
    const inst = instantiateClonedGlbCharacter(cached, glbCfg, castShadow);
    glbRoot = inst.root;
    glbRoot.scale.setScalar(glbCfg.scaleFactor / Math.max(0.1, spec.scaleFactor));
    glbMixer = inst.mixer;
    glbActions = inst.actions;
    glbAnimSources = {...inst.animSources};
    glbRightHandSocket = inst.sockets.rightHand;
    glbBaseOffsetY = glbRoot.position.y;

    attachSocketWeaponIfMissing(
      inst.sockets.rightHand,
      glbCfg.weaponSockets?.rightHand,
      inst.modelRoot,
      Boolean(glbCfg.suppressFallbackWeapon),
    );
    attachSocketWeaponIfMissing(
      inst.sockets.leftHand,
      glbCfg.weaponSockets?.leftHand,
      inst.modelRoot,
      Boolean(glbCfg.suppressFallbackWeapon),
    );
    attachSocketWeaponIfMissing(
      inst.sockets.back,
      glbCfg.weaponSockets?.back,
      inst.modelRoot,
      Boolean(glbCfg.suppressFallbackWeapon),
    );

    if (characterId === 'shri-ram') {
      if (glbMixer) {
        const ramOverrides = buildShriRamMixamoOverrideClips(inst.modelRoot);
        for (const clip of ramOverrides) {
          const stateKey = clip.userData?.state as keyof typeof SHRI_RAM_CLIP_SPECS | undefined;
          if (!stateKey) continue;
          const prevAction = glbActions[stateKey];
          if (prevAction) {
            prevAction.stop();
            glbMixer.uncacheAction(prevAction.getClip(), inst.modelRoot);
          }
          const ramSpec = SHRI_RAM_CLIP_SPECS[stateKey];
          const action = glbMixer.clipAction(clip);
          if (ramSpec.loop) {
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.clampWhenFinished = false;
          } else {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          glbActions[stateKey] = action;
          glbAnimSources[stateKey] = 'procedural_temporary';
        }
      }
      shriRamBowController = attachShriRamBowAndArrowController(inst.modelRoot);
      glbLeftHandSocket = shriRamBowController.leftHandBone ?? inst.sockets.leftHand;
      if (shriRamBowController.rightHandBone) {
        glbRightHandSocket = shriRamBowController.rightHandBone;
      }
    }

    if (glbMixer && glbCfg.gadaRigidRepair) {
      const importedKeys = new Set(Object.keys(glbActions));
      const procClips = buildProceduralMixamoClips(inst.modelRoot, importedKeys);
      for (const clip of procClips) {
        const stateKey = clip.userData?.state as keyof typeof BHIMA_PROCEDURAL_CLIP_SPECS | undefined;
        if (!stateKey) continue;
        const procSpec = BHIMA_PROCEDURAL_CLIP_SPECS[stateKey];
        const action = glbMixer.clipAction(clip);
        if (procSpec.loop) {
          action.setLoop(THREE.LoopRepeat, Infinity);
          action.clampWhenFinished = false;
        } else {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        }
        glbActions[stateKey] = action;
        glbAnimSources[stateKey] = 'procedural_temporary';
      }
    }

    bodyJumpGroup.visible = false;
    glbRoot.visible = !firstPersonHidden;
    root.add(glbRoot);
    if (inst.headAnchor) {
      headAnchor.position.copy(inst.headAnchor.position);
      glbRoot.add(headAnchor);
    }

    const seekOffset = stateElapsed > 0.02 ? stateElapsed : 0;
    switchGlbAnimation(animState, 0.1, seekOffset);
    if (isSuperpowerState(animState)) {
      const pSpec = getClipSpec(animState);
      if (superpowerVfx && (animState === 'superpower_1' || animState === 'superpower_2')) {
        const dur = pSpec?.duration ?? 1.1;
        superpowerVfx.trigger(animState, dur, pSpec?.impactAtSec ?? dur * 0.54);
      }
      if (shriRamVfx && !firstPersonHidden) {
        const dur = pSpec?.duration ?? 1.12;
        shriRamVfx.trigger(animState as ShriRamSuperpowerMode, dur, pSpec?.impactAtSec ?? dur * 0.56);
      }
    }
    notifyModelState({status: 'ready'});
  };

  const startGlbLoad = (forceRetry: boolean) => {
    if (!glbCfg || disposed || glbRoot) return;
    const epoch = ++loadEpoch;
    if (forceRetry || modelLoadState.status !== 'loading') {
      notifyModelState({status: 'loading'});
    }
    const loaderPromise = forceRetry
      ? retryCharacterGlb(characterId)
      : preloadCharacterGlb(characterId);
    loaderPromise
      .then((cached) => {
        if (disposed || epoch !== loadEpoch || glbRoot) return;
        if (!cached) {
          const failure = getGlbFailure(characterId);
          notifyModelState({
            status: 'error',
            stage: failure?.stage ?? 'load',
            detail:
              failure?.detail ??
              `Unable to load 3D character model for "${characterId}".`,
          });
          return;
        }
        attachCachedGlb(cached);
      })
      .catch((err) => {
        if (disposed || epoch !== loadEpoch) return;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[CharacterRig3D] Failed to attach GLB for hero "${characterId}":`, err);
        notifyModelState({status: 'error', stage: 'attach', detail: msg});
      });
  };

  if (glbCfg && !useSculptedBhima) {
    startGlbLoad(false);
  }

  // Ground contact shadow + Stage / Shop aura ring + Character-specific Defeat VFX
  const defeatVfx: CharacterDefeatVfxHandle = createCharacterDefeatVfx(
    characterId,
    spec.armorSecondaryHex,
    isLowMemMobile,
  );
  root.add(defeatVfx.group);

  const shadowGeo = track(new THREE.CircleGeometry(0.72, 24));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({color: '#1F1308', transparent: true, opacity: 0.36}),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  let auraRing: THREE.Mesh | null = null;
  let stageHalo: THREE.Mesh | null = null;
  if (stage >= 2 || options.auraHex) {
    const auraColor = options.auraHex || spec.armorSecondaryHex;
    const auraMat = track(
      new THREE.MeshStandardMaterial({
        color: auraColor,
        emissive: auraColor,
        emissiveIntensity: stage === 3 ? 1.5 : 0.9,
        roughness: 0.25,
      }),
    );
    auraRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.78, 0.032, 8, 32)), auraMat);
    auraRing.rotation.x = Math.PI / 2;
    auraRing.position.y = 0.045;
    root.add(auraRing);

    if (stage === 3) {
      stageHalo = new THREE.Mesh(track(new THREE.TorusGeometry(0.56, 0.025, 8, 32)), auraMat);
      stageHalo.position.set(0, 1.9, -0.26);
      root.add(stageHalo);
    }
  }

  // Defensive Fantasy Shield Bubble
  const shieldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.28,
      roughness: 0.2,
    }),
  );
  const shieldDome = new THREE.Mesh(track(new THREE.SphereGeometry(1.14, 18, 14)), shieldMat);
  shieldDome.position.y = 1.05;
  shieldDome.visible = false;
  root.add(shieldDome);

  // Hierarchical Skeleton Pivot Groups (hidden from frame 0 for required GLB heroes so primitive silhouettes never render)
  const bodyJumpGroup = new THREE.Group();
  bodyJumpGroup.visible = !requiresGlbOnly;
  root.add(bodyJumpGroup);

  // Dedicated custom-designed sculpted 3D Bhim G hero (replaces generic primitive silhouette when no custom GLB is uploaded)
  let sculptedBhima: SculptedBhimaJoints | null = null;
  if (useSculptedBhima) {
    sculptedBhima = buildSculptedBhimaHero(castShadow);
    bodyJumpGroup.add(sculptedBhima.pelvis);
  }

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.96;
  pelvis.visible = !useSculptedBhima;
  bodyJumpGroup.add(pelvis);

  const pelvisMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.46 * chestW, 0.22, 0.28)),
    dhotiMat,
  );
  pelvisMesh.castShadow = castShadow;
  pelvis.add(pelvisMesh);

  // Royal Golden Waist Belt + Draped Pleated Dhoti Front Panel
  const belt = new THREE.Mesh(track(new THREE.TorusGeometry(0.24 * chestW, 0.042, 8, 18)), goldMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.09;
  pelvis.add(belt);

  const dhotiSkirt = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.24 * chestW, 0.35 * chestW, 0.48, 10, 1, true)),
    dhotiMat,
  );
  dhotiSkirt.position.y = -0.18;
  pelvis.add(dhotiSkirt);

  const frontTrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.48, 0.06)), goldMat);
  frontTrim.position.set(0, -0.2, 0.24);
  pelvis.add(frontTrim);

  // Optional Vanara Tail for Hanuman
  let tailGroup: THREE.Group | null = null;
  if (spec.hasTail) {
    tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0, -0.18);
    const tailBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.028, 0.65, 8)), skinMat);
    tailBase.position.set(0, 0.2, -0.24);
    tailBase.rotation.x = -0.95;
    const tailTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 8, 8)), goldMat);
    tailTip.position.set(0, 0.44, -0.45);
    tailGroup.add(tailBase, tailTip);
    pelvis.add(tailGroup);
  }

  // Optional Feathered Divine Wings for Jatayu
  let wingsGroup: THREE.Group | null = null;
  if (spec.hasWings) {
    wingsGroup = new THREE.Group();
    wingsGroup.position.set(0, 0.42, -0.18);
    const wingMat = track(
      createHeroErosionPbrMaterial('feather', spec.armorSecondaryHex, {
        side: THREE.DoubleSide,
      }),
    );
    for (const side of [-1, 1] as const) {
      const wing = new THREE.Group();
      wing.position.set(side * 0.24, 0, 0);
      for (let f = 0; f < 5; f += 1) {
        const feather = new THREE.Mesh(
          track(new THREE.BoxGeometry(0.11, 0.56 - f * 0.06, 0.018)),
          wingMat,
        );
        feather.position.set(side * (0.14 + f * 0.1), 0.12 - f * 0.05, -f * 0.02);
        feather.rotation.z = side * -(0.45 + f * 0.22);
        wing.add(feather);
      }
      wingsGroup.add(wing);
    }
    // Attached onto torso after torso creation below via torso.add(wingsGroup)
  }

  // Optional Bansuri Flute on Krishna's belt
  if (spec.hasFlute) {
    const flute = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.54, 8)), goldMat);
    flute.position.set(-0.22, 0.02, 0.16);
    flute.rotation.z = 1.15;
    pelvis.add(flute);
  }

  // Torso -> Chest -> Neck -> Head
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  pelvis.add(torso);

  const chestMesh = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.31 * chestW, 0.22 * chestW, 0.56, 12)),
    spec.hasKavachArmor || spec.hasTripleCrown || characterId === 'bhishma' ? primaryMat : skinMat,
  );
  chestMesh.position.y = 0.28;
  chestMesh.castShadow = castShadow;
  torso.add(chestMesh);

  // Sacred Necklace & Golden Armor Harness
  const necklace = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.18 * chestW, 0.034, 8, 20)),
    goldMat,
  );
  necklace.rotation.x = Math.PI * 0.42;
  necklace.position.set(0, 0.5, 0.08);
  torso.add(necklace);

  const harness = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.42 * chestW, 0.22, 0.31)),
    spec.hasKavachArmor ? goldMat : primaryMat,
  );
  harness.position.y = 0.34;
  torso.add(harness);

  // Subtle glowing Vedic chest core & shoulder conduit trim exclusively on Vedic Automaton
  if (isVedicAutomaton) {
    const coreGlowMat = track(
      new THREE.MeshStandardMaterial({
        color: '#E0F2FE',
        emissive: '#38BDF8',
        emissiveIntensity: 2.1,
        roughness: 0.18,
        metalness: 0.4,
      }),
    );
    const chestCore = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.082, 0)), coreGlowMat);
    chestCore.position.set(0, 0.36, 0.18);
    chestCore.scale.set(1.0, 1.15, 0.52);
    const coreRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.115, 0.016, 8, 18)), goldMat);
    coreRing.position.set(0, 0.36, 0.165);
    const conduitL = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.024, 0.03)), coreGlowMat);
    conduitL.position.set(-0.18, 0.44, 0.16);
    conduitL.rotation.z = 0.35;
    const conduitR = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.024, 0.03)), coreGlowMat);
    conduitR.position.set(0.18, 0.44, 0.16);
    conduitR.rotation.z = -0.35;
    torso.add(chestCore, coreRing, conduitL, conduitR);
  }

  // Shoulder Pauldrons
  const pauldronGeo = track(new THREE.SphereGeometry(0.145, 10, 8));
  const pL = new THREE.Mesh(pauldronGeo, goldMat);
  pL.position.set(-0.35 * chestW, 0.52, 0);
  const pR = new THREE.Mesh(pauldronGeo, goldMat);
  pR.position.set(0.35 * chestW, 0.52, 0);
  torso.add(pL, pR);

  // Draped Cape / Uttariya Sash
  const cape = new THREE.Mesh(track(new THREE.PlaneGeometry(0.58 * chestW, 1.08)), capeMat);
  cape.position.set(0, 0.04, -0.21);
  cape.rotation.x = 0.12;
  torso.add(cape);
  if (wingsGroup) {
    torso.add(wingsGroup);
  }

  // Head + Hair + Crown Group
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.62;
  torso.add(headGroup);

  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.095, 0.12, 8)), skinMat);
  neck.position.y = 0.04;
  headGroup.add(neck);

  // Orient SphereGeometry so UV u=0.5 (drawn face) faces +Z cleanly
  const headMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.21, 18, 16)), headFaceMat);
  headMesh.position.y = 0.2;
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.castShadow = castShadow;
  headGroup.add(headMesh);

  // 3D Sculpted Hair Cap + Back Locks + Optional Vanara Snout
  const hairBack = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.215, 14, 12, Math.PI * 0.65, Math.PI * 1.7, 0, Math.PI * 0.72)),
    hairMat,
  );
  hairBack.position.set(0, 0.22, -0.02);
  hairBack.rotation.y = -Math.PI / 2;
  headGroup.add(hairBack);

  // Side Earrings / Kundal
  const earRingGeo = track(new THREE.TorusGeometry(0.042, 0.014, 6, 12));
  const earL = new THREE.Mesh(earRingGeo, goldMat);
  earL.position.set(-0.21, 0.16, 0.01);
  earL.rotation.y = Math.PI / 2;
  const earR = new THREE.Mesh(earRingGeo, goldMat);
  earR.position.set(0.21, 0.16, 0.01);
  earR.rotation.y = Math.PI / 2;
  headGroup.add(earL, earR);

  // Vanara Jaw/Snout for Hanuman
  if (spec.hasTail) {
    const snout = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 10, 8)), skinMat);
    snout.scale.set(0.95, 0.78, 0.9);
    snout.position.set(0, 0.14, 0.16);
    headGroup.add(snout);
  }

  // Mukut / Royal Crown
  const crownBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.17, 0.08, 12)), goldMat);
  crownBase.position.y = 0.37;
  headGroup.add(crownBase);

  const crownSpire = new THREE.Mesh(track(new THREE.ConeGeometry(0.13, 0.26, 8)), goldMat);
  crownSpire.position.y = 0.51;
  headGroup.add(crownSpire);

  if (spec.hasTopknot) {
    const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 10, 8)), hairMat);
    bun.position.set(0, 0.44, -0.08);
    headGroup.add(bun);
  }
  if (spec.hasTripleCrown) {
    const sideCrownL = new THREE.Mesh(track(new THREE.ConeGeometry(0.085, 0.21, 6)), goldMat);
    sideCrownL.position.set(-0.16, 0.44, 0);
    sideCrownL.rotation.z = 0.26;
    const sideCrownR = new THREE.Mesh(track(new THREE.ConeGeometry(0.085, 0.21, 6)), goldMat);
    sideCrownR.position.set(0.16, 0.44, 0);
    sideCrownR.rotation.z = -0.26;
    headGroup.add(sideCrownL, sideCrownR);
  }
  if (spec.hasPeacockCrest) {
    const featherStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6)), goldMat);
    featherStem.position.set(0.08, 0.54, 0.02);
    featherStem.rotation.z = -0.28;
    const featherMat = track(
      new THREE.MeshStandardMaterial({color: '#10B981', emissive: '#047857', emissiveIntensity: 0.45}),
    );
    const plume = new THREE.Mesh(track(new THREE.SphereGeometry(0.075, 10, 8)), featherMat);
    plume.scale.set(0.85, 1.45, 0.3);
    plume.position.set(0.12, 0.65, 0.03);
    plume.rotation.z = -0.32;
    const plumeEye = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.032, 8, 8)),
      track(new THREE.MeshStandardMaterial({color: '#1D4ED8', emissive: '#38BDF8', emissiveIntensity: 0.5})),
    );
    plumeEye.position.set(0.12, 0.66, 0.055);
    headGroup.add(featherStem, plume, plumeEye);
  }
  if (spec.hasHorns) {
    const hornGeo = track(new THREE.ConeGeometry(0.04, 0.2, 6));
    const hornL = new THREE.Mesh(hornGeo, goldMat);
    hornL.position.set(-0.14, 0.41, 0.04);
    hornL.rotation.z = 0.4;
    const hornR = new THREE.Mesh(hornGeo, goldMat);
    hornR.position.set(0.14, 0.41, 0.04);
    hornR.rotation.z = -0.4;
    headGroup.add(hornL, hornR);
  }
  if (spec.hasBeard) {
    const beard = new THREE.Mesh(track(new THREE.ConeGeometry(0.12, 0.28, 8)), hairMat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.02, 0.14);
    headGroup.add(beard);
  }
  if (spec.hasMustache) {
    const stache = new THREE.Mesh(track(new THREE.BoxGeometry(0.17, 0.028, 0.04)), hairMat);
    stache.position.set(0, 0.125, 0.195);
    headGroup.add(stache);
  }

  // Head anchor for projected name/HP billboard
  const headAnchor = new THREE.Group();
  headAnchor.position.y = 0.78;
  headGroup.add(headAnchor);

  // Articulated Arms (Upper Arm -> Forearm -> Wrist Guard -> Weapon)
  const upperArmGeo = track(new THREE.CapsuleGeometry(0.084, 0.24, 4, 8));
  const forearmGeo = track(new THREE.CapsuleGeometry(0.072, 0.24, 4, 8));

  const shoulderL = new THREE.Group();
  shoulderL.position.set(-0.35 * chestW, 0.48, 0);
  torso.add(shoulderL);
  const upperArmL = new THREE.Mesh(upperArmGeo, skinMat);
  upperArmL.position.y = -0.15;
  const armletL = new THREE.Mesh(track(new THREE.TorusGeometry(0.09, 0.018, 6, 14)), goldMat);
  armletL.rotation.x = Math.PI / 2;
  armletL.position.y = -0.12;
  shoulderL.add(upperArmL, armletL);

  const elbowL = new THREE.Group();
  elbowL.position.y = -0.32;
  shoulderL.add(elbowL);
  const forearmL = new THREE.Mesh(forearmGeo, skinMat);
  forearmL.position.y = -0.14;
  const bracerL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.076, 0.16, 10)), goldMat);
  bracerL.position.y = -0.18;
  elbowL.add(forearmL, bracerL);

  const shoulderR = new THREE.Group();
  shoulderR.position.set(0.35 * chestW, 0.48, 0);
  torso.add(shoulderR);
  const upperArmR = new THREE.Mesh(upperArmGeo, skinMat);
  upperArmR.position.y = -0.15;
  const armletR = new THREE.Mesh(track(new THREE.TorusGeometry(0.09, 0.018, 6, 14)), goldMat);
  armletR.rotation.x = Math.PI / 2;
  armletR.position.y = -0.12;
  shoulderR.add(upperArmR, armletR);

  const elbowR = new THREE.Group();
  elbowR.position.y = -0.32;
  shoulderR.add(elbowR);
  const forearmR = new THREE.Mesh(forearmGeo, skinMat);
  forearmR.position.y = -0.14;
  const bracerR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.076, 0.16, 10)), goldMat);
  bracerR.position.y = -0.18;
  elbowR.add(forearmR, bracerR);

  // Distinct Hero Signature 3D Weapon Mounted to Right Forearm / Left Hand
  let spinningChakra: THREE.Mesh | null = null;
  const handR = new THREE.Group();
  handR.position.set(0, -0.3, 0.06);
  elbowR.add(handR);

  if (spec.weaponKind === 'bow') {
    const bowArc = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.56, 0.032, 8, 20, Math.PI * 1.15)),
      goldMat,
    );
    bowArc.rotation.z = -Math.PI * 0.575;
    bowArc.rotation.y = Math.PI / 2;
    const bowString = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.008, 0.008, 1.02, 6)),
      track(new THREE.MeshBasicMaterial({color: '#FEF3C7'})),
    );
    bowString.position.set(0, 0, -0.2);
    elbowL.add(bowArc, bowString);

    // Quiver with feathered arrow tips on back
    const quiver = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.065, 0.58, 8)), goldMat);
    quiver.position.set(0.16, 0.34, -0.21);
    quiver.rotation.z = -0.35;
    const arrowFletch = new THREE.Mesh(track(new THREE.ConeGeometry(0.065, 0.12, 6)), capeMat);
    arrowFletch.position.set(0.25, 0.63, -0.21);
    torso.add(quiver, arrowFletch);
  } else if (spec.weaponKind === 'gada') {
    const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.03, 0.78, 10)), goldMat);
    shaft.position.y = 0.32;
    const gadaBallGeo = applyProceduralErosionToGeometry(
      new THREE.SphereGeometry(0.17, 16, 14),
      {amplitude: 0.008, frequency: 18, seed: 503, cavityAo: false},
    );
    const headBall = new THREE.Mesh(track(gadaBallGeo), goldMat);
    headBall.position.y = 0.74;
    const crownSpike = new THREE.Mesh(track(new THREE.ConeGeometry(0.06, 0.16, 8)), goldMat);
    crownSpike.position.y = 0.94;
    handR.rotation.x = Math.PI * 0.42;
    handR.add(shaft, headBall, crownSpike);
  } else if (spec.weaponKind === 'chakra') {
    const chakraMat = track(
      new THREE.MeshStandardMaterial({
        color: '#FDE047',
        emissive: '#38BDF8',
        emissiveIntensity: 1.45,
        metalness: 0.85,
        roughness: 0.18,
      }),
    );
    spinningChakra = new THREE.Mesh(track(new THREE.TorusGeometry(0.25, 0.038, 8, 24)), chakraMat);
    spinningChakra.position.set(0, 0.14, 0.18);
    handR.add(spinningChakra);
  } else if (spec.weaponKind === 'trident') {
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 1.38, 8)), goldMat);
    pole.position.y = 0.42;
    const fork = new THREE.Mesh(track(new THREE.TorusGeometry(0.15, 0.024, 6, 14, Math.PI)), goldMat);
    fork.rotation.z = Math.PI;
    fork.position.y = 1.1;
    const centerSpike = new THREE.Mesh(track(new THREE.ConeGeometry(0.04, 0.34, 6)), goldMat);
    centerSpike.position.y = 1.22;
    handR.rotation.x = Math.PI * 0.32;
    handR.add(pole, fork, centerSpike);
  } else if (spec.weaponKind === 'axe') {
    // Divine Parashu battle-axe with procedurally eroded bronze-gold crescent blade
    const axeShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.024, 1.28, 10)), goldMat);
    axeShaft.position.y = 0.42;
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0.16);
    bladeShape.quadraticCurveTo(0.28, 0.22, 0.34, 0.0);
    bladeShape.quadraticCurveTo(0.28, -0.22, 0, -0.16);
    bladeShape.closePath();
    const bladeGeo = applyProceduralErosionToGeometry(
      new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.032,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.008,
        bevelThickness: 0.008,
      }),
      {amplitude: 0.004, frequency: 22, seed: 313, cavityAo: false},
    );
    const axeBlade = new THREE.Mesh(track(bladeGeo), goldMat);
    axeBlade.position.set(0.02, 0.94, -0.016);
    handR.rotation.x = Math.PI * 0.36;
    handR.add(axeShaft, axeBlade);
  } else if (spec.weaponKind === 'sword' || spec.weaponKind === 'construct') {
    const blade = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.94, 0.12)), goldMat);
    blade.position.y = 0.45;
    const hilt = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.05, 0.08)), primaryMat);
    hilt.position.y = 0.04;
    handR.rotation.x = Math.PI * 0.42;
    handR.add(blade, hilt);
  }

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin/Foot)
  const thighGeo = track(new THREE.CapsuleGeometry(0.1, 0.28, 4, 8));
  const shinGeo = track(new THREE.CapsuleGeometry(0.085, 0.3, 4, 8));
  const footGeo = track(new THREE.BoxGeometry(0.16, 0.1, 0.28));

  const hipL = new THREE.Group();
  hipL.position.set(-0.15 * chestW, -0.08, 0);
  pelvis.add(hipL);
  const thighL = new THREE.Mesh(thighGeo, dhotiMat);
  thighL.position.y = -0.2;
  hipL.add(thighL);
  const kneeL = new THREE.Group();
  kneeL.position.y = -0.42;
  hipL.add(kneeL);
  const shinL = new THREE.Mesh(shinGeo, skinMat);
  shinL.position.y = -0.2;
  const footL = new THREE.Mesh(footGeo, goldMat);
  footL.position.set(0, -0.4, 0.06);
  kneeL.add(shinL, footL);

  const hipR = new THREE.Group();
  hipR.position.set(0.15 * chestW, -0.08, 0);
  pelvis.add(hipR);
  const thighR = new THREE.Mesh(thighGeo, dhotiMat);
  thighR.position.y = -0.2;
  hipR.add(thighR);
  const kneeR = new THREE.Group();
  kneeR.position.y = -0.42;
  hipR.add(kneeR);
  const shinR = new THREE.Mesh(shinGeo, skinMat);
  shinR.position.y = -0.2;
  const footR = new THREE.Mesh(footGeo, goldMat);
  footR.position.set(0, -0.4, 0.06);
  kneeR.add(shinR, footR);

  // Animation & Jump State Machine
  let animState: CharacterAnimState = 'idle';
  let desiredLocomotion: 'idle' | 'walk' | 'run' | 'defend' | 'victory' = 'idle';
  let stateLockUntilSec = 0;
  let stateElapsed = 0;
  let jumpElapsed = -1;
  const jumpDurationSec = 0.62;

  const isLocomotionState = (
    s: CharacterAnimState,
  ): s is 'idle' | 'walk' | 'run' | 'defend' =>
    s === 'idle' || s === 'walk' || s === 'run' || s === 'defend';

  const setAnimState = (next: CharacterAnimState, durationSec = 0) => {
    if (isLocomotionState(next)) {
      desiredLocomotion = next;
    } else if (next === 'victory') {
      desiredLocomotion = 'victory';
    }
    if (animState === 'defeat' && next !== 'idle' && next !== 'intro') return;

    const lockActive = stateElapsed < stateLockUntilSec;
    const isHighPriorityActive =
      animState === 'attack_super' || isSuperpowerState(animState);
    const isNextHighPriority =
      next === 'defeat' ||
      next === 'intro' ||
      isSuperpowerState(next) ||
      (next === 'attack_super' && !isSuperpowerState(animState));

    if (isHighPriorityActive && lockActive && !isNextHighPriority) {
      return;
    }
    if (isLocomotionState(next) && lockActive) {
      return;
    }
    if (isLocomotionState(next) && animState === next) {
      return;
    }

    if (next === 'defeat') {
      lastShieldRequested = false;
      shieldDome.visible = false;
      if (auraRing) auraRing.visible = false;
      if (stageHalo) stageHalo.visible = false;
      if (!defeatVfxTriggered && !firstPersonHidden) {
        defeatVfxTriggered = true;
        defeatVfx.trigger(SHARED_DEFEAT_DURATION_SEC, SHARED_DEFEAT_DURATION_SEC * 0.62);
      }
    } else if (next === 'idle' || next === 'intro') {
      if (defeatVfxTriggered) {
        defeatVfxTriggered = false;
        defeatVfx.stop();
      }
      if (auraRing) auraRing.visible = !firstPersonHidden;
      if (stageHalo) stageHalo.visible = !firstPersonHidden;
    }

    // Determine natural one-shot duration from character clip spec if caller didn't override
    const procSpec = getClipSpec(next);
    const effectiveDur =
      durationSec > 0
        ? durationSec
        : procSpec && !procSpec.loop
          ? procSpec.duration
          : 0;

    animState = next;
    stateElapsed = 0;
    impactFiredForState = false;
    stateLockUntilSec = effectiveDur;
    if (next === 'jump') {
      jumpElapsed = 0;
    }

    // Strict VFX gating: superpower effects ONLY during superpower_1 / superpower_2 / superpower_3
    if (superpowerVfx) {
      if (next === 'superpower_1' || next === 'superpower_2') {
        const spSpec = getClipSpec(next);
        const baseDur = spSpec?.duration ?? 1.1;
        const spDur = effectiveDur > 0 ? effectiveDur : baseDur;
        const impactRatio = (spSpec?.impactAtSec ?? baseDur * 0.54) / baseDur;
        superpowerVfx.trigger(next, spDur, spDur * impactRatio);
      } else {
        superpowerVfx.stop();
      }
    }
    if (shriRamVfx) {
      if (isSuperpowerState(next) && !firstPersonHidden) {
        const spSpec = getClipSpec(next);
        const baseDur = spSpec?.duration ?? 1.15;
        const spDur = effectiveDur > 0 ? effectiveDur : baseDur;
        const impactRatio = (spSpec?.impactAtSec ?? baseDur * 0.56) / baseDur;
        shriRamVfx.trigger(next, spDur, spDur * impactRatio);
      } else {
        shriRamVfx.stop();
      }
    }

    const fadeSec =
      next === 'attack_super' || isSuperpowerState(next)
        ? 0.12
        : next === 'hit' || next === 'landing'
          ? 0.08
          : 0.16;
    switchGlbAnimation(next, fadeSec);
  };

  const triggerJump = () => {
    if (
      animState === 'defeat' ||
      ((animState === 'attack_super' || isSuperpowerState(animState)) &&
        stateElapsed < stateLockUntilSec) ||
      jumpElapsed >= 0
    ) {
      return false;
    }
    setAnimState('jump', glbActions['jump'] ? 0.68 : jumpDurationSec);
    return true;
  };

  const update = (
    elapsedSec: number,
    dt: number,
    targetWorldPos?: THREE.Vector3 | null,
  ) => {
    const safeDt = Math.min(dt, 0.05);
    if (glbMixer) {
      glbMixer.update(safeDt);
    }
    if (shriRamBowController) {
      shriRamBowController.update();
    }
    stateElapsed += safeDt;

    // Synchronized animation impact event callback (once per swing/shot/superpower)
    if (
      !impactFiredForState &&
      onImpactCb &&
      (animState === 'attack_basic' ||
        animState === 'attack_super' ||
        isSuperpowerState(animState))
    ) {
      const spSpec = getClipSpec(animState);
      const baseDur = spSpec?.duration ?? 0.8;
      const ratio = (spSpec?.impactAtSec ?? baseDur * 0.5) / baseDur;
      const impactAt = (stateLockUntilSec > 0 ? stateLockUntilSec : baseDur) * ratio;
      if (stateElapsed >= impactAt) {
        impactFiredForState = true;
        onImpactCb(animState);
      }
    }

    if (
      stateLockUntilSec > 0 &&
      stateElapsed >= stateLockUntilSec &&
      animState !== 'defeat' &&
      animState !== 'victory'
    ) {
      const prevState = animState;
      if (prevState === 'jump' && glbActions['landing']) {
        animState = 'landing';
        stateLockUntilSec = desiredLocomotion === 'idle' ? 0.42 : 0.24;
        stateElapsed = 0;
        impactFiredForState = false;
        switchGlbAnimation('landing', 0.08);
      } else {
        animState = desiredLocomotion;
        stateLockUntilSec = desiredLocomotion === 'victory' ? 120 : 0;
        stateElapsed = 0;
        impactFiredForState = false;
        if (isSuperpowerState(prevState)) {
          superpowerVfx?.stop();
          shriRamVfx?.stop();
        }
        switchGlbAnimation(desiredLocomotion, 0.18);
      }
    }

    if (superpowerVfx) {
      const handAnchorForVfx = glbRightHandSocket ?? sculptedBhima?.weaponTip ?? handR;
      superpowerVfx.update(safeDt, handAnchorForVfx, targetWorldPos);
    }
    if (shriRamVfx) {
      shriRamVfx.update(safeDt, glbLeftHandSocket, glbRightHandSocket, targetWorldPos);
    }
    defeatVfx.update(safeDt);

    // Jump vertical arc (skipped for GLB rigs that provide a full jump clip with hips arc)
    let jumpY = 0;
    if (jumpElapsed >= 0) {
      jumpElapsed += safeDt;
      const dur = glbActions['jump'] ? 0.68 : jumpDurationSec;
      const jt = Math.min(1, jumpElapsed / dur);
      jumpY = Math.sin(jt * Math.PI) * 1.45;
      if (jt >= 1) {
        jumpElapsed = -1;
        jumpY = 0;
      }
    }
    bodyJumpGroup.position.y = jumpY;
    if (glbRoot && !glbActions['jump']) {
      glbRoot.position.y = glbBaseOffsetY + jumpY;
    }
    const shadowScale = Math.max(0.45, 1 - jumpY * 0.35);
    contactShadow.scale.setScalar(shadowScale);

    if (animState !== 'defeat') {
      if (spinningChakra) {
        const spinMult =
          animState === 'attack_super' || isSuperpowerState(animState) ? 19.0 : 7.5;
        spinningChakra.rotation.z = elapsedSec * spinMult;
      }
      if (auraRing) {
        auraRing.rotation.z = elapsedSec * 0.9;
      }
      if (stageHalo) {
        stageHalo.rotation.z = -elapsedSec * 0.65;
      }
      if (tailGroup) {
        tailGroup.rotation.y = Math.sin(elapsedSec * 3.2) * 0.24;
      }
    }

    // Exact lowest foot-corner Y relative to pelvis origin for procedural grounding
    const computeMinFootOffsetY = (pelvisRx: number, hipRx: number, kneeRx: number) => {
      const alpha = pelvisRx + hipRx;
      const beta = alpha + kneeRx;
      const hipY = -0.08 * Math.cos(pelvisRx);
      const kneeY = hipY - 0.42 * Math.cos(alpha);
      const footOriginY = kneeY - 0.4 * Math.cos(beta);
      const cosB = Math.cos(beta);
      const sinB = Math.sin(beta);
      const c0 = -0.05 * cosB - -0.08 * sinB;
      const c1 = -0.05 * cosB - 0.2 * sinB;
      const c2 = 0.05 * cosB - -0.08 * sinB;
      const c3 = 0.05 * cosB - 0.2 * sinB;
      return footOriginY + Math.min(c0, c1, c2, c3);
    };

    // Target bone rotations
    let pY = 0.96;
    let torsoX = 0;
    let torsoY = 0;
    let torsoZ = 0;
    let headX = 0;
    let headY = 0;
    let sLx = 0.15;
    let sLy = 0;
    let sLz = 0.2;
    let eLx = -0.45;
    let sRx = -0.25;
    let sRy = 0;
    let sRz = -0.22;
    let eRx = -0.55;
    let hLx = 0;
    let kLx = 0.05;
    let hRx = 0;
    let kRx = 0.05;
    let rootRotX = 0;
    let rootRotZ = 0;

    if (isVedicAutomaton) {
      // Dedicated grounded procedural animation controller for Vedic Automaton (no GLB / no mixer)
      if (animState === 'idle') {
        const breath = Math.sin(elapsedSec * 2.8);
        pY = 0.96 + Math.max(0, breath) * 0.018;
        torsoX = 0.03 + breath * 0.025;
        headX = 0;
        headY = 0;
        hLx = -0.04;
        kLx = 0.08;
        hRx = -0.04;
        kRx = 0.08;
        sLx = 0.12 + breath * 0.05;
        sLz = 0.22;
        eLx = -0.42 - breath * 0.04;
        sRx = -0.28 - breath * 0.05;
        sRz = -0.22;
        eRx = -0.58 + breath * 0.03;
      } else if (animState === 'walk' || animState === 'run') {
        const isRun = animState === 'run';
        const freq = isRun ? 10.5 : 6.4;
        const amp = isRun ? 0.62 : 0.38;
        const phase = elapsedSec * freq;
        const strideL = Math.sin(phase);
        const strideR = -strideL;
        hLx = strideL * amp;
        hRx = strideR * amp;
        // Anatomical knee bend on swing recovery (never hyperextending forward)
        kLx = Math.max(0.08, -Math.cos(phase) * amp * 0.95 + (isRun ? 0.22 : 0.1));
        kRx = Math.max(0.08, Math.cos(phase) * amp * 0.95 + (isRun ? 0.22 : 0.1));
        torsoX = isRun ? 0.2 : 0.07;
        torsoY = -strideL * (isRun ? 0.16 : 0.09);
        torsoZ = strideL * (isRun ? 0.04 : 0.02);
        headX = 0;
        headY = 0;
        sLx = -strideL * amp * 0.72;
        sRx = -strideR * amp * 0.72;
        eLx = isRun ? -0.95 : -0.52;
        eRx = isRun ? -0.85 : -0.58;
        const minFootL = computeMinFootOffsetY(0, hLx, kLx);
        const minFootR = computeMinFootOffsetY(0, hRx, kRx);
        pY = Math.max(0.95, -Math.min(minFootL, minFootR)) + Math.abs(Math.sin(phase)) * (isRun ? 0.07 : 0.032);
      } else if (animState === 'jump' || jumpElapsed >= 0) {
        const dur = jumpDurationSec;
        const jt = jumpElapsed >= 0 ? Math.min(1, jumpElapsed / dur) : 0.5;
        const tuck = Math.sin(jt * Math.PI);
        torsoX = -0.14 * tuck;
        headX = 0.1 * tuck;
        sRx = -1.65 * tuck;
        sLx = -1.45 * tuck;
        sRz = -0.36;
        sLz = 0.36;
        eLx = -0.75 * tuck;
        eRx = -0.65 * tuck;
        hLx = -0.52 * tuck;
        kLx = 0.82 * tuck + 0.06;
        hRx = -0.34 * tuck;
        kRx = 0.62 * tuck + 0.06;
      } else if (animState === 'intro') {
        const p = Math.min(1, stateElapsed / 1.1);
        const wave = Math.sin(p * Math.PI);
        torsoY = wave * 0.3;
        headY = 0;
        headX = 0;
        sRx = -1.95 * wave;
        sRz = -0.48;
        eRx = -0.35;
        sLx = -0.45 * wave;
        sLz = 0.42;
        hLx = -0.12 * wave;
        kLx = 0.22 * wave;
        hRx = -0.12 * wave;
        kRx = 0.22 * wave;
        pY = 0.96 + wave * 0.06;
      } else if (animState === 'attack_basic') {
        const dur =
          stateLockUntilSec > 0 ? stateLockUntilSec : BHIMA_PROCEDURAL_CLIP_SPECS.attack_basic.duration;
        const p = Math.min(1, stateElapsed / dur);
        // Wind-up -> crisp forward slash -> controlled follow-through
        const wind = p < 0.32 ? p / 0.32 : 1;
        const strike = p >= 0.32 && p < 0.72 ? Math.sin(((p - 0.32) / 0.4) * Math.PI) : 0;
        const follow = p >= 0.72 ? 1 - (p - 0.72) / 0.28 : 0;
        torsoX = -0.1 * wind * (1 - strike) + 0.28 * strike;
        torsoY = 0.38 * wind * (1 - strike) - 0.78 * strike - 0.24 * follow;
        headX = -torsoX * 0.5;
        headY = -torsoY * 0.65;
        sRx = -2.05 * wind + 1.15 * strike - 0.35 * follow;
        sRz = -0.58 * wind + 0.28 * strike;
        sRy = -0.25 * strike;
        eRx = -0.78 * (1 - strike) - 0.18 * strike;
        sLx = 0.32 * strike - 0.3 * wind * (1 - strike);
        eLx = -0.65;
        // Grounded lunge stance for weight and stability
        hLx = -0.32 * (strike + 0.3 * follow);
        kLx = 0.56 * (strike + 0.3 * follow) + 0.08;
        hRx = 0.18 * strike;
        kRx = 0.16 * strike + 0.08;
        pY = Math.max(0.88, -Math.min(computeMinFootOffsetY(0, hLx, kLx), computeMinFootOffsetY(0, hRx, kRx)));
      } else if (animState === 'attack_super' || isSuperpowerState(animState)) {
        const dur = stateLockUntilSec > 0 ? stateLockUntilSec : 0.78;
        const p = Math.min(1, stateElapsed / dur);
        const windup = p < 0.38 ? p / 0.38 : 1;
        const slash = p >= 0.38 ? Math.sin(((p - 0.38) / 0.62) * Math.PI) : 0;
        torsoY = -0.76 * windup + 1.28 * slash;
        torsoX = -0.16 * windup + 0.38 * slash;
        torsoZ = -0.14 * slash;
        headX = -torsoX * 0.55;
        headY = -torsoY * 0.45;
        sRx = -2.15 * windup + 1.05 * slash;
        sRz = -0.82 * windup + 0.2 * slash;
        eRx = p < 0.38 ? -0.65 : -0.18;
        sLx = -1.25 * Math.sin(p * Math.PI);
        sLz = 0.48;
        eLx = -0.4;
        hLx = -0.34 * slash - 0.14 * windup;
        kLx = 0.62 * slash + 0.26 * windup;
        hRx = 0.18 * slash - 0.1 * windup;
        kRx = 0.24 * slash + 0.2 * windup;
        const baseFloorY = Math.max(
          0.9,
          -Math.min(computeMinFootOffsetY(0, hLx, kLx), computeMinFootOffsetY(0, hRx, kRx)),
        );
        pY = baseFloorY + Math.sin(p * Math.PI) * 0.18;
      } else if (animState === 'defend') {
        // Bent-knee grounded guard crouch (eliminates previous -0.09m floor sink)
        torsoX = 0.14;
        headX = -0.1;
        sLx = -1.05;
        sLz = -0.42;
        eLx = -1.12;
        sRx = -0.98;
        sRz = 0.36;
        eRx = -1.06;
        hLx = -0.28;
        kLx = 0.56;
        hRx = -0.28;
        kRx = 0.56;
        pY = -Math.min(computeMinFootOffsetY(0, hLx, kLx), computeMinFootOffsetY(0, hRx, kRx));
      } else if (animState === 'hit') {
        const dur =
          stateLockUntilSec > 0 ? stateLockUntilSec : BHIMA_PROCEDURAL_CLIP_SPECS.hit.duration;
        const recoil = Math.sin(Math.min(1, stateElapsed / dur) * Math.PI);
        torsoX = -0.36 * recoil;
        torsoZ = 0.08 * recoil;
        headX = -0.2 * recoil;
        sLx = 0.42 * recoil;
        sRx = 0.46 * recoil;
        eLx = -0.35;
        eRx = -0.35;
        hLx = -0.2 * recoil;
        kLx = 0.38 * recoil + 0.08;
        hRx = -0.12 * recoil;
        kRx = 0.26 * recoil + 0.08;
        pY = -Math.min(computeMinFootOffsetY(0, hLx, kLx), computeMinFootOffsetY(0, hRx, kRx));
      } else if (animState === 'victory') {
        const bounce = Math.abs(Math.sin(elapsedSec * 3.8));
        const crouch = 1 - bounce;
        torsoX = -0.08 * bounce;
        headX = 0;
        headY = 0;
        sRx = -2.28 + Math.sin(elapsedSec * 3.8) * 0.14;
        sLx = -2.12 - Math.sin(elapsedSec * 3.8) * 0.14;
        sRz = -0.34;
        sLz = 0.34;
        eLx = -0.28;
        eRx = -0.28;
        hLx = -0.14 * crouch;
        kLx = 0.28 * crouch + 0.05;
        hRx = -0.14 * crouch;
        kRx = 0.28 * crouch + 0.05;
        pY =
          -Math.min(computeMinFootOffsetY(0, hLx, kLx), computeMinFootOffsetY(0, hRx, kRx)) +
          bounce * 0.06;
      } else if (animState === 'defeat') {
        // Shared 3-beat defeat: hit-stagger -> backward fall -> lying flat on back motionless
        const d = Math.min(1, stateElapsed / SHARED_DEFEAT_DURATION_SEC);
        if (d < 0.24) {
          const s = d / 0.24;
          rootRotX = -0.26 * s;
          torsoX = -0.16 * s;
          headX = -0.14 * s;
          sLx = -0.35 * s;
          sLz = 0.42 * s;
          sRx = -0.38 * s;
          sRz = -0.44 * s;
          eLx = -0.4;
          eRx = -0.4;
          hLx = -0.22 * s;
          kLx = 0.42 * s;
          hRx = -0.16 * s;
          kRx = 0.32 * s;
          pY = Math.max(
            0.22,
            -Math.min(
              computeMinFootOffsetY(rootRotX, hLx, kLx),
              computeMinFootOffsetY(rootRotX, hRx, kRx),
            ),
          );
        } else {
          const f = (d - 0.24) / 0.76;
          const ease = 1 - Math.pow(1 - f, 2.2);
          rootRotX = THREE.MathUtils.lerp(-0.26, -Math.PI * 0.485, ease);
          torsoX = THREE.MathUtils.lerp(-0.16, 0.04, ease);
          headX = THREE.MathUtils.lerp(-0.14, 0.14, ease);
          sLx = THREE.MathUtils.lerp(-0.35, 0.08, ease);
          sLz = THREE.MathUtils.lerp(0.42, 0.62, ease);
          sRx = THREE.MathUtils.lerp(-0.38, 0.08, ease);
          sRz = THREE.MathUtils.lerp(-0.44, -0.62, ease);
          eLx = -0.18;
          eRx = -0.18;
          hLx = THREE.MathUtils.lerp(-0.22, -0.06, ease);
          kLx = THREE.MathUtils.lerp(0.42, 0.08, ease);
          hRx = THREE.MathUtils.lerp(-0.16, -0.04, ease);
          kRx = THREE.MathUtils.lerp(0.32, 0.06, ease);
          pY = THREE.MathUtils.lerp(0.86, 0.22, ease);
        }
      }
    } else if (animState === 'idle') {
      pY = 0.96 + Math.sin(elapsedSec * 3.1) * 0.03;
      sLx = 0.15 + Math.sin(elapsedSec * 3.1) * 0.06;
      sRx = -0.28 - Math.sin(elapsedSec * 3.1) * 0.06;
    } else if (animState === 'walk' || animState === 'run') {
      const freq = animState === 'run' ? 11.5 : 7.0;
      const amp = animState === 'run' ? 0.68 : 0.42;
      const phase = elapsedSec * freq;
      pY = 0.96 + Math.abs(Math.sin(phase)) * (animState === 'run' ? 0.09 : 0.045);
      torsoX = animState === 'run' ? 0.22 : 0.08;
      hLx = Math.sin(phase) * amp;
      hRx = -Math.sin(phase) * amp;
      kLx = Math.max(0.05, -Math.cos(phase) * amp * 0.9);
      kRx = Math.max(0.05, Math.cos(phase) * amp * 0.9);
      sLx = -Math.sin(phase) * amp * 0.8;
      sRx = Math.sin(phase) * amp * 0.8;
    } else if (animState === 'jump' || jumpElapsed >= 0) {
      torsoX = -0.14;
      sRx = -1.85;
      sLx = -1.65;
      sRz = -0.4;
      sLz = 0.4;
      hLx = -0.55;
      kLx = 0.85;
      hRx = -0.35;
      kRx = 0.65;
    } else if (animState === 'intro') {
      const p = Math.min(1, stateElapsed / 1.1);
      torsoY = Math.sin(p * Math.PI) * 0.35;
      sRx = -2.1 * Math.sin(p * Math.PI);
      sRz = -0.55;
      sLx = -0.4;
      sLz = 0.45;
      pY = 0.98 + Math.sin(p * Math.PI) * 0.12;
    } else if (animState === 'attack_basic') {
      const dur = stateLockUntilSec > 0 ? stateLockUntilSec : BHIMA_PROCEDURAL_CLIP_SPECS.attack_basic.duration;
      const swing = Math.sin(Math.min(1, stateElapsed / dur) * Math.PI);
      torsoX = 0.28 * swing;
      torsoY = -0.55 * swing;
      sRx = -1.75 * swing;
      eRx = -0.2;
      sLx = 0.4 * swing;
    } else if (animState === 'attack_super' || isSuperpowerState(animState)) {
      const dur = stateLockUntilSec > 0 ? stateLockUntilSec : 0.78;
      const p = Math.min(1, stateElapsed / dur);
      if (spec.weaponKind === 'bow') {
        // Skyward Celestial Bow Draw & Arrow Volley Release
        const draw = p < 0.48 ? Math.sin((p / 0.48) * (Math.PI * 0.5)) : 1;
        const release = p >= 0.48 ? Math.sin(((p - 0.48) / 0.52) * Math.PI) : 0;
        pY = 0.96 + Math.sin(p * Math.PI) * 0.32;
        torsoY = 0.72 * draw - 0.35 * release;
        torsoX = -0.18 * draw + 0.14 * release;
        sLx = -1.62;
        sLz = 0.24;
        eLx = -0.12;
        sRx = -1.52 * draw + 0.35 * release;
        sRz = -0.58 * draw;
        eRx = p < 0.48 ? -1.45 * draw : -0.25;
        hLx = -0.25 * Math.sin(p * Math.PI);
        hRx = 0.22 * Math.sin(p * Math.PI);
      } else if (spec.weaponKind === 'gada') {
        // Coiled Ground-Shatter Leap & Heavy Overhead Gada Smash
        if (p < 0.24) {
          const coil = p / 0.24;
          pY = 0.96 - coil * 0.18;
          torsoX = 0.28 * coil;
          sRx = -0.75 * coil;
          sLx = -0.55 * coil;
          kLx = 0.55 * coil;
          kRx = 0.55 * coil;
        } else if (p < 0.62) {
          const leap = (p - 0.24) / 0.38;
          const arc = Math.sin(leap * Math.PI * 0.65);
          pY = 0.96 + arc * 0.48;
          torsoX = -0.28 + leap * 0.45;
          sRx = -2.95 * (1 - leap * 0.35);
          sLx = -2.35 * (1 - leap * 0.35);
          sRz = -0.3;
          sLz = 0.3;
          eRx = -0.18;
        } else {
          const slam = (p - 0.62) / 0.38;
          const impact = Math.sin(slam * Math.PI);
          pY = 0.86 + (1 - impact) * 0.1;
          torsoX = 0.54 * impact;
          torsoY = -0.32 * impact;
          sRx = -0.35 - 1.15 * (1 - slam);
          sLx = 0.35 * impact;
          eRx = -0.15;
          hLx = -0.35 * impact;
          kLx = 0.55 * impact;
        }
      } else if (spec.weaponKind === 'chakra') {
        // Cosmic Levitation Spin & Sudarshana Chakra Launch
        const lift = Math.sin(p * Math.PI);
        const whip = p > 0.38 ? Math.sin(((p - 0.38) / 0.62) * Math.PI) : 0;
        pY = 1.02 + lift * 0.34;
        torsoY = -0.95 * Math.sin(Math.min(1, p / 0.42) * Math.PI) + 1.1 * whip;
        torsoZ = 0.16 * lift;
        sLx = -1.95 * lift;
        sLz = 0.55;
        sRx = -1.45 - 0.65 * whip;
        sRz = -0.85 * lift;
        eRx = -0.2;
      } else {
        // Imperial Cross-Cleave (Sword / Trident / Construct)
        const windup = p < 0.4 ? p / 0.4 : 1;
        const slash = p >= 0.4 ? Math.sin(((p - 0.4) / 0.6) * Math.PI) : 0;
        pY = 0.96 + Math.sin(p * Math.PI) * 0.24;
        torsoY = -0.88 * windup + 1.48 * slash;
        torsoX = -0.16 * windup + 0.44 * slash;
        torsoZ = -0.18 * slash;
        sRx = -2.15 * windup + 1.1 * slash;
        sRz = -0.95 * windup;
        sLx = -1.35 * Math.sin(p * Math.PI);
        sLz = 0.52;
      }
    } else if (animState === 'defend') {
      pY = 0.86;
      torsoX = 0.12;
      sLx = -1.05;
      sLz = -0.45;
      eLx = -1.1;
      sRx = -0.95;
      sRz = 0.35;
      eRx = -1.05;
    } else if (animState === 'hit') {
      const recoil = Math.sin(Math.min(1, stateElapsed / 0.32) * Math.PI);
      torsoX = -0.45 * recoil;
      sLx = 0.45 * recoil;
      sRx = 0.45 * recoil;
    } else if (animState === 'victory') {
      pY = 0.98 + Math.abs(Math.sin(elapsedSec * 4)) * 0.08;
      sRx = -2.35;
      sLx = -2.15;
      sRz = -0.35;
      sLz = 0.35;
    } else if (animState === 'defeat') {
      const d = Math.min(1, stateElapsed / SHARED_DEFEAT_DURATION_SEC);
      if (d < 0.24) {
        const s = d / 0.24;
        rootRotX = -0.26 * s;
        torsoX = -0.16 * s;
        sLx = -0.35 * s;
        sLz = 0.42 * s;
        sRx = -0.38 * s;
        sRz = -0.44 * s;
        hLx = -0.22 * s;
        kLx = 0.42 * s;
        hRx = -0.16 * s;
        kRx = 0.32 * s;
        pY = 0.92;
      } else {
        const f = (d - 0.24) / 0.76;
        const ease = 1 - Math.pow(1 - f, 2.2);
        rootRotX = THREE.MathUtils.lerp(-0.26, -Math.PI * 0.485, ease);
        torsoX = THREE.MathUtils.lerp(-0.16, 0.04, ease);
        sLx = THREE.MathUtils.lerp(-0.35, 0.08, ease);
        sLz = THREE.MathUtils.lerp(0.42, 0.62, ease);
        sRx = THREE.MathUtils.lerp(-0.38, 0.08, ease);
        sRz = THREE.MathUtils.lerp(-0.44, -0.62, ease);
        hLx = THREE.MathUtils.lerp(-0.22, -0.06, ease);
        kLx = THREE.MathUtils.lerp(0.42, 0.08, ease);
        hRx = THREE.MathUtils.lerp(-0.16, -0.04, ease);
        kRx = THREE.MathUtils.lerp(0.32, 0.06, ease);
        pY = THREE.MathUtils.lerp(0.92, 0.22, ease);
      }
    }

    const dampK = animState === 'attack_super' || (isVedicAutomaton && isSuperpowerState(animState)) ? 18 : 14;
    pelvis.position.y = THREE.MathUtils.damp(pelvis.position.y, pY, dampK, safeDt);
    torso.rotation.x = THREE.MathUtils.damp(torso.rotation.x, torsoX, dampK, safeDt);
    torso.rotation.y = THREE.MathUtils.damp(torso.rotation.y, torsoY, dampK, safeDt);
    torso.rotation.z = THREE.MathUtils.damp(torso.rotation.z, torsoZ, dampK, safeDt);
    shoulderL.rotation.x = THREE.MathUtils.damp(shoulderL.rotation.x, sLx, dampK, safeDt);
    shoulderL.rotation.y = THREE.MathUtils.damp(shoulderL.rotation.y, sLy, dampK, safeDt);
    shoulderL.rotation.z = THREE.MathUtils.damp(shoulderL.rotation.z, sLz, dampK, safeDt);
    elbowL.rotation.x = THREE.MathUtils.damp(elbowL.rotation.x, eLx, dampK, safeDt);
    shoulderR.rotation.x = THREE.MathUtils.damp(shoulderR.rotation.x, sRx, dampK, safeDt);
    shoulderR.rotation.y = THREE.MathUtils.damp(shoulderR.rotation.y, sRy, dampK, safeDt);
    shoulderR.rotation.z = THREE.MathUtils.damp(shoulderR.rotation.z, sRz, dampK, safeDt);
    elbowR.rotation.x = THREE.MathUtils.damp(elbowR.rotation.x, eRx, dampK, safeDt);
    hipL.rotation.x = THREE.MathUtils.damp(hipL.rotation.x, hLx, dampK, safeDt);
    kneeL.rotation.x = THREE.MathUtils.damp(kneeL.rotation.x, kLx, dampK, safeDt);
    hipR.rotation.x = THREE.MathUtils.damp(hipR.rotation.x, hRx, dampK, safeDt);
    kneeR.rotation.x = THREE.MathUtils.damp(kneeR.rotation.x, kRx, dampK, safeDt);
    pelvis.rotation.x = THREE.MathUtils.damp(
      pelvis.rotation.x,
      rootRotX,
      isVedicAutomaton ? dampK : 8,
      safeDt,
    );
    if (isVedicAutomaton) {
      headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, headX, dampK, safeDt);
      headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headY, dampK, safeDt);
      pelvis.rotation.z = THREE.MathUtils.damp(pelvis.rotation.z, rootRotZ, dampK, safeDt);
      // Enforce post-damping foot grounding so mid-transition frames (e.g. defeat fall) never sink below y = 0
      const actualMinFootY = Math.min(
        computeMinFootOffsetY(pelvis.rotation.x, hipL.rotation.x, kneeL.rotation.x),
        computeMinFootOffsetY(pelvis.rotation.x, hipR.rotation.x, kneeR.rotation.x),
      );
      if (pelvis.position.y + actualMinFootY < 0) {
        pelvis.position.y = -actualMinFootY;
      }
    } else if (!glbRoot && animState === 'defeat') {
      const actualMinFootY = Math.min(
        computeMinFootOffsetY(pelvis.rotation.x, hipL.rotation.x, kneeL.rotation.x),
        computeMinFootOffsetY(pelvis.rotation.x, hipR.rotation.x, kneeR.rotation.x),
      );
      if (pelvis.position.y + actualMinFootY < 0) {
        pelvis.position.y = Math.max(0.22, -actualMinFootY);
      }
    }

    // Mirror damped skeletal pose onto custom-designed sculpted 3D Bhim G rig
    if (sculptedBhima) {
      const pelvisOffsetY = pelvis.position.y - 0.96;
      sculptedBhima.pelvis.position.y =
        animState === 'defeat'
          ? Math.max(0.22, sculptedBhima.restPelvisY + pelvisOffsetY)
          : Math.max(0.55, sculptedBhima.restPelvisY + pelvisOffsetY);
      sculptedBhima.pelvis.rotation.x = pelvis.rotation.x;
      sculptedBhima.pelvis.rotation.z = pelvis.rotation.z;
      sculptedBhima.torso.rotation.copy(torso.rotation);
      const targetHeadPitch = animState === 'hit' ? -0.14 : animState === 'defeat' ? -0.08 : 0;
      sculptedBhima.headGroup.rotation.x = THREE.MathUtils.damp(
        sculptedBhima.headGroup.rotation.x,
        targetHeadPitch,
        12,
        safeDt,
      );
      sculptedBhima.headGroup.rotation.y = THREE.MathUtils.damp(
        sculptedBhima.headGroup.rotation.y,
        0,
        12,
        safeDt,
      );
      sculptedBhima.shoulderL.rotation.copy(shoulderL.rotation);
      sculptedBhima.elbowL.rotation.copy(elbowL.rotation);
      sculptedBhima.shoulderR.rotation.copy(shoulderR.rotation);
      sculptedBhima.elbowR.rotation.copy(elbowR.rotation);
      sculptedBhima.hipL.rotation.copy(hipL.rotation);
      sculptedBhima.kneeL.rotation.copy(kneeL.rotation);
      sculptedBhima.hipR.rotation.copy(hipR.rotation);
      sculptedBhima.kneeR.rotation.copy(kneeR.rotation);
      // Dynamic billowing cape physics driven by motion speed
      const capeLift =
        animState === 'run'
          ? 0.42 + Math.sin(elapsedSec * 9.5) * 0.1
          : animState === 'walk'
            ? 0.2 + Math.sin(elapsedSec * 5.8) * 0.06
            : animState === 'attack_super' || isSuperpowerState(animState)
              ? 0.52 + Math.sin(elapsedSec * 12) * 0.12
              : 0.08 + Math.sin(elapsedSec * 2.1) * 0.04;
      sculptedBhima.capeGroup.rotation.x = THREE.MathUtils.damp(
        sculptedBhima.capeGroup.rotation.x,
        capeLift,
        7,
        safeDt,
      );
      // Energize Bhima's Gada rune band during heavy strikes & superpowers
      const targetGlow = isSuperpowerState(animState)
        ? 2.8 + Math.sin(elapsedSec * 18) * 0.5
        : animState === 'attack_super'
          ? 1.9
          : 0.55 + Math.sin(elapsedSec * 2.6) * 0.18;
      sculptedBhima.gadaGlowMat.emissiveIntensity = THREE.MathUtils.damp(
        sculptedBhima.gadaGlowMat.emissiveIntensity,
        targetGlow,
        10,
        safeDt,
      );
      if (sculptedBhima.headAnchor.parent !== headAnchor.parent) {
        headAnchor.position.copy(sculptedBhima.headAnchor.position);
        sculptedBhima.headGroup.add(headAnchor);
      }
    }

    if (wingsGroup && animState !== 'defeat') {
      wingsGroup.rotation.x = Math.sin(elapsedSec * (animState === 'run' ? 11 : 3.2)) * 0.14;
    }
  };

  const dispose = () => {
    disposed = true;
    if (sculptedBhima) {
      if (sculptedBhima.pelvis.parent) {
        sculptedBhima.pelvis.parent.remove(sculptedBhima.pelvis);
      }
      sculptedBhima.dispose();
      sculptedBhima = null;
    }
    if (defeatVfx.group.parent) {
      defeatVfx.group.parent.remove(defeatVfx.group);
    }
    defeatVfx.dispose();
    if (superpowerVfx) {
      if (superpowerVfx.group.parent) {
        superpowerVfx.group.parent.remove(superpowerVfx.group);
      }
      superpowerVfx.dispose();
      superpowerVfx = null;
    }
    if (shriRamVfx) {
      if (shriRamVfx.group.parent) {
        shriRamVfx.group.parent.remove(shriRamVfx.group);
      }
      shriRamVfx.dispose();
      shriRamVfx = null;
    }
    if (shriRamBowController) {
      shriRamBowController.dispose();
      shriRamBowController = null;
    }
    if (glbRoot || glbMixer) {
      disposeClonedGlbInstance(glbMixer, glbRoot);
      glbMixer = null;
      glbRoot = null;
      glbRightHandSocket = null;
      glbLeftHandSocket = null;
      currentGlbAction = null;
      glbActions = {};
      glbAnimSources = {};
    }
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore
      }
    });
  };

  const applyFirstPersonVisibility = () => {
    bodyJumpGroup.visible = !firstPersonHidden && !glbRoot && !requiresGlbOnly;
    if (stageHalo) stageHalo.visible = !firstPersonHidden && animState !== 'defeat';
    if (auraRing) auraRing.visible = !firstPersonHidden && animState !== 'defeat';
    if (glbRoot) glbRoot.visible = !firstPersonHidden;
    if (superpowerVfx && firstPersonHidden) superpowerVfx.stop();
    if (shriRamVfx && firstPersonHidden) shriRamVfx.stop();
    if (firstPersonHidden) defeatVfx.stop();
    shieldDome.visible = lastShieldRequested && !firstPersonHidden;
  };

  return {
    root,
    headAnchor,
    setAnimState,
    getAnimState: () => animState,
    getAnimationSources: () => ({...glbAnimSources}),
    getModelLoadState: () => modelLoadState,
    retryModelLoad: () => {
      if (!glbCfg || glbRoot || disposed) return;
      startGlbLoad(true);
    },
    triggerJump,
    isJumping: () => jumpElapsed >= 0,
    setShieldActive: (active: boolean) => {
      lastShieldRequested = active;
      shieldDome.visible = active && !firstPersonHidden;
    },
    setFirstPersonHidden: (hidden: boolean) => {
      firstPersonHidden = hidden;
      applyFirstPersonVisibility();
    },
    getEyeHeight: () => 1.88 * spec.scaleFactor + bodyJumpGroup.position.y,
    getWeaponTipWorldPos: (out: THREE.Vector3) => {
      if (glbRightHandSocket) {
        glbRightHandSocket.getWorldPosition(out);
        return true;
      }
      if (sculptedBhima?.weaponTip) {
        sculptedBhima.weaponTip.getWorldPosition(out);
        return true;
      }
      if (handR) {
        handR.getWorldPosition(out);
        return true;
      }
      return false;
    },
    update,
    dispose,
  };
}

// --- Lightweight Pooled Non-Graphic Fantasy VFX System (Mobile-Optimized) ---
export interface ArenaVfxSpawnOptions {
  isSuper?: boolean;
  heroId?: string;
}

interface ActiveVfxPulse {
  active: boolean;
  elapsed: number;
  duration: number;
  isSuper: boolean;
  origin: THREE.Vector3;
  target: THREE.Vector3;
  kind: ArenaAbilitySlot['vfxKind'];
  color: THREE.Color;
  ringMesh: THREE.Mesh;
  auraMesh: THREE.Mesh;
  boltMesh: THREE.Mesh;
  streakMesh: THREE.Mesh;
  arrowMesh: THREE.Group;
  arrowShaftMat: THREE.MeshBasicMaterial;
  arrowTipMat: THREE.MeshBasicMaterial;
  arrowFletchMat: THREE.MeshBasicMaterial;
}

export interface ArenaVfxPoolHandle {
  spawnEffect: (
    origin: THREE.Vector3,
    target: THREE.Vector3,
    kind: ArenaAbilitySlot['vfxKind'],
    accentHex: string,
    options?: ArenaVfxSpawnOptions,
  ) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

const VFX_KIND_COLORS: Record<ArenaAbilitySlot['vfxKind'], string> = {
  slash: '#D97706',
  arrow: '#A855F7',
  flame: '#F59E0B',
  water: '#0EA5E9',
  chakra: '#FACC15',
  gale: '#10B981',
  lotus: '#C084FC',
  lightning: '#60A5FA',
};

const HERO_VFX_COLOR_OVERRIDE: Record<string, string> = {
  'shri-ram': '#A855F7',
  'shri-krishna': '#38BDF8',
  hanuman: '#F97316',
  lakshmana: '#10B981',
  arjuna: '#60A5FA',
  bhima: '#D97706',
  karna: '#F59E0B',
  bhishma: '#E0F2FE',
  ghatotkacha: '#A855F7',
  ravana: '#EF4444',
};

export function createArenaVfxPool(scene: THREE.Scene, maxSlots = 6): ArenaVfxPoolHandle {
  const ringGeo = new THREE.TorusGeometry(0.62, 0.085, 8, 28);
  const auraGeo = new THREE.RingGeometry(0.55, 0.85, 28);
  const boltGeo = new THREE.SphereGeometry(0.24, 10, 8);
  const streakGeo = new THREE.CylinderGeometry(0.08, 0.14, 1.35, 8);
  streakGeo.rotateX(Math.PI / 2);

  // Real 3D flying arrow projectile geometry (shared across pool slots)
  const arrowShaftGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.96, 6);
  arrowShaftGeo.rotateX(Math.PI / 2);
  const arrowTipGeo = new THREE.ConeGeometry(0.068, 0.22, 6);
  arrowTipGeo.rotateX(Math.PI / 2);
  const arrowFletchGeo = new THREE.BoxGeometry(0.12, 0.014, 0.18);

  const pool: ActiveVfxPulse[] = [];

  for (let i = 0; i < maxSlots; i += 1) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#F5C451',
      transparent: true,
      opacity: 0.85,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: '#F5C451',
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    });
    const boltMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.92,
    });
    const streakMat = new THREE.MeshBasicMaterial({
      color: '#FEF08A',
      transparent: true,
      opacity: 0.88,
    });

    const arrowShaftMat = new THREE.MeshBasicMaterial({
      color: '#A855F7',
      transparent: true,
      opacity: 0.95,
    });
    const arrowTipMat = new THREE.MeshBasicMaterial({
      color: '#F3E8FF',
      transparent: true,
      opacity: 0.98,
    });
    const arrowFletchMat = new THREE.MeshBasicMaterial({
      color: '#7E22CE',
      transparent: true,
      opacity: 0.9,
    });

    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.visible = false;

    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.rotation.x = -Math.PI / 2;
    auraMesh.visible = false;

    const boltMesh = new THREE.Mesh(boltGeo, boltMat);
    boltMesh.visible = false;

    const streakMesh = new THREE.Mesh(streakGeo, streakMat);
    streakMesh.visible = false;

    const arrowMesh = new THREE.Group();
    const shaft = new THREE.Mesh(arrowShaftGeo, arrowShaftMat);
    const tip = new THREE.Mesh(arrowTipGeo, arrowTipMat);
    tip.position.z = 0.56;
    const fletchA = new THREE.Mesh(arrowFletchGeo, arrowFletchMat);
    fletchA.position.z = -0.44;
    const fletchB = new THREE.Mesh(arrowFletchGeo, arrowFletchMat);
    fletchB.position.z = -0.44;
    fletchB.rotation.z = Math.PI / 2;
    arrowMesh.add(shaft, tip, fletchA, fletchB);
    arrowMesh.visible = false;

    scene.add(ringMesh, auraMesh, boltMesh, streakMesh, arrowMesh);
    pool.push({
      active: false,
      elapsed: 0,
      duration: 0.55,
      isSuper: false,
      origin: new THREE.Vector3(),
      target: new THREE.Vector3(),
      kind: 'slash',
      color: new THREE.Color('#F5C451'),
      ringMesh,
      auraMesh,
      boltMesh,
      streakMesh,
      arrowMesh,
      arrowShaftMat,
      arrowTipMat,
      arrowFletchMat,
    });
  }

  let cursor = 0;
  const vfxDirScratch = new THREE.Vector3();
  const prevArrowPosScratch = new THREE.Vector3();
  const zForwardScratch = new THREE.Vector3(0, 0, 1);

  const spawnEffect = (
    origin: THREE.Vector3,
    target: THREE.Vector3,
    kind: ArenaAbilitySlot['vfxKind'],
    accentHex: string,
    options: ArenaVfxSpawnOptions = {},
  ) => {
    const slot = pool[cursor % pool.length];
    cursor += 1;

    const isSuper = Boolean(options.isSuper);
    const heroLockedHex =
      options.heroId === 'shri-ram' || options.heroId === 'bhima'
        ? HERO_VFX_COLOR_OVERRIDE[options.heroId]
        : isSuper && options.heroId && HERO_VFX_COLOR_OVERRIDE[options.heroId];
    const resolvedHex = heroLockedHex || VFX_KIND_COLORS[kind] || accentHex;

    slot.active = true;
    slot.elapsed = 0;
    slot.isSuper = isSuper;
    slot.duration = isSuper ? 0.78 : kind === 'chakra' || kind === 'lightning' ? 0.62 : 0.46;
    slot.origin.copy(origin);
    slot.target.copy(target);
    slot.kind = kind;
    slot.color.set(resolvedHex);

    (slot.ringMesh.material as THREE.MeshBasicMaterial).color.copy(slot.color);
    (slot.auraMesh.material as THREE.MeshBasicMaterial).color.copy(slot.color);
    (slot.boltMesh.material as THREE.MeshBasicMaterial).color.copy(slot.color);
    (slot.streakMesh.material as THREE.MeshBasicMaterial).color.set(
      options.heroId === 'shri-ram' ? '#E9D5FF' : isSuper ? '#FEF9C3' : resolvedHex,
    );
    slot.arrowShaftMat.color.copy(slot.color);
    slot.arrowTipMat.color.set(options.heroId === 'shri-ram' ? '#F3E8FF' : '#FEF9C3');
    slot.arrowFletchMat.color.copy(slot.color);

    const isArrowProjectile = kind === 'arrow';
    slot.ringMesh.visible = true;
    slot.boltMesh.visible = !isArrowProjectile;
    slot.arrowMesh.visible = isArrowProjectile;
    slot.auraMesh.visible = isSuper;
    slot.streakMesh.visible = isSuper || kind === 'arrow' || kind === 'lightning';

    vfxDirScratch.subVectors(target, origin);
    vfxDirScratch.y = 0;
    if (vfxDirScratch.lengthSq() > 1e-4) {
      slot.streakMesh.rotation.y = Math.atan2(vfxDirScratch.x, vfxDirScratch.z);
    }
  };

  const update = (dt: number) => {
    const safeDt = Math.min(dt, 0.05);
    for (let i = 0; i < pool.length; i += 1) {
      const slot = pool[i];
      if (!slot.active) continue;
      slot.elapsed += safeDt;
      const t = Math.min(1, slot.elapsed / slot.duration);
      const flightT = Math.min(1, t * (slot.isSuper ? 1.35 : 1.25));

      prevArrowPosScratch.copy(slot.boltMesh.position);
      slot.boltMesh.position.lerpVectors(slot.origin, slot.target, flightT);
      const startHeight = slot.kind === 'arrow' ? 1.38 : 1.08;
      const arcHeight = slot.kind === 'arrow' ? 0.16 : slot.isSuper ? 0.85 : 0.45;
      slot.boltMesh.position.y += startHeight * (1 - flightT * 0.12) + Math.sin(flightT * Math.PI) * arcHeight;

      if (slot.kind === 'arrow' && slot.arrowMesh.visible) {
        slot.arrowMesh.position.copy(slot.boltMesh.position);
        vfxDirScratch.subVectors(slot.target, slot.origin);
        vfxDirScratch.y = (0.16 - flightT * 0.32) * arcHeight;
        if (vfxDirScratch.lengthSq() > 1e-4) {
          vfxDirScratch.normalize();
          slot.arrowMesh.quaternion.setFromUnitVectors(zForwardScratch, vfxDirScratch);
        }
        const arrowScale = slot.isSuper ? 1.35 : 1.05;
        slot.arrowMesh.scale.setScalar(arrowScale);
        const op = Math.max(0, 1 - t * 0.85);
        slot.arrowShaftMat.opacity = op;
        slot.arrowTipMat.opacity = op;
        slot.arrowFletchMat.opacity = op * 0.9;
      } else {
        const boltScale = (slot.isSuper ? 1.45 : 1.0) + Math.sin(t * Math.PI) * (slot.isSuper ? 1.05 : 0.7);
        slot.boltMesh.scale.setScalar(boltScale);
        (slot.boltMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - t * 0.95);
      }

      if (slot.streakMesh.visible) {
        slot.streakMesh.position.copy(slot.boltMesh.position);
        slot.streakMesh.scale.set(
          slot.isSuper ? 1.35 : slot.kind === 'arrow' ? 0.45 : 0.85,
          slot.isSuper ? 1.35 : slot.kind === 'arrow' ? 0.45 : 0.85,
          (slot.isSuper ? 1.75 : 1.0) * (1 - t * 0.35),
        );
        (slot.streakMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          (1 - t) * (slot.kind === 'arrow' ? 0.55 : 0.92),
        );
      }

      if (slot.auraMesh.visible) {
        slot.auraMesh.position.set(slot.origin.x, 0.08 + t * 0.25, slot.origin.z);
        slot.auraMesh.scale.setScalar(1.0 + t * 2.4);
        slot.auraMesh.rotation.z = slot.elapsed * 4.5;
        (slot.auraMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.85);
      }

      const maxRingScale = slot.isSuper
        ? 4.6
        : slot.kind === 'lightning' || slot.kind === 'chakra'
          ? 3.6
          : 2.5;
      const impactScale = 0.65 + t * maxRingScale;
      slot.ringMesh.position.set(slot.target.x, 0.14 + t * (slot.isSuper ? 0.65 : 0.4), slot.target.z);
      slot.ringMesh.scale.setScalar(impactScale);
      (slot.ringMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.92);

      if (t >= 1) {
        slot.active = false;
        slot.ringMesh.visible = false;
        slot.auraMesh.visible = false;
        slot.boltMesh.visible = false;
        slot.streakMesh.visible = false;
        slot.arrowMesh.visible = false;
      }
    }
  };

  const dispose = () => {
    ringGeo.dispose();
    auraGeo.dispose();
    boltGeo.dispose();
    streakGeo.dispose();
    arrowShaftGeo.dispose();
    arrowTipGeo.dispose();
    arrowFletchGeo.dispose();
    pool.forEach((slot) => {
      (slot.ringMesh.material as THREE.Material).dispose();
      (slot.auraMesh.material as THREE.Material).dispose();
      (slot.boltMesh.material as THREE.Material).dispose();
      (slot.streakMesh.material as THREE.Material).dispose();
      slot.arrowShaftMat.dispose();
      slot.arrowTipMat.dispose();
      slot.arrowFletchMat.dispose();
      scene.remove(slot.ringMesh, slot.auraMesh, slot.boltMesh, slot.streakMesh, slot.arrowMesh);
    });
  };

  return {spawnEffect, update, dispose};
}
