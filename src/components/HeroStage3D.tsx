import React, {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal} from 'lucide-react';
import {buildOutdoorColiseumEnvMap} from '@/src/lib/arena3d/pbrMaterials';
import {createHeroErosionPbrMaterial} from '@/src/lib/arena3d/proceduralErosionPbr';
import {
  buildArticulatedCharacter,
  type ArticulatedCharacterRig,
  type CharacterAnimState,
  type CharacterModelLoadState,
} from '@/src/lib/arena3d/characterRig3d';
import {getArenaPerfProfile, scheduleAfterSoftwareDraw} from '@/src/lib/arena3d/perfConfig';
import type {CharacterDefinition, EvolutionStageNumber} from '@/src/lib/characters';

interface HeroStage3DProps {
  hero: CharacterDefinition;
  stage: EvolutionStageNumber;
  heightClass?: string;
  reloadVersion?: number;
  previewImageOverride?: string | null;
}

type ViewPreset = 'showcase' | 'front' | 'side' | 'back';

export function HeroStage3D({
  hero,
  stage,
  heightClass = 'h-[360px] sm:h-[420px]',
  reloadVersion = 0,
  previewImageOverride = null,
}: HeroStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [viewPreset, setViewPreset] = useState<ViewPreset>('showcase');
  const [previewAnim, setPreviewAnim] = useState<CharacterAnimState>('idle');
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [isSwGl, setIsSwGl] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [fallbackImgFailed, setFallbackImgFailed] = useState(false);
  const [modelState, setModelState] = useState<CharacterModelLoadState>({status: 'ready'});
  const [contextVersion, setContextVersion] = useState(0);

  const stageRef = useRef<EvolutionStageNumber>(stage);
  const heroRef = useRef<CharacterDefinition>(hero);
  const autoOrbitRef = useRef<boolean>(autoOrbit);
  const applyPresetRef = useRef<((preset: ViewPreset) => void) | null>(null);
  const rebuildHeroVisualsRef = useRef<(() => void) | null>(null);
  const heroRigRef = useRef<ArticulatedCharacterRig | null>(null);

  useEffect(() => {
    stageRef.current = stage;
    heroRef.current = hero;
    setFallbackImgFailed(false);
    setPreviewAnim('idle');
    rebuildHeroVisualsRef.current?.();
  }, [hero, stage, reloadVersion]);

  useEffect(() => {
    autoOrbitRef.current = autoOrbit;
  }, [autoOrbit]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWebglError(null);
    const perf = getArenaPerfProfile(2.0);
    if (!perf.webglSupported) {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    const softwareGl = perf.isSoftwareGl;
    setIsSwGl(softwareGl);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: perf.antialias,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, perf.maxDpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = perf.shadowsEnabled;
    renderer.shadowMap.type = perf.shadowMapType;

    const width = Math.max(240, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#081124');
    scene.fog = new THREE.Fog('#081124', 9.5, 22);

    const envTarget = buildOutdoorColiseumEnvMap(renderer);
    scene.environment = envTarget.texture;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 50);
    camera.position.set(0.45, 1.75, 4.1);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.15, 0);
    controls.enableDamping = !softwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 7.4;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.update();

    // Lighting rig: warm golden key + cool navy sky hemisphere + hero-accent rim
    const hemi = new THREE.HemisphereLight('#B8D8FA', '#1B2A4A', 1.0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFE4B5', 2.25);
    keyLight.position.set(4.5, 6.2, 5.0);
    if (perf.shadowsEnabled) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(perf.shadowMapSize, perf.shadowMapSize);
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#F5C451', 1.6);
    rimLight.position.set(-4.2, 3.8, -4.0);
    scene.add(rimLight);

    // Subtle chamber floor
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0A152C',
      roughness: 0.78,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.35;
    floor.receiveShadow = perf.shadowsEnabled;
    scene.add(floor);

    // Carved golden temple pedestal dais (Hero stands directly atop y=0.19)
    const daisGroup = new THREE.Group();
    const stoneMat = createHeroErosionPbrMaterial('stone', '#16284C', {
      roughness: 0.72,
      metalness: 0.22,
    });
    const goldMat = createHeroErosionPbrMaterial('gold', '#EBB844');
    const glowTrimMat = new THREE.MeshStandardMaterial({
      color: heroRef.current.accentHex,
      emissive: heroRef.current.accentHex,
      emissiveIntensity: 1.0,
      roughness: 0.3,
      metalness: 0.5,
    });

    const stageGeos: THREE.BufferGeometry[] = [];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      stageGeos.push(g);
      return g;
    };

    const baseTier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.15, 2.45, 0.32, 16)), stoneMat);
    baseTier.position.y = -0.19;
    daisGroup.add(baseTier);

    const midTier = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.65, 1.9, 0.22, 24)), stoneMat);
    midTier.position.y = 0.08;
    daisGroup.add(midTier);

    const goldRingBottom = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.14, 0.038, 12, 48)), goldMat);
    goldRingBottom.rotation.x = Math.PI / 2;
    goldRingBottom.position.y = -0.02;
    daisGroup.add(goldRingBottom);

    const goldRingTop = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.62, 0.032, 12, 48)), goldMat);
    goldRingTop.rotation.x = Math.PI / 2;
    goldRingTop.position.y = 0.19;
    daisGroup.add(goldRingTop);

    const energyRingBase = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.38, 0.022, 10, 48)), glowTrimMat);
    energyRingBase.rotation.x = Math.PI / 2;
    energyRingBase.position.y = 0.2;
    daisGroup.add(energyRingBase);
    scene.add(daisGroup);

    // Mount container for the shared articulated 3D character rig
    const heroAnchor = new THREE.Group();
    heroAnchor.position.set(0, 0.19, 0);
    scene.add(heroAnchor);

    // Evolution Stage 2 orbital rings + halo around the 3D hero
    const stage2Group = new THREE.Group();
    stage2Group.position.set(0, 1.32, 0);
    const ring2A = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.52, 0.028, 12, 64)), goldMat);
    ring2A.rotation.x = Math.PI * 0.36;
    const ring2B = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.68, 0.022, 12, 64)), glowTrimMat);
    ring2B.rotation.y = Math.PI * 0.25;
    ring2B.rotation.x = -Math.PI * 0.32;
    stage2Group.add(ring2A, ring2B);
    scene.add(stage2Group);

    // Evolution Stage 3 crown arch + celestial sparks
    const stage3Group = new THREE.Group();
    stage3Group.position.set(0, 1.32, 0);
    const crownRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.88, 0.032, 12, 64)), goldMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 1.48;
    const outerArc = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.02, 0.022, 12, 64)), glowTrimMat);
    outerArc.rotation.y = Math.PI * 0.18;
    stage3Group.add(crownRing, outerArc);

    const sparkCount = perf.sparkCount;
    const sparkGeo = trackGeo(new THREE.OctahedronGeometry(0.048, 0));
    const sparkMat = new THREE.MeshStandardMaterial({
      color: '#FDE68A',
      emissive: '#F5C451',
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.7,
    });
    const sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    const sparkData: Array<{angle: number; radius: number; y: number; speed: number; scale: number}> = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < sparkCount; i += 1) {
      sparkData.push({
        angle: (i / sparkCount) * Math.PI * 2 + (i % 5) * 0.13,
        radius: 1.45 + (i % 7) * 0.18,
        y: -0.95 + ((i * 0.37) % 2.6),
        speed: 0.28 + (i % 4) * 0.08,
        scale: 0.55 + (i % 3) * 0.28,
      });
    }
    sparkInst.frustumCulled = false;
    stage3Group.add(sparkInst);
    scene.add(stage3Group);

    const applyHeroVisuals = () => {
      const h = heroRef.current;
      const st = stageRef.current;

      glowTrimMat.color.set(h.accentHex);
      glowTrimMat.emissive.set(h.accentHex);
      glowTrimMat.emissiveIntensity = st === 3 ? 1.75 : st === 2 ? 1.3 : 0.75;
      rimLight.color.set(st === 3 ? '#F5C451' : h.glowHex);
      rimLight.intensity = st === 3 ? 2.2 : st === 2 ? 1.65 : 1.15;

      stage2Group.visible = st >= 2;
      stage3Group.visible = st >= 3;

      if (heroRigRef.current) {
        heroAnchor.remove(heroRigRef.current.root);
        heroRigRef.current.dispose();
        heroRigRef.current = null;
      }

      const rig = buildArticulatedCharacter(h.id, {
        stage: st,
        auraHex: h.accentHex,
        castShadow: perf.shadowsEnabled,
        onModelState: (nextState) => {
          if (heroRef.current.id === h.id) {
            setModelState(nextState);
          }
        },
      });
      heroRigRef.current = rig;
      heroAnchor.add(rig.root);
      if (!contextLost && !document.hidden) {
        renderFrame();
      }
    };
    rebuildHeroVisualsRef.current = applyHeroVisuals;

    const applyPreset = (preset: ViewPreset) => {
      if (preset === 'showcase') {
        camera.position.set(0.45, 1.75, 4.1);
        controls.target.set(0, 1.15, 0);
      } else if (preset === 'front') {
        camera.position.set(0, 1.48, 3.65);
        controls.target.set(0, 1.15, 0);
      } else if (preset === 'side') {
        camera.position.set(3.65, 1.48, 0.15);
        controls.target.set(0, 1.15, 0);
      } else {
        camera.position.set(0, 1.55, -3.65);
        controls.target.set(0, 1.15, 0);
      }
      controls.update();
      if (!contextLost) renderFrame();
    };
    applyPresetRef.current = applyPreset;

    let disposed = false;
    let contextLost = false;
    let rafId = 0;
    let cancelSoftDraw: (() => void) | null = null;
    const startTime = performance.now();
    let prevTime = startTime;

    const updateSparks = (elapsed: number) => {
      if (stageRef.current < 3) return;
      for (let i = 0; i < sparkCount; i += 1) {
        const s = sparkData[i];
        const a = s.angle + elapsed * s.speed;
        const yOff = s.y + Math.sin(elapsed * 1.1 + i) * 0.14;
        dummy.position.set(Math.cos(a) * s.radius, yOff, Math.sin(a) * s.radius);
        dummy.rotation.set(elapsed * 0.7, a, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        sparkInst.setMatrixAt(i, dummy.matrix);
      }
      sparkInst.instanceMatrix.needsUpdate = true;
    };

    const renderFrame = () => {
      if (disposed || contextLost) return;
      renderer.render(scene, camera);
    };

    const animate = (now: number) => {
      if (disposed || contextLost || document.hidden) {
        rafId = 0;
        return;
      }
      const elapsed = (now - startTime) * 0.001;
      const dt = Math.min((now - prevTime) * 0.001, 0.05);
      prevTime = now;
      const st = stageRef.current;

      heroRigRef.current?.update(elapsed, dt);

      if (st >= 2) {
        ring2A.rotation.z = elapsed * 0.42;
        ring2B.rotation.z = -elapsed * 0.34;
      }
      if (st >= 3) {
        crownRing.rotation.z = elapsed * 0.25;
        outerArc.rotation.y = elapsed * 0.22;
        updateSparks(elapsed);
      }
      if (autoOrbitRef.current && !softwareGl) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 1.4;
      } else {
        controls.autoRotate = false;
      }

      controls.update();
      renderer.render(scene, camera);

      if (softwareGl) {
        cancelSoftDraw?.();
        cancelSoftDraw = scheduleAfterSoftwareDraw(
          renderer,
          () => {
            if (!disposed && !contextLost && !document.hidden) {
              rafId = requestAnimationFrame(animate);
            }
          },
          80,
        );
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };

    const onControlChange = () => {
      if (softwareGl && !contextLost) renderFrame();
    };
    controls.addEventListener('change', onControlChange);

    const onResize = () => {
      if (!container || disposed || contextLost) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderFrame();
    };
    window.addEventListener('resize', onResize);

    const onVisibilityChange = () => {
      if (disposed || contextLost) return;
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        cancelSoftDraw?.();
        cancelSoftDraw = null;
      } else if (rafId === 0) {
        prevTime = performance.now();
        rafId = requestAnimationFrame(animate);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
      rafId = 0;
      cancelSoftDraw?.();
      cancelSoftDraw = null;
      setWebglError('3D preview paused due to device graphics memory pressure.');
    };
    const onContextRestored = () => {
      if (disposed) return;
      setWebglError(null);
      setContextVersion((v) => v + 1);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    applyHeroVisuals();
    updateSparks(0);
    if (!softwareGl) {
      const prevStage2Vis = stage2Group.visible;
      const prevStage3Vis = stage3Group.visible;
      stage2Group.visible = true;
      stage3Group.visible = true;
      renderer.compile(scene, camera);
      stage2Group.visible = prevStage2Vis;
      stage3Group.visible = prevStage3Vis;
    }
    if (!document.hidden) {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      cancelSoftDraw?.();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('change', onControlChange);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      applyPresetRef.current = null;
      rebuildHeroVisualsRef.current = null;
      controls.dispose();
      if (heroRigRef.current) {
        heroRigRef.current.dispose();
        heroRigRef.current = null;
      }
      envTarget.dispose();
      if (keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
      }
      sparkInst.dispose();
      stageGeos.forEach((g) => g.dispose());
      floor.geometry.dispose();
      floorMat.dispose();
      sparkMat.dispose();
      stoneMat.dispose();
      goldMat.dispose();
      glowTrimMat.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [contextVersion]);

  const selectPreset = (preset: ViewPreset) => {
    setViewPreset(preset);
    applyPresetRef.current?.(preset);
  };

  const triggerPreviewAnim = (anim: CharacterAnimState) => {
    setPreviewAnim(anim);
    const isRam = hero.id === 'shri-ram';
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
                : anim === 'jump'
                  ? 0.68
                  : anim === 'landing'
                    ? 0.42
                    : anim === 'intro'
                      ? 1.2
                      : anim === 'hit'
                        ? isRam
                          ? 0.4
                          : 0.38
                        : anim === 'defeat'
                          ? isRam
                            ? 1.15
                            : 1.1
                          : anim === 'victory'
                            ? 4.0
                            : 0;
    heroRigRef.current?.setAnimState(anim, dur);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#F5C451]/45 bg-[#081124]">
      <div
        ref={containerRef}
        className={heightClass + ' w-full'}
        aria-label={`Interactive 360-degree 3D character showcase for ${hero.name} (Stage ${stage})`}
      />

      {webglError ? (
        <div className="flex h-[320px] flex-col items-center justify-center p-6 text-center text-amber-100">
          {!fallbackImgFailed ? (
            <img
              src={previewImageOverride || hero.frontImage}
              alt={`${hero.name} character portrait`}
              onError={() => setFallbackImgFailed(true)}
              className="max-h-56 rounded-xl border border-[#F5C451]/50 object-contain"
            />
          ) : (
            <div className="rounded-xl border border-rose-400/50 bg-[#1B0B14] px-4 py-3 text-xs text-rose-100">
              Portrait image missing on server: <code>{previewImageOverride || hero.frontImage}</code>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-300">{webglError}</p>
        </div>
      ) : null}

      {/* Non-blocking 3D GLB Streaming / Error + Retry Banner (no backdrop-filter over WebGL) */}
      {!webglError && modelState.status === 'loading' ? (
        <div className="pointer-events-none absolute top-12 left-3 z-20 flex items-center gap-2 rounded-lg border border-amber-400/60 bg-[#081124]/94 px-3 py-1.5 text-[11px] font-bold text-amber-200 shadow-lg">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300 border-t-transparent" />
          <span>Loading {hero.name} 3D model...</span>
        </div>
      ) : null}

      {!webglError && modelState.status === 'error' ? (
        <div className="absolute inset-x-4 top-14 z-30 mx-auto flex max-w-sm flex-col items-center gap-2 rounded-xl border-2 border-rose-400 bg-[#1B0B14]/96 px-4 py-3 text-center shadow-2xl">
          <p className="text-xs font-extrabold uppercase tracking-wider text-rose-200">
            {hero.name} 3D Model Failed to Load
          </p>
          <p className="text-[11px] text-rose-100/90">{modelState.detail}</p>
          <button
            type="button"
            onClick={() => heroRigRef.current?.retryModelLoad()}
            className="cursor-pointer rounded-lg border border-amber-300 bg-amber-500 px-3 py-1 text-[11px] font-extrabold text-[#081124] hover:bg-amber-400"
          >
            Retry 3D Model
          </button>
        </div>
      ) : null}

      {/* Top minimal stage & shared 3D badge (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <span className="rounded-lg border border-[#F5C451]/60 bg-[#081124]/92 px-2.5 py-1 text-[11px] font-bold tracking-wide text-[#F5C451]">
          STAGE {stage} · {hero.evolutionStages[stage - 1].label.toUpperCase()}
        </span>
        <span className="rounded-lg border border-emerald-400/50 bg-[#081124]/92 px-2.5 py-1 text-[11px] font-bold text-emerald-200 tabular-nums">
          200 HP
        </span>
        <span className="rounded-lg border border-sky-400/45 bg-[#081124]/92 px-2 py-1 text-[10px] font-bold text-sky-200">
          360° Arena 3D Model
        </span>
      </div>

      {/* Collapsible bottom control dock (solid dark surface — no backdrop-filter) */}
      <div className="absolute right-3 bottom-3 left-3 flex justify-center">
        <div className="w-full max-w-lg rounded-xl border border-[#F5C451]/40 bg-[#081124]/94 text-amber-50">
          <button
            type="button"
            onClick={() => setControlsOpen((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2 text-[11px] font-bold tracking-wide text-[#F5C451]"
          >
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              360° Model Controls ({viewPreset} · {previewAnim.replace('_', ' ')})
            </span>
            {controlsOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          {controlsOpen ? (
            <div className="space-y-2 border-t border-[#F5C451]/25 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['showcase', 'Full'],
                    ['front', 'Front'],
                    ['side', 'Side'],
                    ['back', 'Back'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => selectPreset(key)}
                      className={
                        viewPreset === key
                          ? 'cursor-pointer rounded-md border border-[#F5C451] bg-[#F5C451] px-2.5 py-1 text-[11px] font-extrabold text-[#081124]'
                          : 'cursor-pointer rounded-md border border-slate-600 bg-[#0F1D3A] px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-[#F5C451]/60'
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  {!isSwGl ? (
                    <button
                      type="button"
                      onClick={() => setAutoOrbit((prev) => !prev)}
                      className={
                        autoOrbit
                          ? 'cursor-pointer rounded-md border border-amber-300 bg-amber-500/25 px-2 py-1 text-[11px] font-bold text-amber-200'
                          : 'cursor-pointer rounded-md border border-slate-600 bg-[#0F1D3A] px-2 py-1 text-[11px] font-bold text-slate-200'
                      }
                    >
                      360° Orbit
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => selectPreset('showcase')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-600 bg-[#0F1D3A] px-2 py-1 text-[11px] font-bold text-slate-200 hover:border-[#F5C451]/60"
                    aria-label="Reset camera view"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Reset
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2">
                <span className="mr-1 text-[10px] font-bold uppercase text-slate-400">Pose:</span>
                {(hero.id === 'shri-ram'
                  ? ([
                      ['idle', 'Idle'],
                      ['walk', 'Walk'],
                      ['run', 'Run'],
                      ['intro', 'Intro'],
                      ['jump', 'Jump'],
                      ['landing', 'Landing'],
                      ['bow_aim', 'Bow Aim'],
                      ['attack_basic', 'Arrow Attack'],
                      ['attack_super', 'Kodanda Shot'],
                      ['defend', 'Defend'],
                      ['hit', 'Hit'],
                      ['superpower_1', 'Purple Divine Arrow'],
                      ['superpower_2', 'Multi-Arrow Attack'],
                      ['superpower_3', 'Cosmic Destruction'],
                      ['victory', 'Victory'],
                      ['defeat', 'Defeat'],
                    ] as const)
                  : hero.id === 'bhima'
                    ? ([
                        ['idle', 'Idle'],
                        ['walk', 'Walk'],
                        ['run', 'Run'],
                        ['intro', 'Intro'],
                        ['jump', 'Jump'],
                        ['landing', 'Landing'],
                        ['attack_basic', 'Gada Attack'],
                        ['attack_super', 'Heavy Slam'],
                        ['defend', 'Defend'],
                        ['hit', 'Hit'],
                        ['superpower_1', 'Meteor Smash'],
                        ['superpower_2', 'Thunder Attack'],
                        ['victory', 'Victory'],
                        ['defeat', 'Defeat'],
                      ] as const)
                    : ([
                        ['idle', 'Idle'],
                        ['walk', 'Walk'],
                        ['attack_basic', 'Attack'],
                        ['attack_super', 'Superpower'],
                        ['victory', 'Victory'],
                      ] as const)
                ).map(([anim, label]) => (
                  <button
                    key={anim}
                    type="button"
                    onClick={() => triggerPreviewAnim(anim)}
                    className={
                      previewAnim === anim
                        ? 'cursor-pointer rounded-md border border-sky-400 bg-sky-500/25 px-2 py-0.5 text-[10px] font-bold text-sky-200'
                        : 'cursor-pointer rounded-md border border-slate-700 bg-[#0F1D3A] px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:border-sky-400/50'
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
