import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {ShaderPass} from 'three/examples/jsm/postprocessing/ShaderPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {buildColiseumEnvironment, type ColiseumEnvironmentHandle} from '@/src/lib/arena3d/coliseumScene';
import {
  buildArticulatedCharacter,
  createArenaVfxPool,
  type ArenaVfxPoolHandle,
  type ArticulatedCharacterRig,
  type CharacterAnimState,
  type CharacterModelLoadState,
} from '@/src/lib/arena3d/characterRig3d';
import {
  createArenaParticleSystem,
  createRibbonTrail,
  resolveCombatPalette,
  type ArenaParticleSystemHandle,
} from '@/src/lib/arena3d/arenaVfxEngine';
import {getArenaPerfProfile, scheduleAfterSoftwareDraw} from '@/src/lib/arena3d/perfConfig';
import type {ArenaAbilitySlot, ArenaCameraPreset} from '@/src/lib/types';

/**
 * Lightweight linear-HDR cinematic color grading + subtle vignette + impact-gated radial edge motion blur.
 * `uMotionBlur` stays strictly 0.0 during normal play and briefly pulses on heavy hits/superpowers.
 * OutputPass runs afterward so ACESFilmicToneMapping + linear->sRGB happens exactly once.
 */
const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: {value: null},
    uMotionBlur: {value: 0.0},
    uVignette: {value: 0.18},
    uSaturation: {value: 1.12},
    uContrast: {value: 1.07},
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uMotionBlur;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - vec2(0.5);
      float dist = length(centered);
      vec3 col;

      if (uMotionBlur > 0.002) {
        // Restrained edge-weighted radial smear (preserves crisp center & fighters)
        float edgeMask = smoothstep(0.20, 0.72, dist);
        vec2 dir = centered * (uMotionBlur * edgeMask * 0.022);
        col = texture2D(tDiffuse, vUv).rgb * 0.36;
        col += texture2D(tDiffuse, vUv - dir * 0.6).rgb * 0.22;
        col += texture2D(tDiffuse, vUv - dir * 1.25).rgb * 0.17;
        col += texture2D(tDiffuse, vUv - dir * 1.9).rgb * 0.11;
        col += texture2D(tDiffuse, vUv + dir * 0.55).rgb * 0.14;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Warm golden-hour sunlit highlights / cool blue-slate canyon shadow split tone
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 warmHigh = vec3(1.05, 1.01, 0.94);
      vec3 coolShadow = vec3(0.93, 0.97, 1.05);
      col *= mix(coolShadow, warmHigh, smoothstep(0.06, 0.65, luma));

      // Gentle filmic contrast shaping around mid-grey pivot in linear space
      col = max((col - vec3(0.18)) * uContrast + vec3(0.18), vec3(0.0));

      // Balanced saturation lift without neon clipping
      float gradedLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(gradedLuma), col, uSaturation);

      // Soft cinematic corner vignette
      float vig = 1.0 - smoothstep(0.44, 0.96, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

export type MotionCamStatus =
  | 'disabled'
  | 'probing'
  | 'active'
  | 'needs-permission'
  | 'denied'
  | 'unavailable';

export interface MiniMapNormalizedCoords {
  hx: number;
  hz: number;
  ox: number;
  oz: number;
}

export interface Arena3DViewportHandle {
  setCameraPreset: (preset: ArenaCameraPreset) => void;
  triggerPlayerAnim: (
    anim: CharacterAnimState,
    vfxKind?: ArenaAbilitySlot['vfxKind'],
    accentHex?: string,
    deferImpact?: boolean,
  ) => void;
  triggerOpponentAnim: (
    anim: CharacterAnimState,
    vfxKind?: ArenaAbilitySlot['vfxKind'],
    accentHex?: string,
  ) => void;
  triggerJump: () => void;
  triggerScreenShake: (strength?: number) => void;
  showDamagePopup: (
    target: 'hero' | 'opponent',
    label: string,
    tone?: 'damage' | 'super' | 'blocked' | 'miss' | 'cancel',
  ) => void;
  setVirtualMove: (x: number, y: number) => void;
  setManualDefending: (active: boolean) => void;
  getDistance: () => number;
  getPositions: () => {hx: number; hz: number; ox: number; oz: number; hRotY: number; oRotY: number};
  isPlayerDefending: () => boolean;
  setRemoteOpponentState: (state: {
    x: number;
    z: number;
    rotY?: number;
    anim?: CharacterAnimState;
    defending?: boolean;
  }) => void;
  setHeroPositionImmediate: (x: number, z: number) => void;
  enableMotionCamera: () => Promise<MotionCamStatus>;
  disableMotionCamera: () => void;
  recalibrateMotionCamera: () => void;
  resetChaseCamera: () => void;
  toggleBattlePerspective: () => 'chase' | 'firstPerson';
}

interface DamagePopupItem {
  id: number;
  target: 'hero' | 'opponent';
  label: string;
  tone: 'damage' | 'super' | 'blocked' | 'miss' | 'cancel';
  createdAtMs: number;
}

interface Arena3DViewportProps {
  matchId: string | null;
  heroId: string;
  heroName: string;
  heroStage: 1 | 2 | 3;
  heroAuraHex?: string | null;
  heroHp: number;
  maxHp: number;
  heroLevel?: number;
  opponentId: string;
  opponentName: string;
  opponentStage?: 1 | 2 | 3;
  opponentHp: number;
  matchStatus: 'idle' | 'active' | 'victory' | 'defeat' | 'draw';
  paused: boolean;
  cameraPreset: ArenaCameraPreset;
  aiAttackIntervalMs?: number;
  remoteOpponentMode?: boolean;
  onDistanceUpdate?: (distance: number, miniMap?: MiniMapNormalizedCoords) => void;
  onCameraPresetSync?: (preset: ArenaCameraPreset) => void;
  onAiAttackWindow?: (distance: number, playerDefending: boolean) => void;
  onLocalMoveSample?: (sample: {
    hx: number;
    hz: number;
    rotY: number;
    anim: CharacterAnimState;
    defending: boolean;
  }) => void;
  onMotionStatusChange?: (status: MotionCamStatus) => void;
}

function shortestAngleDeg(current: number, base: number): number {
  let d = (current - base) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function applyDeadZone(val: number, deadZone: number): number {
  if (Math.abs(val) <= deadZone) return 0;
  return val - Math.sign(val) * deadZone;
}

function getScreenOrientationAngle(): number {
  const angle =
    typeof window !== 'undefined'
      ? (window.screen?.orientation?.angle ??
          (window as unknown as {orientation?: number}).orientation ??
          0)
      : 0;
  return ((angle % 360) + 360) % 360;
}

interface DeviceOrientationWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}



export const Arena3DViewport = forwardRef<Arena3DViewportHandle, Arena3DViewportProps>(
  function Arena3DViewport(
    {
      matchId,
      heroId,
      heroName,
      heroStage,
      heroAuraHex,
      heroHp,
      maxHp,
      opponentId,
      opponentName,
      opponentStage,
      opponentHp,
      matchStatus,
      paused,
      cameraPreset,
      aiAttackIntervalMs = 2800,
      remoteOpponentMode = false,
      onDistanceUpdate,
      onCameraPresetSync,
      onAiAttackWindow,
      onLocalMoveSample,
      onMotionStatusChange,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const heroLabelRef = useRef<HTMLDivElement | null>(null);
    const oppLabelRef = useRef<HTMLDivElement | null>(null);
    const heroPopupRef = useRef<HTMLDivElement | null>(null);
    const oppPopupRef = useRef<HTMLDivElement | null>(null);

    const [sceneReady, setSceneReady] = useState(false);
    const [webglFailed, setWebglFailed] = useState(false);
    const [contextVersion, setContextVersion] = useState(0);
    const [popups, setPopups] = useState<DamagePopupItem[]>([]);
    const [heroModelState, setHeroModelState] = useState<CharacterModelLoadState>({status: 'ready'});
    const [oppModelState, setOppModelState] = useState<CharacterModelLoadState>({status: 'ready'});
    const popupSeqRef = useRef(1);
    const popupTimerRef = useRef<number[]>([]);

    const matchStatusRef = useRef(matchStatus);
    const pausedRef = useRef(paused);
    const aiIntervalRef = useRef(aiAttackIntervalMs);
    const cameraPresetRef = useRef(cameraPreset);
    const matchIdRef = useRef(matchId);
    const heroIdRef = useRef(heroId);
    const opponentIdRef = useRef(opponentId);
    opponentIdRef.current = opponentId;
    const remoteOppModeRef = useRef(remoteOpponentMode);
    const onDistanceRef = useRef(onDistanceUpdate);
    const onCameraSyncRef = useRef(onCameraPresetSync);
    const onAiWindowRef = useRef(onAiAttackWindow);
    const onLocalMoveSampleRef = useRef(onLocalMoveSample);
    const onMotionStatusRef = useRef(onMotionStatusChange);
    const remoteOppTargetRef = useRef<{
      x: number;
      z: number;
      rotY: number;
      anim: CharacterAnimState;
      defending: boolean;
      initialized: boolean;
    }>({x: 2.7, z: -0.65, rotY: -Math.PI * 0.5, anim: 'idle', defending: false, initialized: false});

    useEffect(() => {
      matchStatusRef.current = matchStatus;
    }, [matchStatus]);
    useEffect(() => {
      pausedRef.current = paused;
      if (!paused) {
        gyroRef.current.needsBaseline = true;
      }
    }, [paused]);
    useEffect(() => {
      aiIntervalRef.current = aiAttackIntervalMs;
    }, [aiAttackIntervalMs]);
    useEffect(() => {
      cameraPresetRef.current = cameraPreset;
    }, [cameraPreset]);
    useEffect(() => {
      matchIdRef.current = matchId;
    }, [matchId]);
    useEffect(() => {
      heroIdRef.current = heroId;
    }, [heroId]);
    useEffect(() => {
      remoteOppModeRef.current = remoteOpponentMode;
    }, [remoteOpponentMode]);
    useEffect(() => {
      onDistanceRef.current = onDistanceUpdate;
    }, [onDistanceUpdate]);
    useEffect(() => {
      onCameraSyncRef.current = onCameraPresetSync;
    }, [onCameraPresetSync]);
    useEffect(() => {
      onAiWindowRef.current = onAiAttackWindow;
    }, [onAiAttackWindow]);
    useEffect(() => {
      onLocalMoveSampleRef.current = onLocalMoveSample;
    }, [onLocalMoveSample]);
    useEffect(() => {
      onMotionStatusRef.current = onMotionStatusChange;
    }, [onMotionStatusChange]);

    useEffect(() => {
      return () => {
        popupTimerRef.current.forEach((id) => window.clearTimeout(id));
        popupTimerRef.current = [];
      };
    }, []);

    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const perfRef = useRef<ReturnType<typeof getArenaPerfProfile> | null>(null);
    const envRef = useRef<ColiseumEnvironmentHandle | null>(null);
    const heroRigRef = useRef<ArticulatedCharacterRig | null>(null);
    const oppRigRef = useRef<ArticulatedCharacterRig | null>(null);
    const heroFloorRingRef = useRef<THREE.Mesh | null>(null);
    const oppFloorRingRef = useRef<THREE.Mesh | null>(null);
    const vfxRef = useRef<ArenaVfxPoolHandle | null>(null);
    const particlesRef = useRef<ArenaParticleSystemHandle | null>(null);
    const motionBlurKickRef = useRef<number>(0);
    const pendingHeroImpactRef = useRef<{
      vfxKind: ArenaAbilitySlot['vfxKind'];
      accentHex: string;
      isSuperpower: boolean;
    } | null>(null);
    const prevHeroKeyRef = useRef<string | null>(null);
    const prevOppKeyRef = useRef<string | null>(null);
    const introReturnedRef = useRef(!matchId);
    const introRemainingRef = useRef(matchId ? 1.35 : 0);
    const aiTimerMsRef = useRef(0);

    const virtualMoveRef = useRef({x: 0, y: 0});
    const manualDefendRef = useRef(false);
    const keyStateRef = useRef({
      w: false,
      s: false,
      a: false,
      d: false,
      shift: false,
      guard: false,
    });
    const distanceRef = useRef(5.6);

    const gyroRef = useRef<{
      enabled: boolean;
      status: MotionCamStatus;
      hasSample: boolean;
      needsBaseline: boolean;
      dragging: boolean;
      baseAlpha: number;
      baseBeta: number;
      baseGamma: number;
      anchorYaw: number;
      anchorPitch: number;
      targetYawOffset: number;
      targetPitchOffset: number;
      probeTimer: number | null;
      cleanupListener: (() => void) | null;
    }>({
      enabled: false,
      status: 'disabled',
      hasSample: false,
      needsBaseline: true,
      dragging: false,
      baseAlpha: 0,
      baseBeta: 0,
      baseGamma: 0,
      anchorYaw: Math.PI * 0.5,
      anchorPitch: 0.34,
      targetYawOffset: 0,
      targetPitchOffset: 0,
      probeTimer: null,
      cleanupListener: null,
    });

    const reportMotionStatus = (status: MotionCamStatus) => {
      if (gyroRef.current.status !== status) {
        gyroRef.current.status = status;
        onMotionStatusRef.current?.(status);
      }
    };

    const stopMotionListener = () => {
      if (gyroRef.current.probeTimer !== null) {
        window.clearTimeout(gyroRef.current.probeTimer);
        gyroRef.current.probeTimer = null;
      }
      if (gyroRef.current.cleanupListener) {
        gyroRef.current.cleanupListener();
        gyroRef.current.cleanupListener = null;
      }
      gyroRef.current.enabled = false;
      gyroRef.current.hasSample = false;
      gyroRef.current.targetYawOffset = 0;
      gyroRef.current.targetPitchOffset = 0;
    };

    const startMotionListener = (): MotionCamStatus => {
      if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
        reportMotionStatus('unavailable');
        return 'unavailable';
      }

      stopMotionListener();
      const g = gyroRef.current;
      g.enabled = true;
      g.needsBaseline = true;
      g.hasSample = false;

      const onOrientation = (ev: DeviceOrientationEvent) => {
        if (!g.enabled) return;
        const alpha = typeof ev.alpha === 'number' && Number.isFinite(ev.alpha) ? ev.alpha : null;
        const beta = typeof ev.beta === 'number' && Number.isFinite(ev.beta) ? ev.beta : null;
        const gamma = typeof ev.gamma === 'number' && Number.isFinite(ev.gamma) ? ev.gamma : null;
        if (alpha === null && beta === null && gamma === null) return;

        if (!g.hasSample) {
          g.hasSample = true;
          if (g.probeTimer !== null) {
            window.clearTimeout(g.probeTimer);
            g.probeTimer = null;
          }
          reportMotionStatus('active');
        }

        if (
          document.hidden ||
          pausedRef.current ||
          matchStatusRef.current !== 'active' ||
          (cameraPresetRef.current !== 'chase' && cameraPresetRef.current !== 'firstPerson') ||
          g.dragging
        ) {
          return;
        }

        const safeA = alpha ?? 0;
        const safeB = beta ?? 0;
        const safeG = gamma ?? 0;
        const env = envRef.current;

        if (g.needsBaseline) {
          g.baseAlpha = safeA;
          g.baseBeta = safeB;
          g.baseGamma = safeG;
          if (env) {
            const cur = env.getChaseOrbit();
            g.anchorYaw = cur.yaw;
            g.anchorPitch = cur.pitch;
          }
          g.targetYawOffset = 0;
          g.targetPitchOffset = 0;
          g.needsBaseline = false;
          return;
        }

        const screenAngle = getScreenOrientationAngle();
        const rawYawDeg =
          alpha !== null
            ? shortestAngleDeg(safeA, g.baseAlpha)
            : screenAngle === 90 || screenAngle === 270
              ? safeB - g.baseBeta
              : safeG - g.baseGamma;

        let rawPitchDeg = 0;
        if (screenAngle === 90) {
          rawPitchDeg = -(safeG - g.baseGamma);
        } else if (screenAngle === 270) {
          rawPitchDeg = safeG - g.baseGamma;
        } else if (screenAngle === 180) {
          rawPitchDeg = -(safeB - g.baseBeta);
        } else {
          rawPitchDeg = safeB - g.baseBeta;
        }

        const deadYaw = applyDeadZone(rawYawDeg, 1.6);
        const deadPitch = applyDeadZone(rawPitchDeg, 1.6);

        const isFp = cameraPresetRef.current === 'firstPerson';
        const yawSensitivity = isFp ? 0.019 : 0.022;
        const pitchSensitivity = isFp ? 0.014 : 0.013;
        g.targetYawOffset = deadYaw * yawSensitivity;
        g.targetPitchOffset = isFp
          ? THREE.MathUtils.clamp(deadPitch * pitchSensitivity, -0.42, 0.5)
          : THREE.MathUtils.clamp(-deadPitch * pitchSensitivity, -0.35, 0.45);
      };

      const onScreenOrientChange = () => {
        gyroRef.current.needsBaseline = true;
      };

      window.addEventListener('deviceorientation', onOrientation, true);
      window.addEventListener('orientationchange', onScreenOrientChange);
      g.cleanupListener = () => {
        window.removeEventListener('deviceorientation', onOrientation, true);
        window.removeEventListener('orientationchange', onScreenOrientChange);
      };

      g.probeTimer = window.setTimeout(() => {
        if (g.enabled && !g.hasSample) {
          stopMotionListener();
          reportMotionStatus('unavailable');
        }
      }, 1500);

      reportMotionStatus('probing');
      return 'probing';
    };

    const enableMotionCamera = async (): Promise<MotionCamStatus> => {
      if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
        reportMotionStatus('unavailable');
        return 'unavailable';
      }
      const DevOrient = window.DeviceOrientationEvent as unknown as DeviceOrientationWithPermission;
      if (typeof DevOrient?.requestPermission === 'function') {
        try {
          const perm = await DevOrient.requestPermission();
          if (perm !== 'granted') {
            stopMotionListener();
            reportMotionStatus('denied');
            return 'denied';
          }
        } catch {
          stopMotionListener();
          reportMotionStatus('denied');
          return 'denied';
        }
      }
      return startMotionListener();
    };

    const disableMotionCamera = () => {
      stopMotionListener();
      reportMotionStatus('disabled');
    };

    const recalibrateMotionCamera = () => {
      const g = gyroRef.current;
      g.needsBaseline = true;
      g.targetYawOffset = 0;
      g.targetPitchOffset = 0;
      if (envRef.current) {
        const cur = envRef.current.getChaseOrbit();
        g.anchorYaw = cur.yaw;
        g.anchorPitch = cur.pitch;
      }
    };

    // Detect mobile motion capability cleanly on mount (auto-arm only on touch devices without iOS gate)
    useEffect(() => {
      if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
        reportMotionStatus('unavailable');
        return;
      }
      const DevOrient = window.DeviceOrientationEvent as unknown as DeviceOrientationWithPermission;
      const isTouchCapable =
        'ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);

      if (typeof DevOrient?.requestPermission === 'function') {
        reportMotionStatus('needs-permission');
      } else if (isTouchCapable) {
        startMotionListener();
      } else {
        reportMotionStatus('disabled');
      }

      return () => {
        stopMotionListener();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        setCameraPreset: (preset) => {
          const heroPos = heroRigRef.current?.root.position;
          const oppPos = oppRigRef.current?.root.position;
          envRef.current?.setCameraPreset(preset, heroPos, oppPos);
          heroRigRef.current?.setFirstPersonHidden(preset === 'firstPerson');
          if (heroFloorRingRef.current) {
            heroFloorRingRef.current.visible = preset !== 'firstPerson';
          }
          if (preset === 'firstPerson' && heroLabelRef.current) {
            heroLabelRef.current.style.opacity = '0';
          }
          gyroRef.current.needsBaseline = true;
        },
        triggerPlayerAnim: (anim, vfxKind, accentHex = '#F59E0B', deferImpact = true) => {
          const hRig = heroRigRef.current;
          const oRig = oppRigRef.current;
          if (!hRig) return;
          const isRam = heroIdRef.current === 'shri-ram';
          const isSuperpower =
            anim === 'superpower_1' || anim === 'superpower_2' || anim === 'superpower_3';
          const isSuper = anim === 'attack_super' || isSuperpower;
          const dur =
            anim === 'superpower_3'
              ? 1.38
              : anim === 'superpower_2'
                ? isRam
                  ? 1.22
                  : 1.18
                : anim === 'superpower_1'
                  ? isRam
                    ? 1.12
                    : 1.05
                  : anim === 'attack_super'
                    ? isRam
                      ? 0.88
                      : 0.8
                    : anim === 'attack_basic'
                      ? isRam
                        ? 0.72
                        : 0.56
                      : 0.45;
          hRig.setAnimState(anim, dur);

          const isAttack =
            anim === 'attack_basic' || anim === 'attack_super' || isSuperpower;
          const usesCharacterVfxRig = heroIdRef.current === 'bhima' || isRam;
          if (isAttack && deferImpact) {
            pendingHeroImpactRef.current =
              vfxKind && !(usesCharacterVfxRig && isSuperpower)
                ? {
                    vfxKind:
                      heroIdRef.current === 'bhima' && !isSuperpower && vfxKind === 'flame'
                        ? 'slash'
                        : vfxKind,
                    accentHex: isRam ? '#A855F7' : heroIdRef.current === 'bhima' ? '#D97706' : accentHex,
                    isSuperpower,
                  }
                : null;
          } else if (vfxKind && oRig && vfxRef.current) {
            const safeVfx =
              heroIdRef.current === 'bhima' && !isSuperpower && vfxKind === 'flame'
                ? 'slash'
                : vfxKind;
            if (!(usesCharacterVfxRig && isSuperpower)) {
              vfxRef.current.spawnEffect(hRig.root.position, oRig.root.position, safeVfx, accentHex, {
                isSuper: isSuper && !usesCharacterVfxRig,
                heroId: heroIdRef.current,
              });
            }
            if (isSuper) {
              envRef.current?.setAbilityCameraKick(anim === 'superpower_3' ? 0.96 : 0.58);
              envRef.current?.triggerScreenShake(anim === 'superpower_3' ? 0.44 : 0.26);
              motionBlurKickRef.current = Math.max(motionBlurKickRef.current, anim === 'superpower_3' ? 0.85 : 0.55);
            } else if (anim === 'attack_basic') {
              envRef.current?.setAbilityCameraKick(0.24);
              envRef.current?.triggerScreenShake(0.14);
            }
            if (particlesRef.current) {
              particlesRef.current.spawnImpactBurst(oRig.root.position, heroIdRef.current, {
                intensity: isSuperpower ? 'superpower' : isSuper ? 'heavy' : 'light',
                accentHex,
              });
            }
          }
        },
        triggerOpponentAnim: (anim, vfxKind, accentHex = '#EF4444') => {
          const hRig = heroRigRef.current;
          const oRig = oppRigRef.current;
          if (!oRig) return;
          const isSuperpower =
            anim === 'superpower_1' || anim === 'superpower_2' || anim === 'superpower_3';
          const isSuper = anim === 'attack_super' || isSuperpower;
          const dur =
            anim === 'superpower_3'
              ? 1.38
              : anim === 'superpower_2'
                ? 1.22
                : anim === 'superpower_1'
                  ? 1.12
                  : isSuper
                    ? 0.88
                    : anim === 'attack_basic'
                      ? 0.72
                      : 0.45;
          oRig.setAnimState(anim, dur);
          const usesOppCharacterVfxRig =
            opponentIdRef.current === 'bhima' || opponentIdRef.current === 'shri-ram';
          if (vfxKind && hRig && vfxRef.current && !(usesOppCharacterVfxRig && isSuperpower)) {
            vfxRef.current.spawnEffect(oRig.root.position, hRig.root.position, vfxKind, accentHex, {
              isSuper: isSuper && !usesOppCharacterVfxRig,
              heroId: opponentIdRef.current,
            });
          }
          if (hRig && particlesRef.current && (anim === 'attack_basic' || isSuper)) {
            particlesRef.current.spawnImpactBurst(hRig.root.position, opponentIdRef.current, {
              intensity: isSuperpower ? 'superpower' : isSuper ? 'heavy' : 'light',
              accentHex,
            });
          }
          if (anim === 'hit') {
            envRef.current?.triggerScreenShake(0.18);
          }
        },
        triggerJump: () => {
          if (matchStatusRef.current === 'active' && !pausedRef.current && introReturnedRef.current) {
            if (heroRigRef.current?.triggerJump()) {
              envRef.current?.setAbilityCameraKick(0.34);
            }
          }
        },
        triggerScreenShake: (strength = 0.25) => {
          envRef.current?.triggerScreenShake(strength);
        },
        showDamagePopup: (target, label, tone = 'damage') => {
          const id = popupSeqRef.current++;
          setPopups((prev) => [...prev.slice(-4), {id, target, label, tone, createdAtMs: Date.now()}]);
          const t = window.setTimeout(() => {
            setPopups((prev) => prev.filter((p) => p.id !== id));
          }, 950);
          popupTimerRef.current.push(t);
        },
        setVirtualMove: (x, y) => {
          virtualMoveRef.current.x = Math.max(-1, Math.min(1, x));
          virtualMoveRef.current.y = Math.max(-1, Math.min(1, y));
        },
        setManualDefending: (active) => {
          manualDefendRef.current = active;
        },
        getDistance: () => distanceRef.current,
        getPositions: () => {
          const h = heroRigRef.current?.root;
          const o = oppRigRef.current?.root;
          return {
            hx: Number((h?.position.x ?? -2.7).toFixed(2)),
            hz: Number((h?.position.z ?? 0.65).toFixed(2)),
            ox: Number((o?.position.x ?? 2.7).toFixed(2)),
            oz: Number((o?.position.z ?? -0.65).toFixed(2)),
            hRotY: Number((h?.rotation.y ?? Math.PI * 0.5).toFixed(3)),
            oRotY: Number((o?.rotation.y ?? -Math.PI * 0.5).toFixed(3)),
          };
        },
        isPlayerDefending: () => manualDefendRef.current || keyStateRef.current.guard,
        setRemoteOpponentState: (state) => {
          remoteOppTargetRef.current.x = state.x;
          remoteOppTargetRef.current.z = state.z;
          if (typeof state.rotY === 'number') {
            remoteOppTargetRef.current.rotY = state.rotY;
          }
          if (state.anim) {
            remoteOppTargetRef.current.anim = state.anim;
          }
          if (typeof state.defending === 'boolean') {
            remoteOppTargetRef.current.defending = state.defending;
          }
          remoteOppTargetRef.current.initialized = true;
        },
        setHeroPositionImmediate: (x, z) => {
          if (heroRigRef.current) {
            heroRigRef.current.root.position.x = x;
            heroRigRef.current.root.position.z = z;
          }
        },
        enableMotionCamera,
        disableMotionCamera,
        recalibrateMotionCamera,
        resetChaseCamera: () => {
          const heroPos = heroRigRef.current?.root.position;
          const oppPos = oppRigRef.current?.root.position;
          envRef.current?.resetChaseOrbit(heroPos, oppPos);
          recalibrateMotionCamera();
        },
        toggleBattlePerspective: () => {
          const next: 'chase' | 'firstPerson' =
            cameraPresetRef.current === 'firstPerson' ? 'chase' : 'firstPerson';
          cameraPresetRef.current = next;
          const heroPos = heroRigRef.current?.root.position;
          const oppPos = oppRigRef.current?.root.position;
          envRef.current?.setCameraPreset(next, heroPos, oppPos);
          heroRigRef.current?.setFirstPersonHidden(next === 'firstPerson');
          if (heroFloorRingRef.current) {
            heroFloorRingRef.current.visible = next !== 'firstPerson';
          }
          if (next === 'firstPerson' && heroLabelRef.current) {
            heroLabelRef.current.style.opacity = '0';
          }
          gyroRef.current.needsBaseline = true;
          onCameraSyncRef.current?.(next);
          return next;
        },
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    );

    useEffect(() => {
      if (!envRef.current) return;
      envRef.current.setCameraPreset(
        cameraPreset,
        heroRigRef.current?.root.position,
        oppRigRef.current?.root.position,
      );
      heroRigRef.current?.setFirstPersonHidden(cameraPreset === 'firstPerson');
      if (heroFloorRingRef.current) {
        heroFloorRingRef.current.visible = cameraPreset !== 'firstPerson';
      }
      if (cameraPreset === 'firstPerson' && heroLabelRef.current) {
        heroLabelRef.current.style.opacity = '0';
      }
      gyroRef.current.needsBaseline = true;
    }, [cameraPreset]);

    useEffect(() => {
      const hRig = heroRigRef.current;
      const oRig = oppRigRef.current;
      if (!hRig || !oRig) return;

      const applyEndPose = () => {
        if (matchStatusRef.current !== matchStatus) return;
        if (
          (matchStatus === 'victory' || matchStatus === 'defeat' || matchStatus === 'draw') &&
          cameraPresetRef.current === 'firstPerson'
        ) {
          cameraPresetRef.current = 'chase';
          hRig.setFirstPersonHidden(false);
          if (heroFloorRingRef.current) heroFloorRingRef.current.visible = true;
          onCameraSyncRef.current?.('chase');
        }
        if (matchStatus === 'victory') {
          hRig.setShieldActive(false);
          oRig.setShieldActive(false);
          hRig.setAnimState('victory', 120);
          oRig.setAnimState('defeat', 120);
          envRef.current?.frameFightEnd(oRig.root.position, hRig.root.position);
        } else if (matchStatus === 'defeat') {
          hRig.setShieldActive(false);
          oRig.setShieldActive(false);
          hRig.setAnimState('defeat', 120);
          oRig.setAnimState('victory', 120);
          envRef.current?.frameFightEnd(hRig.root.position, oRig.root.position);
        } else if (matchStatus === 'draw') {
          hRig.setShieldActive(false);
          oRig.setShieldActive(false);
          hRig.setAnimState('idle', 10);
          oRig.setAnimState('idle', 10);
        } else if (matchStatus === 'active') {
          if (hRig.getAnimState() === 'defeat' || hRig.getAnimState() === 'victory') {
            hRig.setAnimState('idle', 0);
          }
          if (oRig.getAnimState() === 'defeat' || oRig.getAnimState() === 'victory') {
            oRig.setAnimState('idle', 0);
          }
          envRef.current?.setCameraPreset(
            cameraPresetRef.current,
            hRig.root.position,
            oRig.root.position,
          );
        }
      };

      if (matchStatus === 'victory' || matchStatus === 'defeat') {
        const hState = hRig.getAnimState();
        const oState = oRig.getAnimState();
        const delayMs =
          hState === 'superpower_3' || oState === 'superpower_3'
            ? 1450
            : hState === 'superpower_2' || oState === 'superpower_2'
              ? 1280
              : hState === 'superpower_1' || oState === 'superpower_1'
                ? 1180
                : hState === 'attack_super' || oState === 'attack_super'
                  ? 820
                  : hState === 'attack_basic' || oState === 'attack_basic'
                    ? 600
                    : 0;
        if (delayMs > 0) {
          const timer = window.setTimeout(applyEndPose, delayMs);
          return () => window.clearTimeout(timer);
        }
      }
      applyEndPose();
    }, [matchStatus]);

    // Keyboard controls: WASD / Arrows move, Shift sprint, Space / J jump, G guard
    useEffect(() => {
      const onKey = (down: boolean) => (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        const k = e.key.toLowerCase();
        if (k === 'w' || e.key === 'ArrowUp') keyStateRef.current.w = down;
        else if (k === 's' || e.key === 'ArrowDown') keyStateRef.current.s = down;
        else if (k === 'a' || e.key === 'ArrowLeft') keyStateRef.current.a = down;
        else if (k === 'd' || e.key === 'ArrowRight') keyStateRef.current.d = down;
        else if (e.key === 'Shift') keyStateRef.current.shift = down;
        else if (k === 'g') keyStateRef.current.guard = down;
        else if ((e.code === 'Space' || k === 'j') && down) {
          if (matchStatusRef.current === 'active' && !pausedRef.current) {
            e.preventDefault();
            if (heroRigRef.current?.triggerJump()) {
              envRef.current?.setAbilityCameraKick(0.34);
            }
          }
        }
      };
      const handleDown = onKey(true);
      const handleUp = onKey(false);
      const handleBlur = () => {
        keyStateRef.current = {
          w: false,
          s: false,
          a: false,
          d: false,
          shift: false,
          guard: false,
        };
      };
      window.addEventListener('keydown', handleDown);
      window.addEventListener('keyup', handleUp);
      window.addEventListener('blur', handleBlur);
      return () => {
        window.removeEventListener('keydown', handleDown);
        window.removeEventListener('keyup', handleUp);
        window.removeEventListener('blur', handleBlur);
      };
    }, []);

    // 1. Long-lived WebGL Coliseum, VFX Pool & MOBA Combat Loop (rebuilt only on mount / context restoration)
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      setSceneReady(false);
      setWebglFailed(false);

      const perf = getArenaPerfProfile(1.75);
      perfRef.current = perf;
      if (!perf.webglSupported) {
        setWebglFailed(true);
        return;
      }
      const isSoftwareGl = perf.isSoftwareGl;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: perf.antialias,
          powerPreference: 'high-performance',
          alpha: false,
        });
      } catch {
        setWebglFailed(true);
        return;
      }
      rendererRef.current = renderer;

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perf.maxDpr));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.shadowMap.enabled = perf.shadowsEnabled;
      renderer.shadowMap.type = perf.shadowMapType;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.touchAction = 'none';

      const width = Math.max(container.clientWidth, 320);
      const height = Math.max(container.clientHeight, 260);
      renderer.setSize(width, height, false);
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      sceneRef.current = scene;
      const camera = new THREE.PerspectiveCamera(48, width / height, 0.2, 260);
      cameraRef.current = camera;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 4.0;
      controls.maxDistance = 26;
      controls.maxPolarAngle = Math.PI * 0.475;
      controls.minPolarAngle = 0.16;

      const env = buildColiseumEnvironment(scene, camera, controls, renderer, perf);
      envRef.current = env;

      const onControlStart = () => {
        if (!env.isPlayerViewActive()) {
          env.cancelPresetTransition();
        }
      };
      controls.addEventListener('start', onControlStart);

      // Single-finger canvas drag look in 3rd-Person Chase and 1st-Person modes (isolated to WebGL canvas, never touches HUD/joystick)
      let chaseDragPointerId: number | null = null;
      let lastDragX = 0;
      let lastDragY = 0;

      const onCanvasPointerDown = (e: PointerEvent) => {
        if (!env.isPlayerViewActive()) return;
        if (chaseDragPointerId !== null) return;
        chaseDragPointerId = e.pointerId;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        gyroRef.current.dragging = true;
        try {
          renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // Ignore unsupported pointer capture
        }
      };

      const onCanvasPointerMove = (e: PointerEvent) => {
        if (chaseDragPointerId !== e.pointerId || !env.isPlayerViewActive()) return;
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        const isFp = env.isFirstPersonActive();
        env.nudgeChaseOrbit(-dx * (isFp ? 0.0055 : 0.0065), dy * (isFp ? 0.0042 : 0.0045));
      };

      const endCanvasDrag = (e: PointerEvent) => {
        if (chaseDragPointerId !== e.pointerId) return;
        chaseDragPointerId = null;
        gyroRef.current.dragging = false;
        gyroRef.current.needsBaseline = true;
        try {
          if (renderer.domElement.hasPointerCapture(e.pointerId)) {
            renderer.domElement.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore
        }
      };

      renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.addEventListener('pointermove', onCanvasPointerMove);
      renderer.domElement.addEventListener('pointerup', endCanvasDrag);
      renderer.domElement.addEventListener('pointercancel', endCanvasDrag);

      // MOBA Ground Target Rings (Blue under Player, Red under Opponent — matching HUD reference)
      const heroRingGeo = new THREE.RingGeometry(0.76, 0.94, 36);
      const heroRingMat = new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      });
      const heroFloorRing = new THREE.Mesh(heroRingGeo, heroRingMat);
      heroFloorRing.rotation.x = -Math.PI / 2;
      heroFloorRing.position.set(-2.7, 0.025, 0.65);
      scene.add(heroFloorRing);
      heroFloorRingRef.current = heroFloorRing;

      const oppRingGeo = new THREE.RingGeometry(0.76, 0.94, 36);
      const oppRingMat = new THREE.MeshBasicMaterial({
        color: '#F43F5E',
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
      });
      const oppFloorRing = new THREE.Mesh(oppRingGeo, oppRingMat);
      oppFloorRing.rotation.x = -Math.PI / 2;
      oppFloorRing.position.set(2.7, 0.025, -0.65);
      scene.add(oppFloorRing);
      oppFloorRingRef.current = oppFloorRing;

      const vfxPool = createArenaVfxPool(scene, 6);
      vfxRef.current = vfxPool;

      const particleSystem = createArenaParticleSystem({
        smokeSprite: env.pbrMaps.smokePuffSprite,
        sparkSprite: env.pbrMaps.sparkSprite,
        ambientDustCount: perf.ambientDustCount,
        maxSmokePuffs: perf.maxSmokePuffs,
        maxDebrisChips: perf.maxDebrisChips,
        maxSparks: perf.qualityTier === 'desktop-high' ? 84 : perf.qualityTier === 'mobile-balanced' ? 52 : 28,
        brazierPositions: env.brazierPositions,
        enableDynamicLight: perf.enableDynamicCombatLight,
      });
      scene.add(particleSystem.group);
      particlesRef.current = particleSystem;

      // Dynamic ribbon weapon trails (strictly active during swings/leaps — zero idle trails)
      const heroWeaponTrail = createRibbonTrail(12, '#FDE68A', 0.62);
      const oppWeaponTrail = createRibbonTrail(10, '#FCA5A5', 0.5);
      if (perf.enableRibbonTrails) {
        scene.add(heroWeaponTrail.mesh, oppWeaponTrail.mesh);
      }

      // Desktop-high selective post-processing (mobile & software GL stay direct renderer.render)
      let composer: EffectComposer | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      let gradePass: ShaderPass | null = null;
      if (perf.enablePostProcessing) {
        composer = new EffectComposer(renderer);
        composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perf.maxDpr));
        composer.setSize(width, height);
        const renderPass = new RenderPass(scene, camera);
        bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.36, 0.94);
        gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
        const outputPass = new OutputPass();
        composer.addPass(renderPass);
        composer.addPass(bloomPass);
        composer.addPass(gradePass);
        composer.addPass(outputPass);
      }

      env.setCameraPreset(cameraPresetRef.current);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      let resizeRafId = 0;
      const resizeTimers: number[] = [];
      let lastViewportW = width;
      let lastViewportH = height;

      const syncViewportSize = (rawHintW?: number, rawHintH?: number) => {
        if (disposed || contextLost) return;
        const measuredW = container.clientWidth || rawHintW || lastViewportW;
        const measuredH = container.clientHeight || rawHintH || lastViewportH;
        const w = Math.max(Math.round(measuredW), 240);
        const h = Math.max(Math.round(measuredH), 180);
        const pixelRatio = Math.min(window.devicePixelRatio || 1, perf.maxDpr);
        if (w !== lastViewportW || h !== lastViewportH || renderer.getPixelRatio() !== pixelRatio) {
          lastViewportW = w;
          lastViewportH = h;
          renderer.setPixelRatio(pixelRatio);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          if (composer) {
            composer.setPixelRatio(pixelRatio);
            composer.setSize(w, h);
          }
          if (bloomPass) {
            bloomPass.resolution.set(w, h);
          }
        }
      };

      const scheduleViewportSync = () => {
        syncViewportSize();
        if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
        resizeRafId = window.requestAnimationFrame(() => {
          resizeRafId = 0;
          syncViewportSize();
        });
        // Follow-up sync for delayed Android fullscreen / orientation layout commits
        const t1 = window.setTimeout(() => syncViewportSize(), 160);
        const t2 = window.setTimeout(() => syncViewportSize(), 360);
        resizeTimers.push(t1, t2);
      };

      const resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || contextLost) return;
        syncViewportSize(entry.contentRect.width, entry.contentRect.height);
      });
      resizeObserver.observe(container);
      window.addEventListener('resize', scheduleViewportSync);
      window.addEventListener('orientationchange', scheduleViewportSync);
      document.addEventListener('fullscreenchange', scheduleViewportSync);
      document.addEventListener('webkitfullscreenchange', scheduleViewportSync);

      const camForward = new THREE.Vector3();
      const camRight = new THREE.Vector3();
      const moveVec = new THREE.Vector3();
      const smoothVel = new THREE.Vector3();
      const oppMoveVec = new THREE.Vector3();
      const tangentVec = new THREE.Vector3();
      const projScratch = new THREE.Vector3();
      const trailPosScratch = new THREE.Vector3();
      const trailWidthScratch = new THREE.Vector3(0, 0.24, 0);
      const worldUp = new THREE.Vector3(0, 1, 0);

      let prevMs = performance.now();
      const startMs = prevMs;
      let aiStrafeDir = 1;
      let lastDistReportMs = 0;
      let firstFrameDone = false;
      let rafId = 0;
      let cancelSoftDraw: (() => void) | null = null;
      let contextLost = false;
      let disposed = false;
      let wasHeroJumping = false;
      let rollingFrameMs = 16.7;
      let ambientDustScale = 1.0;
      const maxArenaRadius = env.fightingPlatformRadius - 1.05;

      const badgeCache = new WeakMap<HTMLDivElement, {x: string; y: string; op: string}>();

      const updateProjectedBadge = (
        rig: ArticulatedCharacterRig,
        el: HTMLDivElement | null,
        viewW: number,
        viewH: number,
      ) => {
        if (!el) return;
        rig.headAnchor.getWorldPosition(projScratch);
        projScratch.y += 0.42;
        projScratch.project(camera);
        const prev = badgeCache.get(el);
        if (projScratch.z > 1 || projScratch.z < -1) {
          if (!prev || prev.op !== '0') {
            el.style.opacity = '0';
            badgeCache.set(el, {x: '', y: '', op: '0'});
          }
          return;
        }
        const x = ((projScratch.x * 0.5 + 0.5) * viewW).toFixed(1);
        const y = ((-projScratch.y * 0.5 + 0.5) * viewH).toFixed(1);
        if (!prev || prev.op !== '1') {
          el.style.opacity = '1';
        }
        if (!prev || prev.x !== x || prev.y !== y) {
          el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -100%)`;
          badgeCache.set(el, {x, y, op: '1'});
        } else if (prev.op !== '1') {
          badgeCache.set(el, {x, y, op: '1'});
        }
      };

      const animate = (nowMs: number) => {
        if (disposed || contextLost || document.hidden) {
          rafId = 0;
          return;
        }
        const dt = Math.min((nowMs - prevMs) / 1000, 0.05);
        prevMs = nowMs;
        const elapsedSec = (nowMs - startMs) / 1000;

        const heroRig = heroRigRef.current;
        const oppRig = oppRigRef.current;

        if (heroRig && oppRig) {
          // After ~1.35s intro sweep, automatically shift into third-person MOBA Chase Cam
          if (!introReturnedRef.current) {
            introRemainingRef.current -= dt;
            if (introRemainingRef.current <= 0) {
              introReturnedRef.current = true;
              env.setCameraPreset('chase', heroRig.root.position, oppRig.root.position);
              gyroRef.current.needsBaseline = true;
              onCameraSyncRef.current?.('chase');
            }
          }

          const isBattleActive =
            matchStatusRef.current === 'active' && !pausedRef.current && introReturnedRef.current;
          let heroSpeedRatio = 0;

          if (isBattleActive) {
            // Apply filtered phone gyroscope orbit when Third-Person or First-Person + Motion Cam are active
            const g = gyroRef.current;
            if (
              g.enabled &&
              g.hasSample &&
              !g.needsBaseline &&
              !g.dragging &&
              env.isPlayerViewActive()
            ) {
              env.setChaseOrbitTargets(
                g.anchorYaw + g.targetYawOffset,
                g.anchorPitch + g.targetPitchOffset,
              );
            }

            const ks = keyStateRef.current;
            const vm = virtualMoveRef.current;
            const inputX = (ks.d ? 1 : 0) - (ks.a ? 1 : 0) + vm.x;
            const inputY = (ks.w ? 1 : 0) - (ks.s ? 1 : 0) + vm.y;
            const magSq = inputX * inputX + inputY * inputY;
            const isDefending = ks.guard || manualDefendRef.current;
            heroRig.setShieldActive(isDefending);

            camera.getWorldDirection(camForward);
            camForward.y = 0;
            if (camForward.lengthSq() < 1e-4) camForward.set(0, 0, -1);
            camForward.normalize();
            camRight.crossVectors(camForward, worldUp).normalize();

            let running = false;
            let targetVx = 0;
            let targetVz = 0;
            if (magSq > 0.02) {
              const mag = Math.sqrt(magSq);
              const normX = Math.max(-1, Math.min(1, inputX / Math.max(1, mag)));
              const normY = Math.max(-1, Math.min(1, inputY / Math.max(1, mag)));
              moveVec.set(0, 0, 0).addScaledVector(camRight, normX).addScaledVector(camForward, normY);
              if (moveVec.lengthSq() > 1e-4) moveVec.normalize();

              running = !isDefending && (ks.shift || mag > 0.86);
              const maxSpeed = isDefending ? 1.55 : running ? 5.3 : 3.35;
              targetVx = moveVec.x * maxSpeed;
              targetVz = moveVec.z * maxSpeed;
            }

            // Smooth acceleration & deceleration (responsive crisp stop without jerky snap)
            const accelLambda = magSq > 0.02 ? 14 : 18;
            smoothVel.x = THREE.MathUtils.damp(smoothVel.x, targetVx, accelLambda, dt);
            smoothVel.z = THREE.MathUtils.damp(smoothVel.z, targetVz, accelLambda, dt);
            const curSpeed = Math.hypot(smoothVel.x, smoothVel.z);
            heroSpeedRatio = Math.min(1, curSpeed / 5.3);
            if (curSpeed > 0.03) {
              heroRig.root.position.x += smoothVel.x * dt;
              heroRig.root.position.z += smoothVel.z * dt;
            }

            const nextLocomotion: 'idle' | 'walk' | 'run' | 'defend' = isDefending
              ? 'defend'
              : magSq > 0.02
                ? running
                  ? 'run'
                  : 'walk'
                : 'idle';
            heroRig.setAnimState(nextLocomotion, 0);

            if (remoteOppModeRef.current) {
              // Real online PvP opponent driven strictly by server-broadcast positions & state
              const target = remoteOppTargetRef.current;
              if (target.initialized) {
                oppRig.root.position.x = THREE.MathUtils.damp(oppRig.root.position.x, target.x, 12, dt);
                oppRig.root.position.z = THREE.MathUtils.damp(oppRig.root.position.z, target.z, 12, dt);
                oppRig.setShieldActive(target.defending);
                const oppStateNow = oppRig.getAnimState();
                const isBusyRemote =
                  oppStateNow === 'attack_basic' ||
                  oppStateNow === 'attack_super' ||
                  oppStateNow === 'superpower_1' ||
                  oppStateNow === 'superpower_2' ||
                  oppStateNow === 'superpower_3' ||
                  oppStateNow === 'hit' ||
                  oppStateNow === 'victory' ||
                  oppStateNow === 'defeat';
                if (!isBusyRemote) {
                  oppRig.setAnimState(target.defending ? 'defend' : target.anim, 0);
                }
              }
            } else {
              // AI Guardian footwork & spacing
              oppMoveVec.subVectors(heroRig.root.position, oppRig.root.position);
              oppMoveVec.y = 0;
              const distToHero = Math.max(0.01, oppMoveVec.length());
              oppMoveVec.divideScalar(distToHero);
              tangentVec.set(-oppMoveVec.z * aiStrafeDir, 0, oppMoveVec.x * aiStrafeDir);

              const desiredDist = 2.45;
              const oppState = oppRig.getAnimState();
              const oppBusy =
                oppState === 'attack_basic' ||
                oppState === 'attack_super' ||
                oppState === 'superpower_1' ||
                oppState === 'superpower_2' ||
                oppState === 'superpower_3' ||
                oppState === 'hit' ||
                oppState === 'intro';

              if (!oppBusy) {
                if (distToHero > desiredDist + 0.55) {
                  oppRig.root.position.addScaledVector(oppMoveVec, 2.75 * dt);
                  oppRig.root.position.addScaledVector(tangentVec, 0.85 * dt);
                  oppRig.setAnimState('walk', 0.2);
                } else if (distToHero < 1.8) {
                  oppRig.root.position.addScaledVector(oppMoveVec, -1.6 * dt);
                  oppRig.setAnimState('walk', 0.2);
                } else {
                  oppRig.root.position.addScaledVector(tangentVec, 1.35 * dt);
                  oppRig.setAnimState(Math.abs(Math.sin(elapsedSec * 1.4)) > 0.25 ? 'walk' : 'idle', 0.2);
                }
              }
            }

            for (const rig of [heroRig, oppRig]) {
              const rSq = rig.root.position.x * rig.root.position.x + rig.root.position.z * rig.root.position.z;
              if (rSq > maxArenaRadius * maxArenaRadius) {
                const r = Math.sqrt(rSq);
                rig.root.position.x = (rig.root.position.x / r) * maxArenaRadius;
                rig.root.position.z = (rig.root.position.z / r) * maxArenaRadius;
              }
            }

            oppMoveVec.subVectors(heroRig.root.position, oppRig.root.position);
            oppMoveVec.y = 0;
            let sep = oppMoveVec.length();
            if (sep < 1.45) {
              if (sep < 0.01) {
                oppMoveVec.set(1, 0, 0);
                sep = 1;
              } else {
                oppMoveVec.divideScalar(sep);
              }
              const push = (1.45 - sep) * 0.5;
              heroRig.root.position.addScaledVector(oppMoveVec, push);
              oppRig.root.position.addScaledVector(oppMoveVec, -push);
              sep = 1.45;
            }
            distanceRef.current = sep;

            const angleToOpp = Math.atan2(
              oppRig.root.position.x - heroRig.root.position.x,
              oppRig.root.position.z - heroRig.root.position.z,
            );
            heroRig.root.rotation.y = angleToOpp;
            oppRig.root.rotation.y = angleToOpp + Math.PI;

            if (!remoteOppModeRef.current) {
              aiTimerMsRef.current += dt * 1000;
              if (aiTimerMsRef.current >= aiIntervalRef.current) {
                aiTimerMsRef.current = 0;
                aiStrafeDir = Math.random() > 0.45 ? 1 : -1;
                if (sep <= 4.7) {
                  onAiWindowRef.current?.(Number(sep.toFixed(2)), isDefending);
                }
              }
            }

            if (nowMs - lastDistReportMs > 110) {
              lastDistReportMs = nowMs;
              onDistanceRef.current?.(Number(sep.toFixed(2)), {
                hx: Number((heroRig.root.position.x / maxArenaRadius).toFixed(3)),
                hz: Number((heroRig.root.position.z / maxArenaRadius).toFixed(3)),
                ox: Number((oppRig.root.position.x / maxArenaRadius).toFixed(3)),
                oz: Number((oppRig.root.position.z / maxArenaRadius).toFixed(3)),
              });
              onLocalMoveSampleRef.current?.({
                hx: Number(heroRig.root.position.x.toFixed(2)),
                hz: Number(heroRig.root.position.z.toFixed(2)),
                rotY: Number(heroRig.root.rotation.y.toFixed(3)),
                anim: heroRig.getAnimState(),
                defending: isDefending,
              });
            }
          } else {
            smoothVel.set(0, 0, 0);
            heroRig.setShieldActive(false);
            const angleToOpp = Math.atan2(
              oppRig.root.position.x - heroRig.root.position.x,
              oppRig.root.position.z - heroRig.root.position.z,
            );
            heroRig.root.rotation.y = angleToOpp;
            oppRig.root.rotation.y = angleToOpp + Math.PI;
          }

          // Keep MOBA target rings pinned beneath characters on sandstone platform
          const isFpNow = env.isFirstPersonActive();
          heroFloorRing.visible = !isFpNow;
          heroFloorRing.position.set(heroRig.root.position.x, 0.025, heroRig.root.position.z);
          oppFloorRing.position.set(oppRig.root.position.x, 0.025, oppRig.root.position.z);

          heroRig.update(elapsedSec, pausedRef.current ? 0 : dt, oppRig.root.position);
          oppRig.update(elapsedSec, pausedRef.current ? 0 : dt, heroRig.root.position);
          vfxPool.update(pausedRef.current ? 0 : dt);

          // Landing dust puff when hero touches down from a jump
          const isHeroJumpingNow = heroRig.isJumping();
          if (wasHeroJumping && !isHeroJumpingNow && !pausedRef.current) {
            particleSystem.spawnImpactBurst(heroRig.root.position, heroIdRef.current, {
              intensity: 'dust',
            });
          }
          wasHeroJumping = isHeroJumpingNow;

          // Dynamic weapon ribbon trails strictly active during attack swings or jumps
          if (perf.enableRibbonTrails) {
            const hAnim = heroRig.getAnimState();
            const hTrailActive =
              !isFpNow &&
              !pausedRef.current &&
              (hAnim === 'attack_basic' ||
                hAnim === 'attack_super' ||
                hAnim === 'superpower_1' ||
                hAnim === 'superpower_2' ||
                hAnim === 'superpower_3');
            if (hTrailActive && heroRig.getWeaponTipWorldPos(trailPosScratch)) {
              const pal = resolveCombatPalette(heroIdRef.current);
              heroWeaponTrail.setColor(pal.spark, hAnim === 'attack_basic' ? 0.48 : 0.72);
              trailWidthScratch.set(0, hAnim === 'attack_basic' ? 0.22 : 0.34, 0);
              heroWeaponTrail.pushSample(trailPosScratch, trailWidthScratch);
            }
            heroWeaponTrail.update(dt, hTrailActive);

            const oAnim = oppRig.getAnimState();
            const oTrailActive =
              !pausedRef.current &&
              (oAnim === 'attack_basic' ||
                oAnim === 'attack_super' ||
                oAnim === 'superpower_1' ||
                oAnim === 'superpower_2' ||
                oAnim === 'superpower_3');
            if (oTrailActive && oppRig.getWeaponTipWorldPos(trailPosScratch)) {
              const oPal = resolveCombatPalette(opponentIdRef.current, '#EF4444');
              oppWeaponTrail.setColor(oPal.secondary, oAnim === 'attack_basic' ? 0.4 : 0.6);
              trailWidthScratch.set(0, oAnim === 'attack_basic' ? 0.18 : 0.28, 0);
              oppWeaponTrail.pushSample(trailPosScratch, trailWidthScratch);
            }
            oppWeaponTrail.update(dt, oTrailActive);
          }

          // Lightweight rolling frame-time dust governor for mobile devices
          if (perf.isMobileViewport && !pausedRef.current) {
            rollingFrameMs = rollingFrameMs * 0.9 + dt * 1000 * 0.1;
            const targetDust = rollingFrameMs > 42 ? 0.35 : rollingFrameMs > 30 ? 0.65 : 1.0;
            ambientDustScale = THREE.MathUtils.damp(ambientDustScale, targetDust, 2.5, dt);
            particleSystem.setAmbientDustScale(ambientDustScale);
          }

          env.update(elapsedSec, dt, heroRig.root.position, oppRig.root.position, {
            heroEyeHeight: heroRig.getEyeHeight(),
            heroSpeedRatio,
            heroGrounded: !isHeroJumpingNow,
          });
          controls.update();

          particleSystem.update(pausedRef.current ? 0 : dt, elapsedSec, camera.position);

          if (composer && gradePass) {
            motionBlurKickRef.current = THREE.MathUtils.damp(motionBlurKickRef.current, 0.0, 9.5, dt);
            const speedBlur = THREE.MathUtils.clamp((heroSpeedRatio - 0.55) * 0.42, 0.0, 0.24);
            gradePass.uniforms.uMotionBlur.value = Math.max(motionBlurKickRef.current, speedBlur);
            composer.render();
          } else {
            motionBlurKickRef.current = 0;
            renderer.render(scene, camera);
          }

          const cw = container.clientWidth || lastViewportW;
          const ch = container.clientHeight || lastViewportH;
          if (isFpNow) {
            if (heroLabelRef.current && heroLabelRef.current.style.opacity !== '0') {
              heroLabelRef.current.style.opacity = '0';
            }
            if (heroPopupRef.current && heroPopupRef.current.style.opacity !== '0') {
              heroPopupRef.current.style.opacity = '0';
            }
          } else {
            updateProjectedBadge(heroRig, heroLabelRef.current, cw, ch);
            updateProjectedBadge(heroRig, heroPopupRef.current, cw, ch);
          }
          updateProjectedBadge(oppRig, oppLabelRef.current, cw, ch);
          updateProjectedBadge(oppRig, oppPopupRef.current, cw, ch);

          if (!firstFrameDone) {
            firstFrameDone = true;
            setSceneReady(true);
          }
        } else {
          controls.update();
          if (composer) {
            composer.render();
          } else {
            renderer.render(scene, camera);
          }
        }

        if (isSoftwareGl) {
          cancelSoftDraw?.();
          cancelSoftDraw = scheduleAfterSoftwareDraw(
            renderer,
            () => {
              if (!disposed && !contextLost && !document.hidden) {
                rafId = window.requestAnimationFrame(animate);
              }
            },
            50,
          );
        } else {
          rafId = window.requestAnimationFrame(animate);
        }
      };

      const onVisibilityChange = () => {
        if (disposed || contextLost) return;
        if (document.hidden) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
          cancelSoftDraw?.();
          cancelSoftDraw = null;
          gyroRef.current.needsBaseline = true;
        } else if (rafId === 0) {
          prevMs = performance.now();
          gyroRef.current.needsBaseline = true;
          rafId = window.requestAnimationFrame(animate);
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextLost = true;
        window.cancelAnimationFrame(rafId);
        rafId = 0;
        cancelSoftDraw?.();
        cancelSoftDraw = null;
        setWebglFailed(true);
      };
      const onContextRestored = () => {
        if (disposed) return;
        setWebglFailed(false);
        setContextVersion((v) => v + 1);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(animate);
      }

      return () => {
        disposed = true;
        window.cancelAnimationFrame(rafId);
        cancelSoftDraw?.();
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('resize', scheduleViewportSync);
        window.removeEventListener('orientationchange', scheduleViewportSync);
        document.removeEventListener('fullscreenchange', scheduleViewportSync);
        document.removeEventListener('webkitfullscreenchange', scheduleViewportSync);
        if (resizeRafId) window.cancelAnimationFrame(resizeRafId);
        while (resizeTimers.length > 0) {
          const timerId = resizeTimers.pop();
          if (timerId !== undefined) window.clearTimeout(timerId);
        }
        resizeObserver.disconnect();
        controls.removeEventListener('start', onControlStart);
        renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
        renderer.domElement.removeEventListener('pointermove', onCanvasPointerMove);
        renderer.domElement.removeEventListener('pointerup', endCanvasDrag);
        renderer.domElement.removeEventListener('pointercancel', endCanvasDrag);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        controls.dispose();
        heroRingGeo.dispose();
        heroRingMat.dispose();
        oppRingGeo.dispose();
        oppRingMat.dispose();
        vfxPool.dispose();
        particleSystem.dispose();
        heroWeaponTrail.dispose();
        oppWeaponTrail.dispose();
        if (composer) {
          composer.dispose();
          composer = null;
        }
        if (bloomPass) {
          bloomPass.dispose();
          bloomPass = null;
        }
        if (gradePass) {
          gradePass.dispose();
          gradePass = null;
        }
        if (heroRigRef.current) {
          scene.remove(heroRigRef.current.root);
          heroRigRef.current.dispose();
          heroRigRef.current = null;
        }
        if (oppRigRef.current) {
          scene.remove(oppRigRef.current.root);
          oppRigRef.current.dispose();
          oppRigRef.current = null;
        }
        env.dispose();
        renderer.renderLists.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        rendererRef.current = null;
        sceneRef.current = null;
        cameraRef.current = null;
        perfRef.current = null;
        envRef.current = null;
        heroFloorRingRef.current = null;
        oppFloorRingRef.current = null;
        vfxRef.current = null;
        particlesRef.current = null;
        prevHeroKeyRef.current = null;
        prevOppKeyRef.current = null;
      };
    }, [contextVersion]);

    // 2. Targeted fighter rig updates without reconstructing renderer or static Coliseum
    useEffect(() => {
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      const camera = cameraRef.current;
      const perf = perfRef.current;
      if (!scene || !renderer || !camera || !perf) return;

      const heroKey = `${heroId}:${heroStage}:${heroAuraHex ?? ''}`;
      let changed = false;

      if (prevHeroKeyRef.current !== heroKey || !heroRigRef.current) {
        const prevPos = heroRigRef.current?.root.position;
        const prevRotY = heroRigRef.current?.root.rotation.y ?? Math.PI * 0.5;
        const hx = prevPos ? prevPos.x : -2.7;
        const hy = prevPos ? prevPos.y : 0;
        const hz = prevPos ? prevPos.z : 0.65;

        if (heroRigRef.current) {
          scene.remove(heroRigRef.current.root);
          heroRigRef.current.dispose();
        }
        const nextHero = buildArticulatedCharacter(heroId, {
          stage: heroStage,
          auraHex: heroAuraHex,
          castShadow: perf.shadowsEnabled,
          onModelState: (st) => {
            if (heroIdRef.current === heroId) {
              setHeroModelState(st);
            }
          },
          onImpact: (state) => {
            const pending = pendingHeroImpactRef.current;
            const oRig = oppRigRef.current;
            const hRig = heroRigRef.current;
            const isRam = heroIdRef.current === 'shri-ram';
            const isBhima = heroIdRef.current === 'bhima';
            const isSuperpower =
              state === 'superpower_1' || state === 'superpower_2' || state === 'superpower_3';
            const isSuper = state === 'attack_super' || isSuperpower;
            const isBasic = state === 'attack_basic';
            if ((isBasic || isSuper) && hRig && oRig) {
              if (pending && vfxRef.current && !((isBhima || isRam) && isSuperpower)) {
                vfxRef.current.spawnEffect(
                  hRig.root.position,
                  oRig.root.position,
                  pending.vfxKind,
                  pending.accentHex,
                  {
                    isSuper: isSuper && !isBhima && !isRam,
                    heroId: heroIdRef.current,
                  },
                );
              }
              pendingHeroImpactRef.current = null;
              if (isSuperpower) {
                envRef.current?.setAbilityCameraKick(
                  state === 'superpower_3' ? 0.98 : state === 'superpower_2' ? 0.92 : 0.85,
                );
                envRef.current?.triggerScreenShake(
                  state === 'superpower_3' ? 0.46 : state === 'superpower_2' ? 0.42 : 0.36,
                );
                motionBlurKickRef.current = Math.max(
                  motionBlurKickRef.current,
                  state === 'superpower_3' ? 0.92 : 0.65,
                );
                particlesRef.current?.spawnImpactBurst(oRig.root.position, heroIdRef.current, {
                  intensity: 'superpower',
                });
              } else if (state === 'attack_super') {
                envRef.current?.setAbilityCameraKick(0.54);
                envRef.current?.triggerScreenShake(0.24);
                motionBlurKickRef.current = Math.max(motionBlurKickRef.current, 0.36);
                particlesRef.current?.spawnImpactBurst(oRig.root.position, heroIdRef.current, {
                  intensity: 'heavy',
                });
              } else if (isBasic) {
                envRef.current?.setAbilityCameraKick(isBhima ? 0.32 : 0.22);
                envRef.current?.triggerScreenShake(isBhima ? 0.18 : 0.12);
                particlesRef.current?.spawnImpactBurst(oRig.root.position, heroIdRef.current, {
                  intensity: isBhima ? 'heavy' : 'light',
                });
              }
            }
          },
        });
        nextHero.setFirstPersonHidden(cameraPresetRef.current === 'firstPerson');
        nextHero.root.position.set(hx, hy, hz);
        nextHero.root.rotation.y = prevRotY;
        scene.add(nextHero.root);
        heroRigRef.current = nextHero;
        prevHeroKeyRef.current = heroKey;
        changed = true;
      }

      const resolvedOppStage: 1 | 2 | 3 =
        opponentStage ?? (opponentId === 'ai-vedic-automaton' ? 1 : 2);
      const oppKey = `${opponentId}:${resolvedOppStage}`;
      if (prevOppKeyRef.current !== oppKey || !oppRigRef.current) {
        const prevPos = oppRigRef.current?.root.position;
        const prevRotY = oppRigRef.current?.root.rotation.y ?? -Math.PI * 0.5;
        const ox = prevPos ? prevPos.x : 2.7;
        const oy = prevPos ? prevPos.y : 0;
        const oz = prevPos ? prevPos.z : -0.65;

        if (oppRigRef.current) {
          scene.remove(oppRigRef.current.root);
          oppRigRef.current.dispose();
        }
        const nextOpp = buildArticulatedCharacter(opponentId, {
          stage: resolvedOppStage,
          auraHex: '#EF4444',
          castShadow: perf.shadowsEnabled,
          onModelState: (st) => {
            if (opponentIdRef.current === opponentId) {
              setOppModelState(st);
            }
          },
        });
        nextOpp.root.position.set(ox, oy, oz);
        nextOpp.root.rotation.y = prevRotY;
        scene.add(nextOpp.root);
        oppRigRef.current = nextOpp;
        prevOppKeyRef.current = oppKey;
        changed = true;
      }

      if (changed && !perf.isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    }, [heroId, heroStage, heroAuraHex, opponentId, opponentStage, contextVersion]);

    // 3. Match start / reset transitions without rebuilding WebGL resources
    useEffect(() => {
      const env = envRef.current;
      const heroRig = heroRigRef.current;
      const oppRig = oppRigRef.current;
      if (!env || !heroRig || !oppRig) return;

      heroRig.root.position.set(-2.7, 0, 0.65);
      heroRig.root.rotation.y = Math.PI * 0.5;
      oppRig.root.position.set(2.7, 0, -0.65);
      oppRig.root.rotation.y = -Math.PI * 0.5;
      heroFloorRingRef.current?.position.set(-2.7, 0.025, 0.65);
      oppFloorRingRef.current?.position.set(2.7, 0.025, -0.65);
      remoteOppTargetRef.current.initialized = false;
      distanceRef.current = Math.hypot(2.7 - -2.7, -0.65 - 0.65);
      aiTimerMsRef.current = 0;

      if (matchId) {
        introReturnedRef.current = false;
        introRemainingRef.current = 1.35;
        heroRig.setShieldActive(false);
        oppRig.setShieldActive(false);
        heroRig.setAnimState('intro', 1.15);
        oppRig.setAnimState('intro', 1.15);
        env.setCameraPreset('intro', heroRig.root.position, oppRig.root.position);
      } else {
        introReturnedRef.current = true;
        introRemainingRef.current = 0;
        heroRig.setShieldActive(false);
        oppRig.setShieldActive(false);
        heroRig.setAnimState('idle', 0);
        oppRig.setAnimState('idle', 0);
        env.setCameraPreset(cameraPresetRef.current, heroRig.root.position, oppRig.root.position);
      }
      gyroRef.current.needsBaseline = true;
    }, [matchId, contextVersion]);

    const heroPct = Math.max(0, Math.min(100, (heroHp / Math.max(1, maxHp)) * 100));
    const oppPct = Math.max(0, Math.min(100, (opponentHp / Math.max(1, maxHp)) * 100));

    return (
      <div className="relative h-full w-full overflow-hidden rounded-2xl border-2 border-[#C89B3C]/65 bg-[#0A1328]">
        <div ref={mountRef} className="h-full w-full touch-none select-none" />

        {/* Projected 3D Overhead Fighter Plates (Solid dark, zero backdrop-blur) */}
        <div
          ref={heroLabelRef}
          className="pointer-events-none absolute left-0 top-0 z-10 w-32 rounded-lg border border-sky-400/80 bg-[#081124]/92 px-2 py-1 text-center shadow-lg transition-opacity duration-150"
          style={{opacity: 0}}>
          <div className="truncate text-[10px] font-extrabold tracking-wide text-sky-200">{heroName}</div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-emerald-400 transition-all duration-200"
              style={{width: `${heroPct}%`}}
            />
          </div>
          <div className="mt-0.5 text-[9px] font-bold text-amber-200 tabular-nums">
            {heroHp}/{maxHp}
          </div>
        </div>

        <div
          ref={oppLabelRef}
          className="pointer-events-none absolute left-0 top-0 z-10 w-32 rounded-lg border border-rose-400/80 bg-[#081124]/92 px-2 py-1 text-center shadow-lg transition-opacity duration-150"
          style={{opacity: 0}}>
          <div className="truncate text-[10px] font-extrabold tracking-wide text-rose-200">
            {opponentName}
          </div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-rose-500 transition-all duration-200"
              style={{width: `${oppPct}%`}}
            />
          </div>
          <div className="mt-0.5 text-[9px] font-bold text-amber-200 tabular-nums">
            {opponentHp}/{maxHp}
          </div>
        </div>

        {/* Floating Combat Damage Pop-ups (projected over each fighter, zero backdrop-blur) */}
        <div
          ref={heroPopupRef}
          className="pointer-events-none absolute left-0 top-0 z-20 flex -mt-12 flex-col items-center gap-0.5"
          style={{opacity: 0}}
        >
          {popups
            .filter((p) => p.target === 'hero')
            .map((p) => (
              <span
                key={p.id}
                className={
                  p.tone === 'blocked'
                    ? 'animate-bounce rounded-md border border-sky-300 bg-[#081124]/95 px-1.5 py-0.5 text-xs font-black text-sky-200 shadow-lg'
                    : p.tone === 'cancel'
                      ? 'animate-bounce rounded-md border border-slate-400 bg-[#081124]/95 px-1.5 py-0.5 text-xs font-black text-slate-200 shadow-lg'
                      : 'animate-bounce rounded-md border border-rose-400 bg-[#2A0912]/95 px-2 py-0.5 text-sm font-black text-rose-200 shadow-lg'
                }
              >
                {p.label}
              </span>
            ))}
        </div>

        <div
          ref={oppPopupRef}
          className="pointer-events-none absolute left-0 top-0 z-20 flex -mt-12 flex-col items-center gap-0.5"
          style={{opacity: 0}}
        >
          {popups
            .filter((p) => p.target === 'opponent')
            .map((p) => (
              <span
                key={p.id}
                className={
                  p.tone === 'super'
                    ? 'animate-bounce rounded-md border-2 border-amber-300 bg-[#3B1E08]/95 px-2.5 py-0.5 text-base font-black text-amber-200 shadow-2xl'
                    : p.tone === 'miss' || p.tone === 'cancel'
                      ? 'animate-bounce rounded-md border border-slate-400 bg-[#081124]/95 px-1.5 py-0.5 text-xs font-black text-slate-200 shadow-lg'
                      : 'animate-bounce rounded-md border border-amber-400 bg-[#1B1206]/95 px-2 py-0.5 text-sm font-black text-amber-200 shadow-lg'
                }
              >
                {p.label}
              </span>
            ))}
        </div>

        {/* Initial 3D Scene Loading Curtain */}
        {!sceneReady && !webglFailed ? (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#081124] px-4 text-center">
            <div className="h-10 w-10 animate-spin rounded-full border-4 border-amber-400 border-t-transparent" />
            <p className="mt-3 text-sm font-bold uppercase tracking-wider text-amber-300">
              Entering Ancient Coliseum...
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Preparing sandstone fighting ring & 3D articulated champions
            </p>
          </div>
        ) : null}

        {/* Non-blocking 3D GLB Streaming Indicator (never degrades to primitive sphere) */}
        {sceneReady &&
        !webglFailed &&
        (heroModelState.status === 'loading' || oppModelState.status === 'loading') ? (
          <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2 rounded-lg border border-amber-400/70 bg-[#081124]/95 px-3 py-1.5 text-[11px] font-bold text-amber-200 shadow-lg">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300 border-t-transparent" />
            <span>
              Loading{' '}
              {heroModelState.status === 'loading' ? heroName : opponentName} 3D model...
            </span>
          </div>
        ) : null}

        {/* Explicit GLB Failure + Retry Panel (never falls back to sphere silhouette) */}
        {sceneReady &&
        !webglFailed &&
        (heroModelState.status === 'error' || oppModelState.status === 'error') ? (
          <div className="absolute top-3 left-1/2 z-30 -translate-x-1/2 flex max-w-md flex-col items-center gap-2 rounded-xl border-2 border-rose-400 bg-[#1B0B14]/96 px-4 py-3 text-center shadow-2xl">
            <p className="text-xs font-extrabold uppercase tracking-wider text-rose-200">
              3D Model Failed to Load ({heroModelState.status === 'error' ? heroName : opponentName})
            </p>
            <p className="text-[11px] text-rose-100/90">
              {heroModelState.status === 'error'
                ? heroModelState.detail
                : oppModelState.detail}
            </p>
            <button
              type="button"
              onClick={() => {
                if (heroModelState.status === 'error') heroRigRef.current?.retryModelLoad();
                if (oppModelState.status === 'error') oppRigRef.current?.retryModelLoad();
              }}
              className="cursor-pointer rounded-lg border border-amber-300 bg-amber-500 px-3 py-1 text-[11px] font-extrabold text-[#081124] hover:bg-amber-400"
            >
              Retry 3D Model
            </button>
          </div>
        ) : null}

        {/* WebGL Hardware Unavailable / Context Lost Overlay (z-40 above Arena HUD z-20) */}
        {webglFailed ? (
          <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#0B152B] px-6 text-center">
            <p className="text-base font-bold text-amber-300">
              3D Graphics Context Unavailable on This Browser
            </p>
            <p className="mt-2 max-w-md text-xs text-slate-300">
              Hardware/WebGL acceleration is unavailable or recovering. Please enable WebGL or use a
              modern mobile/desktop browser to view the 3D Coliseum.
            </p>
          </div>
        ) : null}
      </div>
    );
  },
);
