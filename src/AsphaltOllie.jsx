import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import pkg from '../package.json';
import { sfx } from './sfx';
import welcomeBg from './assets/welcome_bg.webp';
import {
  LANE_WIDTH,
  LANES_X,
  ROAD_HALF_W,
  createBushMesh,
  createCarMesh,
  createContactShadow,
  createCurbSegmentMesh,
  createPalmTreeMesh,
  createPuddleMesh,
  createRoadSignMesh,
  createSkaterModel,
  createStreetlightMesh,
  createTruckRampMesh,
  createUtilityPoleMesh,
  loadGameModels,
  mergeColoredGeometries
} from './scene3d';
import {
  applyAntiTilingVariation,
  createAsphaltPBR,
  createGrassPBR,
  createPalmBarkPBR,
  createPalmFrondPBR,
  createRampPBR,
  createSandPBR,
  createWornLineTexture
} from './pbrTextures';

const W = 432;
const H = 768;
const Z_SPAWN = -105;
const Z_PLAYER = 0;
const Z_DESPAWN = 12;

const RadialBlurVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    offset: { value: 1.05 },
    darkness: { value: 0.42 },
    uSpeedFactor: { value: 0.0 }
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
    uniform float offset;
    uniform float darkness;
    uniform float uSpeedFactor;
    varying vec2 vUv;
    void main() {
      vec2 dir = vUv - vec2(0.5);
      float dist = length(dir);
      float edgeMask = smoothstep(0.26, 0.78, dist) * uSpeedFactor;
      vec2 stepUv = dir * (0.018 * edgeMask);

      vec4 col = texture2D(tDiffuse, vUv) * 0.36;
      col += texture2D(tDiffuse, vUv - stepUv * 0.5) * 0.22;
      col += texture2D(tDiffuse, vUv - stepUv) * 0.16;
      col += texture2D(tDiffuse, vUv - stepUv * 1.6) * 0.14;
      col += texture2D(tDiffuse, vUv - stepUv * 2.2) * 0.12;

      vec2 vigUv = dir * vec2(offset);
      float vig = clamp(1.0 - dot(vigUv, vigUv) * darkness, 0.0, 1.0);
      gl_FragColor = vec4(col.rgb * vig, col.a);
    }
  `
};

function createSkyDome() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Golden afternoon coastal sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, '#1B5E9E');
  grad.addColorStop(0.32, '#4A9AD4');
  grad.addColorStop(0.47, '#99CBE8');
  grad.addColorStop(0.52, '#F7D2A8');
  grad.addColorStop(0.58, '#F0BE8A');
  grad.addColorStop(1.0, '#334155');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Soft warm afternoon sun glow in the forward-right sky
  const sunX = 640;
  const sunY = 228;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 130);
  sunGlow.addColorStop(0.0, 'rgba(255, 250, 224, 0.98)');
  sunGlow.addColorStop(0.18, 'rgba(255, 224, 150, 0.65)');
  sunGlow.addColorStop(0.55, 'rgba(253, 186, 116, 0.22)');
  sunGlow.addColorStop(1.0, 'rgba(253, 186, 116, 0.0)');
  ctx.fillStyle = sunGlow;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 130, 0, Math.PI * 2);
  ctx.fill();

  // Fluffy afternoon clouds
  const clouds = [
    { x: 140, y: 155, s: 1.0 },
    { x: 340, y: 125, s: 1.25 },
    { x: 520, y: 170, s: 0.85 },
    { x: 760, y: 140, s: 1.15 },
    { x: 920, y: 165, s: 0.95 }
  ];
  for (const c of clouds) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.s, c.s);
    const puffs = [
      [0, 0, 34],
      [-28, 8, 24],
      [30, 10, 26],
      [-12, -12, 22],
      [16, -8, 24]
    ];
    // Warm sunlit top
    ctx.fillStyle = 'rgba(255, 249, 235, 0.85)';
    for (const [px, py, r] of puffs) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Soft golden-peach underside
    ctx.fillStyle = 'rgba(253, 218, 180, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 16, 52, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;

  const skyGeo = new THREE.SphereGeometry(142, 32, 24);
  const skyMat = new THREE.MeshBasicMaterial({
    map: tex,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.rotation.y = -Math.PI / 2;
  return skyMesh;
}

export default function AsphaltOllie({
  onGameOver,
  modalOpen = false,
  restartSignal = 0,
  isFullscreen = false,
  onToggleFullscreen,
  gameOverContent = null
}) {
  const canvasRef = useRef(null);
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;
  const modalOpenRef = useRef(modalOpen);
  modalOpenRef.current = modalOpen;

  const [uiState, setUiState] = useState('idle');
  const [hud, setHud] = useState({ distance: 0, score: 0, speedKmh: 30, slowed: false, slipRatio: 0, laneChanges: 0, signaling: 0 });
  const [popups, setPopups] = useState([]);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  const perfOverlayRef = useRef(null);

  const urlFlags = useRef(null);
  if (!urlFlags.current) {
    const sp = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const prVal = Number(sp?.get('pr'));
    const isBare = sp?.get('bare') === '1';
    const bareHud = sp?.get('hud') === '1';
    const bareShadows = sp?.get('shadows') === '1';
    const bareAudio = sp?.get('audio') === '1';
    const barePage = sp?.get('page') === '1';
    const bareParticles = sp?.get('particles') === '1';
    let modeLabel = 'normal';
    if (isBare) {
      const parts = ['bare'];
      if (bareHud) parts.push('hud');
      if (bareShadows) parts.push('shadows');
      if (bareAudio) parts.push('audio');
      if (barePage) parts.push('page');
      if (bareParticles) parts.push('particles');
      modeLabel = parts.join('+');
    }
    urlFlags.current = {
      isTester: Boolean(sp?.get('tester')) || isBare,
      isBare,
      modeLabel,
      pr: isBare ? 1 : (Number.isFinite(prVal) && prVal > 0 ? prVal : 0),
      noComposer: isBare || Boolean(sp?.has('nocomposer')),
      forceComposer: !isBare && Boolean(sp?.has('composer')),
      noLaneChanges: Boolean(sp?.has('nolanechanges') || sp?.has('noLaneChange')),
      noIndicators: Boolean(sp?.has('noindicators')),
      noParticles: isBare ? !bareParticles : Boolean(sp?.has('noparticles')),
      noShadows: isBare ? !bareShadows : Boolean(sp?.has('noshadows')),
      forceShadows: isBare ? bareShadows : Boolean(sp?.has('shadows')),
      noAudio: isBare ? !bareAudio : Boolean(sp?.has('noaudio')),
      noHud: isBare ? !bareHud : Boolean(sp?.has('nohud')),
      noTraffic: Boolean(sp?.has('notraffic'))
    };
  }
  const flags = urlFlags.current;
  const [diagSummary, setDiagSummary] = useState(() => ({ mode: flags.modeLabel, worstMs: 0, over50Count: 0 }));

  useEffect(() => {
    mutedRef.current = muted || flags.noAudio;
  }, [muted, flags.noAudio]);
  mutedRef.current = muted || flags.noAudio;

  const keysRef = useRef({ left: false, right: false });
  const dragRef = useRef({ active: false, lastX: 0 });
  const gameRef = useRef(null);
  const sceneCleanupRef = useRef(null);

  const pushPopup = useCallback((text, color) => {
    if (flags.noHud || gameRef.current?.status !== 'playing') return;
    const id = `${Date.now()}-${Math.random()}`;
    setPopups((prev) => [...prev.slice(-3), { id, text, color }]);
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 850);
  }, [flags.noHud]);

  const resetAndStart = useCallback(() => {
    if (!flags.noAudio) {
      sfx.unlock();
      sfx.start(mutedRef.current);
    }
    if (sceneCleanupRef.current) {
      sceneCleanupRef.current();
    }
    gameRef.current = {
      status: 'playing',
      elapsed: 0,
      distance: 0,
      bonusPoints: 0,
      nearMissStreak: 0,
      nearMissTimer: 0,
      nextTruckDist: 360 + Math.random() * 240,
      playerLaneChanges: 0,
      timeSinceLaneChange: 999,
      onTruck: null,
      truckDistPoints: 0,
      carsSinceLaneChange: 0,
      laneChanges: 0,
      starterSpawned: false,
      score: 0,
      lane: 2,
      playerX: LANES_X[2],
      targetX: LANES_X[2],
      playerVx: 0,
      prevPlayerX: LANES_X[2],
      steerDir: 0,
      smoothCarve: 0,
      pushPhase: 0.001,
      lastPushBaseSpeed: 22,
      wasSlowed: false,
      ollieTimer: 0,
      landingTimer: 0,
      wasAirborne: false,
      crashTimer: 0,
      crashBodyPos: { x: 0, y: 0, z: 0 },
      crashBodyVel: { x: 0, y: 0, z: 0 },
      crashBoardPos: { x: 0, y: 0, z: 0 },
      crashBoardVel: { x: 0, y: 0, z: 0 },
      crashSide: 1,
      playerY: 0,
      playerVy: 0,
      baseSpeed: 20,
      speed: 14,
      slowTimer: 0,
      slipTimer: 0,
      spawnTimer: 0.35,
      objects: [],
      particles: [],
      lastSameLane: 2,
      runWorstRafMs: 0,
      runOver50Count: 0
    };
    setHud({ distance: 0, score: 0, speedKmh: 30, slowed: false, slipRatio: 0, laneChanges: 0, signaling: 0 });
    setPopups([]);
    setUiState('playing');
  }, []);

  const shiftLane = useCallback((dir) => {
    const g = gameRef.current;
    if (!g || g.status !== 'playing' || modalOpenRef.current || g.slipTimer > 0) return;
    const nextLane = Math.max(0, Math.min(3, g.lane + dir));
    if (nextLane !== g.lane) {
      const crossingMedian = (g.lane === 1 && nextLane === 2) || (g.lane === 2 && nextLane === 1);
      if (crossingMedian && g.hasMedianCurb && g.playerY < 0.28) {
        g.playerVx = -dir * 4.2;
        g.slowTimer = Math.max(g.slowTimer, 0.45);
        g.nearMissStreak = 0;
        g.nearMissTimer = 0;
        g.shake = Math.max(g.shake || 0, 0.14);
        sfx.puddle(mutedRef.current);
        pushPopup('¡BORDILLO!', '#FACC15');
        return;
      }
      g.lane = nextLane;
      g.targetX = LANES_X[nextLane];
      g.steerDir = dir;
      g.playerLaneChanges += 1;
      g.timeSinceLaneChange = 0;
    }
  }, [pushPopup]);

  const triggerManualOllie = useCallback(() => {
    const g = gameRef.current;
    if (!g || g.status !== 'playing' || modalOpenRef.current || g.slipTimer > 0) return;
    if (g.playerY <= 0.04 && g.playerVy <= 0.1) {
      g.playerVy = 8.4; // ~1.26m peak: clears puddles & low barriers, not tall cars
      g.ollieTimer = 0.001;
      g.wasAirborne = true;
      g.pushPhase = 0;
      sfx.ramp(mutedRef.current);
    }
  }, []);

  const togglePause = useCallback(() => {
    const g = gameRef.current;
    if (!g || modalOpenRef.current) return;
    if (g.status === 'playing') {
      g.status = 'paused';
      keysRef.current.left = false;
      keysRef.current.right = false;
      dragRef.current.active = false;
      setUiState('paused');
    } else if (g.status === 'paused') {
      g.status = 'playing';
      setUiState('playing');
    }
  }, []);

  useEffect(() => {
    if (restartSignal > 0) {
      resetAndStart();
    }
  }, [restartSignal, resetAndStart]);

  useEffect(() => {
    const isLeftKey = (e) => e.code === 'ArrowLeft' || e.code === 'KeyA' || e.key?.toLowerCase() === 'a';
    const isRightKey = (e) => e.code === 'ArrowRight' || e.code === 'KeyD' || e.key?.toLowerCase() === 'd';
    const isJumpKey = (e) => e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.key?.toLowerCase() === 'w';
    const isPauseKey = (e) => e.code === 'KeyP' || e.code === 'Escape' || e.key?.toLowerCase() === 'p';
    const isRestartKey = (e) => e.code === 'KeyR' || e.key?.toLowerCase() === 'r';

    const onKeyDown = (e) => {
      if (modalOpenRef.current) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const status = gameRef.current?.status || 'idle';

      if (isPauseKey(e) && (status === 'playing' || status === 'paused')) {
        e.preventDefault();
        togglePause();
      } else if (isRestartKey(e) && (status === 'gameover' || status === 'paused')) {
        e.preventDefault();
        resetAndStart();
      } else if (isLeftKey(e)) {
        e.preventDefault();
        if (!e.repeat) shiftLane(-1);
        keysRef.current.left = true;
      } else if (isRightKey(e)) {
        e.preventDefault();
        if (!e.repeat) shiftLane(1);
        keysRef.current.right = true;
      } else if (isJumpKey(e)) {
        e.preventDefault();
        if (status === 'idle' || (e.code === 'Space' && status === 'gameover')) {
          resetAndStart();
        } else {
          triggerManualOllie();
        }
      }
    };
    const onKeyUp = (e) => {
      if (isLeftKey(e)) keysRef.current.left = false;
      if (isRightKey(e)) keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [resetAndStart, shiftLane, triggerManualOllie, togglePause]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isNarrowMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const rawDpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const mobileDpr = flags.pr > 0 ? Math.min(flags.pr, 1.5) : (isNarrowMobile ? 1.0 : Math.min(rawDpr, 1.5));
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: rawDpr < 1.5 && mobileDpr < 1.5,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(mobileDpr);
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const useShadows = flags.isBare
      ? flags.forceShadows
      : ((!isNarrowMobile && !flags.noShadows) || flags.forceShadows);
    renderer.shadowMap.enabled = useShadows;
    renderer.shadowMap.type = isNarrowMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x99cbe8);
    scene.fog = new THREE.Fog(0xd8e8f4, 82, 185);

    const skyDome = createSkyDome();
    scene.add(skyDome);

    // Environment reflection map from golden afternoon sky for car glass & metallic trims
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(skyDome.clone());
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(66, W / H, 0.2, 185);
    camera.position.set(0, 3.05, 6.35);
    camera.lookAt(0, 0.85, -9.5);

    // Golden afternoon coastal lighting (near-only shadow frustum for 60fps mobile)
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x3b4252, 0.85);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffcb7d, 1.9);
    dirLight.position.set(24, 10.5, -14);
    dirLight.castShadow = useShadows;
    dirLight.shadow.mapSize.width = isNarrowMobile ? 512 : 1024;
    dirLight.shadow.mapSize.height = isNarrowMobile ? 512 : 1024;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 54;
    dirLight.shadow.camera.left = -14;
    dirLight.shadow.camera.right = 14;
    dirLight.shadow.camera.top = 14;
    dirLight.shadow.camera.bottom = -26;
    dirLight.shadow.bias = -0.0006;
    dirLight.shadow.normalBias = 0.025;
    dirLight.shadow.radius = 2.0;
    scene.add(dirLight);

    // Postprocessing: Render -> subtle half-res Bloom -> Edge Motion Blur + Vignette -> Output
    // Bypass multi-pass EffectComposer on narrow mobile by default for smooth 60fps GPU rendering
    const useComposer = (!isNarrowMobile && !flags.noComposer) || flags.forceComposer;
    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(mobileDpr);
    composer.setSize(W, H);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(W / 2), Math.floor(H / 2)),
      0.06,
      0.25,
      0.98
    );
    composer.addPass(bloomPass);
    const vignettePass = new ShaderPass(RadialBlurVignetteShader);
    composer.addPass(vignettePass);
    composer.addPass(new OutputPass());

    // PBR Textures & Materials (with tiling + anti-tiling world-space variation)
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);
    const asphaltPbr = createAsphaltPBR(maxAniso, [3, 42]);
    const sandPbr = createSandPBR(maxAniso, [2, 42]);
    const grassPbr = createGrassPBR(maxAniso, [22, 42]);
    const palmBarkPbr = createPalmBarkPBR(Math.min(4, maxAniso));
    const palmFrondPbr = createPalmFrondPBR(Math.min(4, maxAniso));
    const wornLineTex = createWornLineTexture(Math.min(4, maxAniso));
    const rampPbr = createRampPBR(Math.min(4, maxAniso));
    const rampDeckMat = new THREE.MeshStandardMaterial({
      map: rampPbr.map,
      normalMap: rampPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: rampPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.06
    });

    const asphaltMat = applyAntiTilingVariation(
      new THREE.MeshStandardMaterial({
        map: asphaltPbr.map,
        normalMap: asphaltPbr.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: asphaltPbr.roughnessMap,
        roughness: 0.92,
        metalness: 0.08,
        envMapIntensity: 0.55
      }),
      { scale: 0.16, colorStrength: 0.16, roughStrength: 0.16 }
    );

    const sandMat = applyAntiTilingVariation(
      new THREE.MeshStandardMaterial({
        map: sandPbr.map,
        normalMap: sandPbr.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: sandPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.0
      }),
      { scale: 0.13, colorStrength: 0.14, roughStrength: 0.1 }
    );

    const grassMat = applyAntiTilingVariation(
      new THREE.MeshStandardMaterial({
        map: grassPbr.map,
        normalMap: grassPbr.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: grassPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.0
      }),
      { scale: 0.11, colorStrength: 0.22, roughStrength: 0.14 }
    );

    const palmPbrMats = {
      palmBarkMat: new THREE.MeshStandardMaterial({
        map: palmBarkPbr.map,
        normalMap: palmBarkPbr.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: palmBarkPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.0
      }),
      palmFrondMat: new THREE.MeshStandardMaterial({
        map: palmFrondPbr.map,
        normalMap: palmFrondPbr.normalMap,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughnessMap: palmFrondPbr.roughnessMap,
        roughness: 0.9,
        metalness: 0.0,
        alphaTest: 0.35,
        side: THREE.DoubleSide
      })
    };

    // Static Ground Planes (Asphalt, Beach, Animated Ocean, Grass)
    const roadPlane = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF_W * 2, 170), asphaltMat);
    roadPlane.rotation.x = -Math.PI / 2;
    roadPlane.position.set(0, 0, -67);
    roadPlane.receiveShadow = true;
    scene.add(roadPlane);

    const beachPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 170), sandMat);
    beachPlane.rotation.x = -Math.PI / 2;
    beachPlane.position.set(-ROAD_HALF_W - 3.25, -0.02, -67);
    beachPlane.receiveShadow = true;
    scene.add(beachPlane);

    const uOceanTime = { value: 0 };
    const oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      roughness: 0.12,
      metalness: 0.32,
      envMapIntensity: 1.35
    });
    oceanMat.onBeforeCompile = (shader) => {
      shader.uniforms.uOceanTime = uOceanTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uOceanTime;
          varying vec3 vOceanWorld;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float w1 = sin(position.x * 0.45 + uOceanTime * 2.2) * 0.12;
          float w2 = cos(position.y * 0.32 - uOceanTime * 1.6) * 0.09;
          float w3 = sin((position.x + position.y) * 0.7 + uOceanTime * 2.9) * 0.04;
          transformed.z += w1 + w2 + w3;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vOceanWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uOceanTime;
          varying vec3 vOceanWorld;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          float shoreX = -10.8;
          float distShore = max(0.0, shoreX - vOceanWorld.x);
          // Shallow turquoise near shore -> deep ocean blue
          vec3 shallowCol = vec3(0.06, 0.58, 0.74);
          vec3 deepCol = vec3(0.01, 0.30, 0.54);
          diffuseColor.rgb = mix(shallowCol, deepCol, smoothstep(0.0, 14.0, distShore));

          // Animated shoreline foam lapping onto sand
          float waveEdge = 0.65 + sin(vOceanWorld.z * 0.45 + uOceanTime * 2.1) * 0.38
                         + cos(vOceanWorld.z * 1.1 - uOceanTime * 1.5) * 0.18;
          float foamBand = 1.0 - smoothstep(0.0, waveEdge + 0.55, distShore);
          float foamNoise = 0.5 + 0.5 * sin(vOceanWorld.z * 2.8 + vOceanWorld.x * 3.1 + uOceanTime * 3.2);
          float foam = clamp(foamBand * (0.65 + 0.45 * foamNoise), 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), foam * 0.85);

          // Golden sun glint sparkles on wave crests
          float sparkle = pow(max(0.0, sin(vOceanWorld.x * 1.8 + uOceanTime * 2.5) * cos(vOceanWorld.z * 1.4 - uOceanTime * 1.9)), 8.0);
          float sunBand = exp(-pow((vOceanWorld.x + 24.0) * 0.08, 2.0));
          diffuseColor.rgb += vec3(1.0, 0.85, 0.55) * sparkle * sunBand * 0.75;`
        );
    };
    oceanMat.customProgramCacheKey = () => 'animated-coastal-ocean-v1';

    const oceanPlane = new THREE.Mesh(new THREE.PlaneGeometry(90, 170, 28, 64), oceanMat);
    oceanPlane.rotation.x = -Math.PI / 2;
    oceanPlane.position.set(-ROAD_HALF_W - 6.5 - 45, -0.05, -67);
    scene.add(oceanPlane);

    const grassPlane = new THREE.Mesh(new THREE.PlaneGeometry(90, 170), grassMat);
    grassPlane.rotation.x = -Math.PI / 2;
    grassPlane.position.set(ROAD_HALF_W + 45, -0.02, -67);
    grassPlane.receiveShadow = true;
    scene.add(grassPlane);

    // Ambient Dust Motes & Drifting Leaves in the Air
    const dustCount = 75;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPositions[i * 3] = (Math.random() - 0.5) * 16;
      dustPositions[i * 3 + 1] = 0.4 + Math.random() * 4.5;
      dustPositions[i * 3 + 2] = 6 - Math.random() * 68;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustCanvas = document.createElement('canvas');
    dustCanvas.width = 64;
    dustCanvas.height = 64;
    const dCtx = dustCanvas.getContext('2d');
    const dGrad = dCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    dGrad.addColorStop(0.0, 'rgba(255, 250, 230, 1.0)');
    dGrad.addColorStop(0.45, 'rgba(254, 243, 199, 0.45)');
    dGrad.addColorStop(1.0, 'rgba(254, 243, 199, 0.0)');
    dCtx.fillStyle = dGrad;
    dCtx.fillRect(0, 0, 64, 64);
    const dustTex = new THREE.CanvasTexture(dustCanvas);

    const dustMat = new THREE.PointsMaterial({
      color: 0xfef3c7,
      map: dustTex,
      size: 0.14,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const ambientDust = new THREE.Points(dustGeo, dustMat);
    scene.add(ambientDust);

    const leafGeo = new THREE.PlaneGeometry(0.11, 0.05);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      roughness: 0.7,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });
    const LEAF_COUNT = 20;
    const leafInstanced = new THREE.InstancedMesh(leafGeo, leafMat, LEAF_COUNT);
    scene.add(leafInstanced);
    const ambientLeaves = [];
    const dummyObj = new THREE.Object3D();
    for (let i = 0; i < LEAF_COUNT; i++) {
      const state = {
        x: (Math.random() - 0.5) * 12,
        y: 0.6 + Math.random() * 4.2,
        z: 4 - Math.random() * 55,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        rz: Math.random() * Math.PI,
        vx: -0.6 - Math.random() * 0.9,
        vy: -0.15 + Math.random() * 0.3,
        spin: 1.5 + Math.random() * 2.5
      };
      dummyObj.position.set(state.x, state.y, state.z);
      dummyObj.rotation.set(state.rx, state.ry, state.rz);
      dummyObj.scale.set(1, 1, 1);
      dummyObj.updateMatrix();
      leafInstanced.setMatrixAt(i, dummyObj.matrix);
      ambientLeaves.push(state);
    }
    leafInstanced.instanceMatrix.needsUpdate = true;

    // Guardrails (Left & Right merged into 1 draw call)
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.6 });
    const railGeo = mergeGeometries([
      new THREE.BoxGeometry(0.14, 0.22, 170).translate(-ROAD_HALF_W - 0.55, 0.55, -67),
      new THREE.BoxGeometry(0.14, 0.22, 170).translate(ROAD_HALF_W + 0.55, 0.55, -67)
    ], false);
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.castShadow = false;
    scene.add(rail);

    // Narrow median with continuous low curb (x=0) interrupted by ~10.4m crossing gaps every ~104m
    const SEGMENT_COUNT = 26;
    const SEGMENT_SPACING = 6.5;
    const isMedianGap = (idx) => idx % 10 === 4; // ~10.4m gap every ~104m

    const medianCurbGeo = new THREE.BoxGeometry(0.28, 0.24, 6.42);
    const medianCurbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6, metalness: 0.1 });
    const medianTopGeo = new THREE.BoxGeometry(0.22, 0.04, 6.42);
    const medianTopMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55, metalness: 0.05 });

    const medianCurbInstanced = new THREE.InstancedMesh(medianCurbGeo, medianCurbMat, SEGMENT_COUNT);
    const medianTopInstanced = new THREE.InstancedMesh(medianTopGeo, medianTopMat, SEGMENT_COUNT);
    medianCurbInstanced.castShadow = true;
    medianCurbInstanced.receiveShadow = true;
    scene.add(medianCurbInstanced, medianTopInstanced);

    // High-visibility yellow/black hazard stripes & crossing arrows in median gaps (no blue)
    const gapCanvas = document.createElement('canvas');
    gapCanvas.width = 64;
    gapCanvas.height = 128;
    const gctx = gapCanvas.getContext('2d');
    gctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    gctx.fillRect(0, 0, 64, 128);
    gctx.fillStyle = 'rgba(250, 204, 21, 0.95)';
    for (let gy = 6; gy < 122; gy += 24) {
      gctx.fillRect(6, gy, 52, 10);
    }
    // Left/right yellow crossing triangles
    gctx.fillStyle = 'rgba(253, 224, 71, 0.98)';
    for (const cy of [32, 96]) {
      gctx.beginPath();
      gctx.moveTo(4, cy);
      gctx.lineTo(16, cy - 8);
      gctx.lineTo(16, cy + 8);
      gctx.closePath();
      gctx.fill();
      gctx.beginPath();
      gctx.moveTo(60, cy);
      gctx.lineTo(48, cy - 8);
      gctx.lineTo(48, cy + 8);
      gctx.closePath();
      gctx.fill();
    }
    const gapTex = new THREE.CanvasTexture(gapCanvas);
    gapTex.colorSpace = THREE.SRGBColorSpace;
    const medianGapGeo = new THREE.PlaneGeometry(0.92, 6.35);
    medianGapGeo.rotateX(-Math.PI / 2);
    const medianGapMat = new THREE.MeshStandardMaterial({
      map: gapTex,
      transparent: true,
      roughness: 0.6,
      depthWrite: false
    });
    const medianGapInstanced = new THREE.InstancedMesh(medianGapGeo, medianGapMat, SEGMENT_COUNT);
    scene.add(medianGapInstanced);

    // Painted asphalt direction arrows per lane (left 2 pointing +Z oncoming, right 2 pointing -Z forward)
    const arrowCanvas = document.createElement('canvas');
    arrowCanvas.width = 64;
    arrowCanvas.height = 128;
    const actx = arrowCanvas.getContext('2d');
    actx.clearRect(0, 0, 64, 128);
    actx.fillStyle = 'rgba(241, 245, 249, 0.72)';
    actx.beginPath();
    actx.moveTo(32, 8);
    actx.lineTo(58, 52);
    actx.lineTo(42, 52);
    actx.lineTo(42, 118);
    actx.lineTo(22, 118);
    actx.lineTo(22, 52);
    actx.lineTo(6, 52);
    actx.closePath();
    actx.fill();
    const arrowTex = new THREE.CanvasTexture(arrowCanvas);
    arrowTex.colorSpace = THREE.SRGBColorSpace;
    const arrowGeo = new THREE.PlaneGeometry(0.85, 1.85);
    arrowGeo.rotateX(-Math.PI / 2);
    const arrowMat = new THREE.MeshStandardMaterial({
      map: arrowTex,
      transparent: true,
      roughness: 0.78,
      metalness: 0.02,
      depthWrite: false
    });

    // Instanced worn road dashes, lane arrows & volumetric beveled curbs
    const dashGeo = new THREE.PlaneGeometry(0.16, 2.45);
    dashGeo.rotateX(-Math.PI / 2);
    const dashMat = new THREE.MeshStandardMaterial({
      map: wornLineTex,
      transparent: true,
      roughness: 0.72,
      metalness: 0.02,
      depthWrite: false
    });

    const dashInstanced = new THREE.InstancedMesh(dashGeo, dashMat, SEGMENT_COUNT * 2);
    dashInstanced.receiveShadow = true;
    scene.add(dashInstanced);

    const arrowInstanced = new THREE.InstancedMesh(arrowGeo, arrowMat, SEGMENT_COUNT * 4);
    arrowInstanced.receiveShadow = true;
    scene.add(arrowInstanced);

    const curbRedProto = createCurbSegmentMesh(true, 3.0);
    const curbWhiteProto = createCurbSegmentMesh(false, 3.0);
    const curbRedInstanced = new THREE.InstancedMesh(
      curbRedProto.geometry,
      curbRedProto.material,
      SEGMENT_COUNT
    );
    const curbWhiteInstanced = new THREE.InstancedMesh(
      curbWhiteProto.geometry,
      curbWhiteProto.material,
      SEGMENT_COUNT
    );
    curbRedInstanced.receiveShadow = true;
    curbWhiteInstanced.receiveShadow = true;
    scene.add(curbRedInstanced, curbWhiteInstanced);

    const roadSegZ = [];
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      roadSegZ.push(8 - i * SEGMENT_SPACING);
    }

    const updateRoadInstances = () => {
      let dIdx = 0;
      let aIdx = 0;
      let rIdx = 0;
      let wIdx = 0;
      for (let i = 0; i < SEGMENT_COUNT; i++) {
        const z = roadSegZ[i];
        const gap = isMedianGap(i);
        // Median curb or crossing gap floor stripe
        dummyObj.position.set(0, 0.12, z);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(gap ? 0 : 1, gap ? 0 : 1, gap ? 0 : 1);
        dummyObj.updateMatrix();
        medianCurbInstanced.setMatrixAt(i, dummyObj.matrix);

        dummyObj.position.set(0, 0.25, z);
        dummyObj.updateMatrix();
        medianTopInstanced.setMatrixAt(i, dummyObj.matrix);

        dummyObj.position.set(0, 0.015, z);
        dummyObj.scale.set(gap ? 1 : 0, gap ? 1 : 0, gap ? 1 : 0);
        dummyObj.updateMatrix();
        medianGapInstanced.setMatrixAt(i, dummyObj.matrix);

        for (const lx of [-LANE_WIDTH, LANE_WIDTH]) {
          dummyObj.position.set(lx, 0.014, z);
          dummyObj.rotation.set(0, 0, 0);
          dummyObj.scale.set(1, 1, 1);
          dummyObj.updateMatrix();
          dashInstanced.setMatrixAt(dIdx++, dummyObj.matrix);
        }
        const showArrow = i % 3 === 0;
        for (let li = 0; li < LANES_X.length; li++) {
          dummyObj.position.set(LANES_X[li], 0.013, z);
          dummyObj.rotation.set(0, li < 2 ? Math.PI : 0, 0);
          dummyObj.scale.set(showArrow ? 1 : 0, showArrow ? 1 : 0, showArrow ? 1 : 0);
          dummyObj.updateMatrix();
          arrowInstanced.setMatrixAt(aIdx++, dummyObj.matrix);
        }
        const isRed = i % 2 === 0;
        for (const cx of [-ROAD_HALF_W - 0.18, ROAD_HALF_W + 0.18]) {
          dummyObj.position.set(cx, 0, z);
          dummyObj.rotation.set(0, 0, 0);
          dummyObj.scale.set(1, 1, 1);
          dummyObj.updateMatrix();
          if (isRed) curbRedInstanced.setMatrixAt(rIdx++, dummyObj.matrix);
          else curbWhiteInstanced.setMatrixAt(wIdx++, dummyObj.matrix);
        }
      }
      medianCurbInstanced.instanceMatrix.needsUpdate = true;
      medianTopInstanced.instanceMatrix.needsUpdate = true;
      medianGapInstanced.instanceMatrix.needsUpdate = true;
      dashInstanced.instanceMatrix.needsUpdate = true;
      arrowInstanced.instanceMatrix.needsUpdate = true;
      curbRedInstanced.instanceMatrix.needsUpdate = true;
      curbWhiteInstanced.instanceMatrix.needsUpdate = true;
    };
    updateRoadInstances();

    // Scenery InstancedMeshes (bushes, streetlights, road signs, utility poles) + Instanced glTF Palms
    const sceneryZ = [];
    const palmSlots = [];
    const bushSlots = [];
    const lightSlots = [];
    const signSpeedSlots = [];
    const signCautionSlots = [];
    const poleSlots = [];
    const SCENERY_COUNT = 12;
    const SCENERY_SPACING = 10.5;
    for (let i = 0; i < SCENERY_COUNT; i++) {
      sceneryZ.push(6 - i * SCENERY_SPACING);
      palmSlots.push({ segIdx: i, x: ROAD_HALF_W + 2.35, side: 1 });
      bushSlots.push({ segIdx: i, x: ROAD_HALF_W + 1.4, dz: -3.5 });
      if (i % 2 === 0) {
        lightSlots.push({ segIdx: i, x: ROAD_HALF_W + 0.85, dz: -1.2 });
      } else {
        palmSlots.push({ segIdx: i, x: -ROAD_HALF_W - 2.55, side: -1 });
      }
      if (i % 3 === 0) {
        if (i % 6 === 0) signSpeedSlots.push({ segIdx: i, x: ROAD_HALF_W + 0.95, dz: -4.8 });
        else signCautionSlots.push({ segIdx: i, x: ROAD_HALF_W + 0.95, dz: -4.8 });
      }
      if (i % 4 === 1) {
        poleSlots.push({ segIdx: i, x: ROAD_HALF_W + 3.8, dz: -2.0 });
      }
    }

    const sceneryInstancedEntries = [];
    const sharedSceneryMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.65,
      metalness: 0.15
    });
    const registerInstancedProp = (template, slots) => {
      if (!template || slots.length === 0) return;
      template.updateMatrixWorld(true);
      const items = [];
      template.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          const gClone = obj.geometry.clone();
          gClone.applyMatrix4(obj.matrixWorld);
          const col = obj.material?.color ? obj.material.color : 0xffffff;
          items.push({ geo: gClone, color: col });
        }
      });
      const merged = mergeColoredGeometries(items);
      for (const it of items) it.geo.dispose();
      if (!merged) return;
      const im = new THREE.InstancedMesh(merged, sharedSceneryMat, slots.length);
      im.castShadow = false;
      im.receiveShadow = false;
      im.frustumCulled = false;
      scene.add(im);
      sceneryInstancedEntries.push({ slots, meshes: [im] });
    };

    registerInstancedProp(createBushMesh(), bushSlots);
    registerInstancedProp(createStreetlightMesh(1), lightSlots);
    registerInstancedProp(createRoadSignMesh('speed'), signSpeedSlots);
    registerInstancedProp(createRoadSignMesh('caution'), signCautionSlots);
    registerInstancedProp(createUtilityPoleMesh(), poleSlots);

    const updateSceneryInstances = () => {
      for (let ei = 0; ei < sceneryInstancedEntries.length; ei++) {
        const { slots, meshes } = sceneryInstancedEntries[ei];
        for (let si = 0; si < slots.length; si++) {
          const sl = slots[si];
          dummyObj.position.set(sl.x, 0, sceneryZ[sl.segIdx] + sl.dz);
          dummyObj.rotation.set(0, 0, 0);
          dummyObj.scale.set(1, 1, 1);
          dummyObj.updateMatrix();
          for (let mi = 0; mi < meshes.length; mi++) {
            meshes[mi].setMatrixAt(si, dummyObj.matrix);
          }
        }
        for (let mi = 0; mi < meshes.length; mi++) {
          meshes[mi].instanceMatrix.needsUpdate = true;
        }
      }
    };
    updateSceneryInstances();

    // Skater (starts with procedural fallback, swaps in detailed animated glTF skater.glb)
    let skaterModel = createSkaterModel();
    scene.add(skaterModel.root);
    scene.add(skaterModel.shadow);

    let palmInstancedMeshes = [];
    const updatePalmInstances = () => {
      if (palmInstancedMeshes.length === 0) return;
      for (let i = 0; i < palmSlots.length; i++) {
        const slot = palmSlots[i];
        dummyObj.position.set(slot.x, 0, sceneryZ[slot.segIdx]);
        dummyObj.rotation.set(0, 0, 0);
        dummyObj.scale.set(slot.side < 0 ? -1 : 1, 1, 1);
        dummyObj.updateMatrix();
        for (const im of palmInstancedMeshes) {
          im.setMatrixAt(i, dummyObj.matrix);
        }
      }
      for (const im of palmInstancedMeshes) {
        im.instanceMatrix.needsUpdate = true;
      }
    };

    let disposed = false;
    loadGameModels(palmPbrMats)
      .then(({ skaterModel: glbSkater, palmTemplate }) => {
        if (disposed) return;
        scene.remove(skaterModel.root);
        scene.remove(skaterModel.shadow);
        skaterModel = glbSkater;
        scene.add(skaterModel.root);
        scene.add(skaterModel.shadow);

        // Merge palmTemplate sub-meshes by material into InstancedMeshes
        palmTemplate.updateMatrixWorld(true);
        const byMat = new Map();
        palmTemplate.traverse((obj) => {
          if (obj.isMesh && obj.geometry) {
            const gClone = obj.geometry.clone();
            gClone.applyMatrix4(obj.matrixWorld);
            const mat = obj.material;
            if (!byMat.has(mat)) byMat.set(mat, []);
            byMat.get(mat).push(gClone);
          }
        });

        for (const [mat, geos] of byMat.entries()) {
          const merged = mergeGeometries(geos, false);
          for (const g of geos) g.dispose();
          if (!merged) continue;
          const im = new THREE.InstancedMesh(merged, mat, palmSlots.length);
          im.castShadow = !isNarrowMobile && !flags.noShadows;
          im.receiveShadow = true;
          im.frustumCulled = false;
          scene.add(im);
          palmInstancedMeshes.push(im);
        }

        updatePalmInstances();
        renderer.compile(scene, camera);
      })
      .catch(() => {
        // Keep procedural fallback if glTF load fails
      });

    // Dynamic obstacle & particle groups
    const objectsGroup = new THREE.Group();
    scene.add(objectsGroup);
    const carShadowProto = createContactShadow(1.22, 4.3);
    const carShadowInstanced = new THREE.InstancedMesh(carShadowProto.geometry, carShadowProto.material, 40);
    carShadowInstanced.count = 0;
    carShadowInstanced.frustumCulled = false;
    scene.add(carShadowInstanced);
    const particlesGroup = new THREE.Group();
    scene.add(particlesGroup);

    const splashCanvas = document.createElement('canvas');
    splashCanvas.width = 64;
    splashCanvas.height = 64;
    const sCtx = splashCanvas.getContext('2d');
    const sGrad = sCtx.createRadialGradient(32, 32, 2, 32, 32, 28);
    sGrad.addColorStop(0.0, 'rgba(224, 242, 254, 0.95)');
    sGrad.addColorStop(0.45, 'rgba(56, 189, 248, 0.78)');
    sGrad.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 64, 64);
    const splashTex = new THREE.CanvasTexture(splashCanvas);
    splashTex.colorSpace = THREE.SRGBColorSpace;
    const particleMat = new THREE.SpriteMaterial({
      map: splashTex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false
    });

    // Object & particle pools (zero allocations or shader compiles during gameplay)
    const pools = {
      car_silver: [],
      car_red: [],
      truck_ramp: [],
      puddle: []
    };
    const makePooledMesh = (key) => {
      let m;
      if (key === 'car_silver') m = createCarMesh('silver');
      else if (key === 'car_red') m = createCarMesh('red');
      else if (key === 'truck_ramp') m = createTruckRampMesh();
      else m = createPuddleMesh();
      m.visible = false;
      objectsGroup.add(m);
      return m;
    };
    for (let i = 0; i < 22; i++) {
      pools.car_silver.push(makePooledMesh('car_silver'));
      pools.car_red.push(makePooledMesh('car_red'));
    }
    for (let i = 0; i < 3; i++) pools.truck_ramp.push(makePooledMesh('truck_ramp'));
    for (let i = 0; i < 14; i++) pools.puddle.push(makePooledMesh('puddle'));

    const resetCarSignals = (mesh) => {
      const sig = mesh.userData?.signals;
      if (!sig) return;
      for (let i = 0; i < sig.left.length; i++) sig.left[i].visible = false;
      for (let i = 0; i < sig.right.length; i++) sig.right[i].visible = false;
    };

    const acquireMesh = (key) => {
      const pool = pools[key];
      const m = pool.length > 0 ? pool.pop() : makePooledMesh(key);
      m.visible = true;
      m.rotation.set(0, 0, 0);
      if (m.userData?.signals) resetCarSignals(m);
      return m;
    };

    const releaseMesh = (key, mesh) => {
      if (!mesh) return;
      mesh.visible = false;
      if (mesh.userData?.signals) resetCarSignals(mesh);
      if (pools[key]) pools[key].push(mesh);
    };

    const particlePool = [];
    for (let i = 0; i < 28; i++) {
      const sp = new THREE.Sprite(particleMat);
      sp.visible = false;
      particlesGroup.add(sp);
      particlePool.push(sp);
    }

    // Pre-compile ALL shaders & GPU pipelines offscreen before gameplay starts
    const prewarmMeshes = [
      pools.car_silver[0],
      pools.car_red[0],
      pools.truck_ramp[0],
      pools.puddle[0],
      particlePool[0]
    ];
    for (let i = 0; i < prewarmMeshes.length; i++) {
      prewarmMeshes[i].visible = true;
      prewarmMeshes[i].frustumCulled = false;
      prewarmMeshes[i].position.set(0, 0.25, -180);
    }
    for (const carPool of [pools.car_silver[0], pools.car_red[0]]) {
      const preSig = carPool.userData?.signals;
      if (preSig) {
        for (let i = 0; i < preSig.left.length; i++) {
          preSig.left[i].visible = true;
          preSig.left[i].frustumCulled = false;
        }
        for (let i = 0; i < preSig.right.length; i++) {
          preSig.right[i].visible = true;
          preSig.right[i].frustumCulled = false;
        }
      }
    }
    dummyObj.position.set(0, 0.012, -180);
    dummyObj.rotation.set(-Math.PI / 2, 0, 0);
    dummyObj.scale.set(1, 1, 1);
    dummyObj.updateMatrix();
    carShadowInstanced.setMatrixAt(0, dummyObj.matrix);
    carShadowInstanced.count = 1;
    carShadowInstanced.instanceMatrix.needsUpdate = true;

    renderer.compile(scene, camera);
    if (!useComposer) renderer.render(scene, camera);
    else composer.render();

    carShadowInstanced.count = 0;
    for (let i = 0; i < prewarmMeshes.length; i++) {
      prewarmMeshes[i].visible = false;
      prewarmMeshes[i].frustumCulled = true;
    }
    for (const carPool of [pools.car_silver[0], pools.car_red[0]]) {
      const preSig = carPool.userData?.signals;
      if (preSig) {
        for (let i = 0; i < preSig.left.length; i++) preSig.left[i].frustumCulled = true;
        for (let i = 0; i < preSig.right.length; i++) preSig.right[i].frustumCulled = true;
      }
    }
    resetCarSignals(pools.car_silver[0]);
    resetCarSignals(pools.car_red[0]);

    sceneCleanupRef.current = () => {
      const gCur = gameRef.current;
      if (gCur?.objects) {
        for (let i = 0; i < gCur.objects.length; i++) {
          const o = gCur.objects[i];
          if (o.poolKey && o.mesh) releaseMesh(o.poolKey, o.mesh);
          o.mesh = null;
          objEntryPool.push(o);
        }
        gCur.objects.length = 0;
      }
      if (gCur?.particles) {
        for (let i = 0; i < gCur.particles.length; i++) {
          const pt = gCur.particles[i];
          pt.mesh.visible = false;
          particlePool.push(pt.mesh);
          pt.mesh = null;
          particleEntryPool.push(pt);
        }
        gCur.particles.length = 0;
      }
    };

    if (flags.noParticles) {
      ambientDust.visible = false;
      leafInstanced.visible = false;
      particlesGroup.visible = false;
    }

    const currentDpr = mobileDpr;
    const groundPbrs = [asphaltPbr, sandPbr, grassPbr];
    const objEntryPool = [];
    for (let i = 0; i < 48; i++) {
      objEntryPool.push({
        type: '',
        poolKey: '',
        dir: '',
        x: 0,
        z: 0,
        halfW: 0,
        halfD: 0,
        dodged: false,
        hit: false,
        completed: false,
        nearMissAwarded: false,
        laneChange: false,
        targetLaneIdx: 0,
        signalDir: 0,
        changeStartX: 0,
        targetLaneX: 0,
        signalStarted: false,
        signalElapsed: 0,
        changeTriggered: false,
        changeT: 0,
        changeDone: false,
        mesh: null
      });
    }
    const acquireObjEntry = () => (objEntryPool.length > 0 ? objEntryPool.pop() : {
      type: '', poolKey: '', dir: '', x: 0, z: 0, halfW: 0, halfD: 0,
      dodged: false, hit: false, completed: false, nearMissAwarded: false,
      laneChange: false, targetLaneIdx: 0, signalDir: 0, changeStartX: 0,
      targetLaneX: 0, signalStarted: false, signalElapsed: 0,
      changeTriggered: false, changeT: 0, changeDone: false, mesh: null
    });
    const particleEntryPool = [];
    for (let i = 0; i < 40; i++) {
      particleEntryPool.push({ mesh: null, vx: 0, vy: 0, vz: 0, life: 0 });
    }
    const acquireParticleEntry = () => (particleEntryPool.length > 0 ? particleEntryPool.pop() : { mesh: null, vx: 0, vy: 0, vz: 0, life: 0 });

    const RAF_RING_SIZE = 600;
    const rafIntervalRing = new Float32Array(RAF_RING_SIZE);
    const rafTsRing = new Float64Array(RAF_RING_SIZE);
    let rafRingHead = 0;
    let rafRingCount = 0;

    const perfStats = {
      frames: 0,
      stallsOver50ms: 0,
      maxFrameMs: 0,
      maxLogicMs: 0,
      maxLaneDecisionMs: 0,
      maxSignalMs: 0,
      maxHudMs: 0,
      maxRenderMs: 0,
      maxRafMs: 0,
      lastRenderMs: 0,
      lastLogicMs: 0,
      lastTotalMs: 0,
      lastCompMs: 0,
      winFrames: 0,
      winLastTs: performance.now(),
      fps: 0,
      realMax1sMs: 0,
      realOver50In1s: 0,
      longTasks: 0,
      maxLongTaskMs: 0,
      playLongTasks: 0,
      maxPlayLongTaskMs: 0
    };

    let longTaskObs = null;
    if (typeof PerformanceObserver !== 'undefined') {
      try {
        longTaskObs = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const playingNow = gameRef.current?.status === 'playing';
          for (let i = 0; i < entries.length; i++) {
            const dur = entries[i].duration;
            perfStats.longTasks++;
            if (dur > perfStats.maxLongTaskMs) perfStats.maxLongTaskMs = dur;
            if (playingNow) {
              perfStats.playLongTasks++;
              if (dur > perfStats.maxPlayLongTaskMs) perfStats.maxPlayLongTaskMs = dur;
            }
          }
        });
        longTaskObs.observe({ entryTypes: ['longtask'] });
      } catch {
        longTaskObs = null;
      }
    }

    let rafId = 0;
    let hasPrevRaf = false;
    let lastTs = 0;
    let lastPerfDomTs = 0;
    let hudTimer = 0;
    const lastHud = {
      distance: -1,
      score: -1,
      speedKmh: -1,
      slowed: false,
      slipRatio: 0,
      laneChanges: -1,
      signaling: -1
    };

    const loop = (now) => {
      if (disposed) return;
      rafId = requestAnimationFrame(loop);
      try {
      const tFrame0 = performance.now();
      const rafDtMs = hasPrevRaf ? Math.max(0, now - lastTs) : 16.67;
      if (hasPrevRaf) {
        rafIntervalRing[rafRingHead] = rafDtMs;
        rafTsRing[rafRingHead] = now;
        rafRingHead = (rafRingHead + 1) % RAF_RING_SIZE;
        if (rafRingCount < RAF_RING_SIZE) rafRingCount++;
      }
      hasPrevRaf = true;
      lastTs = now;
      const dt = Math.min(0.05, Math.max(0.001, rafDtMs / 1000));
      let frameLaneDecisionMs = 0;
      let frameSignalMs = 0;
      let frameHudMs = 0;
      const g = gameRef.current;
      if (g && g.status === 'playing') {
        if (rafDtMs > g.runWorstRafMs) g.runWorstRafMs = rafDtMs;
        if (rafDtMs > 50) g.runOver50Count++;
      }

      if (g && g.status === 'playing' && !modalOpenRef.current) {
        g.elapsed += dt;
        const speedProgress = Math.min(1, g.distance / 1750);
        g.baseSpeed = 19 + (46 - 19) * (1 - Math.pow(1 - speedProgress, 1.25));
        let targetSpeed = g.baseSpeed;
        if (g.slipTimer > 0) {
          g.slipTimer = Math.max(0, g.slipTimer - dt);
        }
        g.timeSinceLaneChange += dt;
        if (g.nearMissTimer > 0) {
          g.nearMissTimer = Math.max(0, g.nearMissTimer - dt);
          if (g.nearMissTimer <= 0) {
            g.nearMissStreak = 0;
          }
        }
        if (g.slowTimer > 0) {
          g.slowTimer = Math.max(0, g.slowTimer - dt);
          targetSpeed = g.baseSpeed * 0.54;
          g.wasSlowed = true;
        } else if (g.wasSlowed) {
          g.wasSlowed = false;
          // Trigger push to accelerate back up after curb slowdown
          if (g.playerY <= 0.04 && g.pushPhase === 0) g.pushPhase = 0.001;
        }
        // Trigger push only when accelerating noticeably as baseSpeed climbs
        if (g.baseSpeed - g.lastPushBaseSpeed >= 4.0) {
          g.lastPushBaseSpeed = g.baseSpeed;
          if (g.playerY <= 0.04 && g.slowTimer <= 0 && g.pushPhase === 0) {
            g.pushPhase = 0.001;
          }
        }
        const speedRate = targetSpeed < g.speed ? 7.5 : 3.2;
        g.speed += (targetSpeed - g.speed) * (1 - Math.exp(-speedRate * dt));

        g.distance += g.speed * 1.6 * dt;
        g.score = Math.floor(g.distance) + g.bonusPoints;

        hudTimer += dt;
        if (hudTimer >= 0.1) {
          hudTimer = 0;
          const nextDist = Math.floor(g.distance);
          const nextScore = g.score;
          const nextKmh = Math.round(g.speed * 1.6);
          const nextSlowed = g.slowTimer > 0;
          const nextSlip = g.slipTimer > 0 ? Math.round((g.slipTimer / 0.8) * 20) / 20 : 0;
          const nextLc = g.laneChanges;
          let nextSig = 0;
          for (let oi = 0; oi < g.objects.length; oi++) {
            const o = g.objects[oi];
            if (o.signalStarted && !o.changeDone && o.laneChange && o.z > -54 && o.z < -8) {
              nextSig++;
            }
          }
          if (
            nextDist !== lastHud.distance ||
            nextScore !== lastHud.score ||
            nextKmh !== lastHud.speedKmh ||
            nextSlowed !== lastHud.slowed ||
            nextSlip !== lastHud.slipRatio ||
            nextLc !== lastHud.laneChanges ||
            nextSig !== lastHud.signaling
          ) {
            lastHud.distance = nextDist;
            lastHud.score = nextScore;
            lastHud.speedKmh = nextKmh;
            lastHud.slowed = nextSlowed;
            lastHud.slipRatio = nextSlip;
            lastHud.laneChanges = nextLc;
            lastHud.signaling = nextSig;
            if (!flags.noHud) {
              const tHud0 = performance.now();
              setHud({
                distance: nextDist,
                score: nextScore,
                speedKmh: nextKmh,
                slowed: nextSlowed,
                slipRatio: nextSlip,
                laneChanges: nextLc,
                signaling: nextSig
              });
              frameHudMs += performance.now() - tHud0;
            }
          }
        }

        // Steering along a smooth curved trajectory (critically damped spring toward targetX)
        if (!keysRef.current.left && !keysRef.current.right && !dragRef.current.active) {
          g.steerDir = 0;
        }
        const latAccel = (g.targetX - g.playerX) * 210 - g.playerVx * 29.0;
        g.playerVx += latAccel * dt;
        g.playerX = Math.max(-4.30, Math.min(4.30, g.playerX + g.playerVx * dt));

        // Out-of-bounds check: cannot ride or land on sand, grass, or shoulder
        const OUT_LIMIT = ROAD_HALF_W - 0.55;
        if (Math.abs(g.playerX) > OUT_LIMIT && g.playerY <= 0.15) {
          const side = g.playerX > 0 ? 1 : -1;
          g.nearMissStreak = 0;
          g.nearMissTimer = 0;
          if (g.wasAirborne) {
            g.status = 'crashing';
            g.speed = 0;
            g.crashTimer = 0.8;
            g.crashSide = side;
            g.crashBodyPos = { x: 0, y: g.playerY, z: 0 };
            g.crashBodyVel = { x: side * 3.2, y: 5.0, z: 3.2 };
            g.crashBoardPos = { x: 0, y: g.playerY, z: 0 };
            g.crashBoardVel = { x: -side * 4.0, y: 1.8, z: 2.4 };
            g.shake = 0.32;
            sfx.crash(mutedRef.current);
          } else {
            g.playerX = side * OUT_LIMIT;
            g.lane = side < 0 ? 0 : 3;
            g.targetX = LANES_X[g.lane];
            g.playerVx = -side * 4.5;
            g.shake = Math.max(g.shake || 0, 0.14);
            pushPopup('¡BORDE!', '#F87171');
          }
        }

        // Vertical jump / gravity & truck-deck riding
        if (g.onTruck) {
          const t = g.onTruck;
          const overDeckX = Math.abs(g.playerX - t.x) <= 0.78;
          const overDeckZ = t.z - 3.0 <= Z_PLAYER && t.z + 4.9 >= Z_PLAYER;
          if (overDeckX && overDeckZ && g.playerY >= 0.05) {
            if (t.z + 2.8 >= Z_PLAYER) {
              // On rear ramp slope
              const rampT = Math.max(0, Math.min(1, (t.z + 4.8 - Z_PLAYER) / 2.0));
              const slopeY = rampT * 1.85;
              if (g.playerY <= slopeY + 0.15) {
                g.playerY = slopeY;
                g.playerVy = Math.max(0, g.playerVy);
              }
            } else if (g.playerY <= 1.92 && g.playerVy <= 0.1) {
              g.playerY = 1.85;
              g.playerVy = 0;
              g.wasAirborne = false;
              g.truckDistPoints += g.speed * 1.6 * dt * 2.5;
              if (g.truckDistPoints >= 10) {
                const add = Math.floor(g.truckDistPoints);
                g.truckDistPoints -= add;
                g.bonusPoints += add;
              }
            }
          } else if (overDeckX && t.z - 3.0 > Z_PLAYER && !t.completed) {
            t.completed = true;
            g.bonusPoints += 200;
            g.onTruck = null;
            g.playerVy = 4.2;
            g.wasAirborne = true;
            g.shake = Math.max(g.shake || 0, 0.12);
            sfx.airDodge(mutedRef.current);
            pushPopup('¡CAMIÓN COMPLETO +200!', '#4ADE80');
          } else {
            g.onTruck = null;
            g.wasAirborne = true;
          }
        }
        if (g.playerY > 0 || g.playerVy > 0) {
          if (!g.onTruck || g.playerVy > 0.1) {
            g.playerY += g.playerVy * dt;
            g.playerVy -= 28.0 * dt;
            const floorY = g.onTruck && g.onTruck.z + 2.8 < Z_PLAYER ? 1.85 : 0;
            if (g.playerY <= floorY) {
              g.playerY = floorY;
              g.playerVy = 0;
            }
          }
        }

        // Scroll road segments, PBR ground textures & instanced scenery
        const scrollDz = g.speed * dt;
        const uvStep = (scrollDz * 42) / 140;
        for (let pi = 0; pi < groundPbrs.length; pi++) {
          const pbr = groundPbrs[pi];
          pbr.map.offset.y = (pbr.map.offset.y + uvStep) % 1;
          pbr.normalMap.offset.y = pbr.map.offset.y;
          pbr.roughnessMap.offset.y = pbr.map.offset.y;
        }
        let curbAtZero = true;
        for (let i = 0; i < SEGMENT_COUNT; i++) {
          roadSegZ[i] += scrollDz;
          if (roadSegZ[i] > 12) {
            roadSegZ[i] -= SEGMENT_COUNT * SEGMENT_SPACING;
          }
          if (Math.abs(roadSegZ[i]) <= SEGMENT_SPACING * 0.52) {
            curbAtZero = !isMedianGap(i);
          }
        }
        g.hasMedianCurb = curbAtZero;
        updateRoadInstances();

        for (let si = 0; si < SCENERY_COUNT; si++) {
          sceneryZ[si] += scrollDz;
          if (sceneryZ[si] > 4.2) {
            sceneryZ[si] -= SCENERY_COUNT * SCENERY_SPACING;
          }
        }
        updateSceneryInstances();
        updatePalmInstances();

        // Stagger initial traffic: max 1 spawn per frame, far out of view (-145m)
        let spawnedThisFrame = false;
        if (!g.starterSpawned && !flags.noTraffic) {
          g.starterSpawned = true;
          spawnedThisFrame = true;
          const starterSame = acquireMesh('car_silver');
          starterSame.position.set(LANES_X[3], 0, -145);
          starterSame.rotation.y = Math.PI;
          const e = acquireObjEntry();
          e.type = 'car';
          e.poolKey = 'car_silver';
          e.dir = 'same';
          e.x = LANES_X[3];
          e.z = -145;
          e.halfW = 0.64;
          e.halfD = 1.85;
          e.dodged = false;
          e.hit = false;
          e.completed = false;
          e.nearMissAwarded = false;
          e.laneChange = false;
          e.signalStarted = false;
          e.changeTriggered = false;
          e.changeDone = false;
          e.mesh = starterSame;
          g.objects.push(e);
          g.spawnTimer = 0.35;
        }

        // Spawn 4-lane traffic, puddles & distance-scheduled truck-ramps (max 1 spawn/frame, far out of view)
        // Density keeps rising past the 1750m speed ceiling; rightPressure ramps early so camping right crashes <800m
        const density = Math.min(1, g.distance / 2800);
        const rightPressure = Math.min(1, g.distance / 900);
        const spawnZ = -(145 + Math.max(0, g.speed - 19) * 1.45);
        g.spawnTimer -= dt;
        if (!spawnedThisFrame && g.spawnTimer <= 0) {
          let b0 = false, b1 = false, b2 = false, b3 = false;
          let p0 = false, p1 = false, p2 = false, p3 = false;
          let puddleNearCount = 0;
          let sameNearSpawn = false;
          let oncomingNearSpawn = false;
          let truckInPlay = false;
          let truckDropZoneClear = true;

          for (let oi = 0; oi < g.objects.length; oi++) {
            const o = g.objects[oi];
            if (o.type === 'truck_ramp') {
              truckInPlay = true;
              if (o.z - o.halfD > spawnZ - 8 && o.z - o.halfD < spawnZ + 32) {
                truckDropZoneClear = false;
              }
            }
            if (o.type === 'car' || o.type === 'truck_ramp') {
              const checkZ = o.dir === 'same' ? spawnZ + 60 : spawnZ + 38;
              if (o.z < checkZ) {
                const hw = o.halfW + 0.5;
                if (Math.abs(LANES_X[0] - o.x) < hw) b0 = true;
                if (Math.abs(LANES_X[1] - o.x) < hw) b1 = true;
                if (Math.abs(LANES_X[2] - o.x) < hw) b2 = true;
                if (Math.abs(LANES_X[3] - o.x) < hw) b3 = true;
              }
              if (o.z < spawnZ + 26) {
                if (o.dir === 'same') sameNearSpawn = true;
                if (o.dir === 'oncoming') oncomingNearSpawn = true;
              }
            }
            if (o.type === 'puddle' && Math.abs(o.z - spawnZ) < 12) {
              if (!p0 && Math.abs(LANES_X[0] - o.x) < 0.8) { p0 = true; puddleNearCount++; }
              if (!p1 && Math.abs(LANES_X[1] - o.x) < 0.8) { p1 = true; puddleNearCount++; }
              if (!p2 && Math.abs(LANES_X[2] - o.x) < 0.8) { p2 = true; puddleNearCount++; }
              if (!p3 && Math.abs(LANES_X[3] - o.x) < 0.8) { p3 = true; puddleNearCount++; }
            }
          }

          const freeOncomingCount = (b0 ? 0 : 1) + (b1 ? 0 : 1);
          const freeSameCount = (b2 ? 0 : 1) + (b3 ? 0 : 1);
          const totalFree = freeOncomingCount + freeSameCount;
          let nearMedianGap = false;
          for (let si = 0; si < roadSegZ.length; si++) {
            if (isMedianGap(si) && roadSegZ[si] > spawnZ - 16 && roadSegZ[si] < spawnZ + 10) {
              nearMedianGap = true;
              break;
            }
          }
          const roll = Math.random();

          if (
            !flags.noTraffic &&
            g.distance >= g.nextTruckDist &&
            !truckInPlay &&
            !sameNearSpawn &&
            freeSameCount >= 1
          ) {
            const laneIdx = !b2 && !b3 ? (Math.random() < 0.5 ? 2 : 3) : !b2 ? 2 : 3;
            const laneX = LANES_X[laneIdx];
            const truckMesh = acquireMesh('truck_ramp');
            truckMesh.position.set(laneX, 0, spawnZ);
            const e = acquireObjEntry();
            e.type = 'truck_ramp';
            e.poolKey = 'truck_ramp';
            e.dir = 'same';
            e.x = laneX;
            e.z = spawnZ;
            e.halfW = 0.84;
            e.halfD = 4.8;
            e.completed = false;
            e.dodged = false;
            e.hit = false;
            e.nearMissAwarded = false;
            e.laneChange = false;
            e.signalStarted = false;
            e.changeTriggered = false;
            e.changeDone = false;
            e.mesh = truckMesh;
            g.objects.push(e);
            g.nextTruckDist = g.distance + 600 + Math.random() * 300;
            g.spawnTimer = 0.85;
          } else if (roll < 0.25 && truckDropZoneClear) {
            let eCount = 0;
            let e0 = -1, e1 = -1, e2 = -1, e3 = -1;
            const assignE = (li) => {
              if (eCount === 0) e0 = li;
              else if (eCount === 1) e1 = li;
              else if (eCount === 2) e2 = li;
              else e3 = li;
              eCount++;
            };
            if (!b0 && !p0) assignE(0);
            if (!b1 && !p1 && !nearMedianGap) assignE(1);
            if (!b2 && !p2 && !nearMedianGap) assignE(2);
            if (!b3 && !p3) assignE(3);
            if (eCount >= 2 && puddleNearCount < 2) {
              const pick = Math.floor(Math.random() * eCount);
              const chosenLi = pick === 0 ? e0 : pick === 1 ? e1 : pick === 2 ? e2 : e3;
              const laneX = LANES_X[chosenLi];
              const puddleMesh = acquireMesh('puddle');
              puddleMesh.position.set(laneX, 0, spawnZ);
              const e = acquireObjEntry();
              e.type = 'puddle';
              e.poolKey = 'puddle';
              e.dir = '';
              e.x = laneX;
              e.z = spawnZ;
              e.halfW = 0.95;
              e.halfD = 0.95;
              e.hit = false;
              e.dodged = false;
              e.completed = false;
              e.nearMissAwarded = false;
              e.laneChange = false;
              e.signalStarted = false;
              e.changeTriggered = false;
              e.changeDone = false;
              e.mesh = puddleMesh;
              g.objects.push(e);
              g.spawnTimer = 0.48 - density * 0.16;
            } else {
              g.spawnTimer = 0.16;
            }
          } else if (!flags.noTraffic && totalFree >= 2) {
            const sameChance = 0.56 + rightPressure * 0.10;
            const wantSame = Math.random() < sameChance;
            if (wantSame && truckDropZoneClear && !sameNearSpawn && freeSameCount >= 1) {
              const otherSame = g.lastSameLane === 2 ? 3 : 2;
              const otherFree = otherSame === 2 ? !b2 : !b3;
              const laneIdx = otherFree ? otherSame : (!b2 ? 2 : 3);
              g.lastSameLane = laneIdx;
              const laneX = LANES_X[laneIdx];
              const poolKey = Math.random() < 0.5 ? 'car_silver' : 'car_red';
              const carMesh = acquireMesh(poolKey);
              carMesh.position.set(laneX, 0, spawnZ);
              carMesh.rotation.y = Math.PI;
              const changeChance = 0.35 + density * 0.12;
              const canLaneChange =
                g.distance > 25 && (g.carsSinceLaneChange >= 2 || Math.random() < changeChance);
              if (g.distance > 25) {
                g.carsSinceLaneChange = canLaneChange ? 0 : g.carsSinceLaneChange + 1;
              }
              const targetIdx = laneIdx === 2 ? 3 : 2;
              const e = acquireObjEntry();
              e.type = 'car';
              e.poolKey = poolKey;
              e.dir = 'same';
              e.x = laneX;
              e.z = spawnZ;
              e.halfW = 0.64;
              e.halfD = 1.85;
              e.dodged = false;
              e.hit = false;
              e.completed = false;
              e.nearMissAwarded = false;
              e.laneChange = canLaneChange;
              e.targetLaneIdx = targetIdx;
              e.signalDir = canLaneChange ? (targetIdx > laneIdx ? 1 : -1) : 0;
              e.changeStartX = laneX;
              e.targetLaneX = canLaneChange ? LANES_X[targetIdx] : laneX;
              e.signalStarted = false;
              e.signalElapsed = 0;
              e.changeTriggered = false;
              e.changeT = 0;
              e.changeDone = false;
              e.mesh = carMesh;
              g.objects.push(e);
              g.spawnTimer = Math.max(0.28, 0.68 - rightPressure * 0.22 - density * 0.18);
            } else if (!oncomingNearSpawn && freeOncomingCount >= 1 && totalFree >= 2) {
              const laneIdx = !b0 && !b1 ? (Math.random() < 0.5 ? 0 : 1) : !b0 ? 0 : 1;
              const laneX = LANES_X[laneIdx];
              const poolKey = Math.random() < 0.5 ? 'car_silver' : 'car_red';
              const carMesh = acquireMesh(poolKey);
              carMesh.position.set(laneX, 0, spawnZ);
              const changeChance = 0.30 + density * 0.12;
              const canLaneChange =
                g.distance > 40 && (g.carsSinceLaneChange >= 2 || Math.random() < changeChance);
              if (g.distance > 25) {
                g.carsSinceLaneChange = canLaneChange ? 0 : g.carsSinceLaneChange + 1;
              }
              const targetIdx = laneIdx === 0 ? 1 : 0;
              const e = acquireObjEntry();
              e.type = 'car';
              e.poolKey = poolKey;
              e.dir = 'oncoming';
              e.x = laneX;
              e.z = spawnZ;
              e.halfW = 0.64;
              e.halfD = 1.85;
              e.dodged = false;
              e.hit = false;
              e.completed = false;
              e.nearMissAwarded = false;
              e.laneChange = canLaneChange;
              e.targetLaneIdx = targetIdx;
              e.signalDir = canLaneChange ? (targetIdx > laneIdx ? 1 : -1) : 0;
              e.changeStartX = laneX;
              e.targetLaneX = canLaneChange ? LANES_X[targetIdx] : laneX;
              e.signalStarted = false;
              e.signalElapsed = 0;
              e.changeTriggered = false;
              e.changeT = 0;
              e.changeDone = false;
              e.mesh = carMesh;
              g.objects.push(e);
              g.spawnTimer = Math.max(0.32, 0.82 - density * 0.42);
            } else {
              g.spawnTimer = 0.24;
            }
          } else {
            g.spawnTimer = 0.24;
          }
        }

        // Update objects & check collisions
        for (let i = g.objects.length - 1; i >= 0; i--) {
          const obj = g.objects[i];
          let objSpeed = g.speed;
          let wheelSpin = objSpeed;
          if (obj.type === 'car' || obj.type === 'truck_ramp') {
            if (obj.dir === 'same') {
              // Same-direction cars & trucks accelerate in parallel so overtaking difference stays consistent
              const overtakeDelta = obj.type === 'truck_ramp' ? 10.5 + density * 3.5 : 9.5 + density * 4.5;
              const carForwardSpeed = Math.min(
                g.speed * 0.78,
                Math.max(8, g.baseSpeed - overtakeDelta)
              );
              objSpeed = g.speed - carForwardSpeed;
              wheelSpin = -carForwardSpeed;
            } else {
              // Oncoming closing speed starts gentler (1.20x) and scales up with distance (1.48x)
              objSpeed = g.speed * (1.20 + density * 0.28);
              wheelSpin = objSpeed;
            }
          }
          obj.z += objSpeed * dt;
          obj.mesh.position.z = obj.z;
          if (isNarrowMobile && obj.type === 'car' && obj.mesh.userData?.bodyMesh) {
            obj.mesh.userData.bodyMesh.castShadow = !flags.noShadows && obj.z > -28;
          }

          // Legible amber turn signals for lane-changing cars (zero-allocation)
          if (!flags.noLaneChanges && obj.type === 'car' && obj.laneChange && !obj.changeDone && obj.mesh.userData?.signals) {
            const sig = obj.mesh.userData.signals;
            const triggerZ = obj.dir === 'oncoming' ? -95 : -44;
            const minSafeZ = obj.dir === 'oncoming' ? -62 : -20;
            if (!obj.signalStarted && obj.z > triggerZ && obj.z < minSafeZ) {
              const tDec0 = performance.now();
              let blockedOrChanging = false;
              for (let j = 0; j < g.objects.length; j++) {
                const other = g.objects[j];
                if (other === obj || other.dir !== obj.dir) continue;
                if (
                  Math.abs(other.x - obj.targetLaneX) < 1.1 &&
                  Math.abs(other.z - obj.z) < 4.0
                ) {
                  blockedOrChanging = true;
                  break;
                }
                if (other.type === 'car' && other.signalStarted && !other.changeDone) {
                  blockedOrChanging = true;
                  break;
                }
              }
              const skaterUnsafe =
                (g.slipTimer > 0 && obj.targetLaneIdx === g.lane) || obj.z > -16;
              if (!blockedOrChanging && !skaterUnsafe) {
                obj.signalStarted = true;
                obj.signalElapsed = 0;
              }
              frameLaneDecisionMs += performance.now() - tDec0;
            } else if (!obj.signalStarted && obj.z >= minSafeZ) {
              obj.laneChange = false;
            }

            if (obj.signalStarted) {
              const tSig0 = performance.now();
              obj.signalElapsed += dt;
              if (!obj.changeTriggered && obj.signalElapsed >= 1.02) {
                const skaterUnsafeNow =
                  (g.slipTimer > 0 && obj.targetLaneIdx === g.lane) || obj.z > -10;
                if (skaterUnsafeNow) {
                  obj.laneChange = false;
                  obj.signalStarted = false;
                } else {
                  obj.changeTriggered = true;
                  obj.changeStartX = obj.x;
                  obj.changeT = 0;
                }
              }
              if (obj.changeTriggered) {
                const dur = obj.dir === 'oncoming' ? 0.34 : 0.48;
                obj.changeT = Math.min(1, obj.changeT + dt / dur);
                const s = obj.changeT * obj.changeT * (3 - 2 * obj.changeT);
                obj.x = obj.changeStartX + (obj.targetLaneX - obj.changeStartX) * s;
                obj.mesh.position.x = obj.x;
                if (obj.changeT >= 1) {
                  obj.x = obj.targetLaneX;
                  obj.mesh.position.x = obj.x;
                  obj.changeDone = true;
                  g.laneChanges += 1;
                }
              }
              if (!flags.noIndicators) {
                const activeWindow = obj.signalStarted && !obj.changeDone && obj.laneChange && obj.z < -8;
                const blinkOn = activeWindow && (tNow * 5.0) % 1 < 0.75;
                const showLeftMesh = obj.dir === 'same' ? obj.signalDir > 0 : obj.signalDir < 0;
                const showRightMesh = obj.dir === 'same' ? obj.signalDir < 0 : obj.signalDir > 0;
                for (let si = 0; si < sig.left.length; si++) sig.left[si].visible = blinkOn && showLeftMesh;
                for (let si = 0; si < sig.right.length; si++) sig.right[si].visible = blinkOn && showRightMesh;
              }
              frameSignalMs += performance.now() - tSig0;
            }
          }

          if ((obj.type === 'car' || obj.type === 'truck_ramp') && obj.mesh.userData?.wheels) {
            const wheels = obj.mesh.userData.wheels;
            const dWheel = wheelSpin * dt * 2.4;
            for (let wi = 0; wi < wheels.length; wi++) {
              wheels[wi].rotation.x += dWheel;
            }
          }

          if (obj.z > Z_DESPAWN) {
            if (g.onTruck === obj) g.onTruck = null;
            releaseMesh(obj.poolKey, obj.mesh);
            obj.mesh = null;
            objEntryPool.push(obj);
            const lastIdx = g.objects.length - 1;
            if (i !== lastIdx) g.objects[i] = g.objects[lastIdx];
            g.objects.pop();
            continue;
          }

          const hitZ = Math.abs(obj.z - Z_PLAYER) < obj.halfD + 0.52;
          const hitX = Math.abs(g.playerX - obj.x) < obj.halfW + 0.24;

          if (obj.type === 'truck_ramp') {
            const dxTruck = Math.abs(g.playerX - obj.x);
            const inRearRampZ = obj.z + 2.4 <= Z_PLAYER + 0.5 && obj.z + 4.9 >= Z_PLAYER - 0.5;
            if (inRearRampZ && dxTruck <= 0.65 && g.playerY < 2.0) {
              const rampT = Math.max(0, Math.min(1, (obj.z + 4.8 - Z_PLAYER) / 2.0));
              g.playerY = Math.max(g.playerY, rampT * 1.85);
              if (g.onTruck !== obj) {
                g.onTruck = obj;
                g.truckDistPoints = 0;
                sfx.ramp(mutedRef.current);
                pushPopup('¡SOBRE EL CAMIÓN!', '#FDE047');
              }
            } else if (
              g.onTruck !== obj &&
              Math.abs(obj.z - Z_PLAYER) < obj.halfD + 0.45 &&
              dxTruck > 0.65 &&
              dxTruck < obj.halfW + 0.35 &&
              g.playerY < 1.65
            ) {
              // Graze side of truck -> soft bounce to adjacent right lane without dying
              const adjLane = g.lane === 2 ? 3 : 2;
              g.lane = adjLane;
              g.targetX = LANES_X[adjLane];
              g.playerVx = (LANES_X[adjLane] >= g.playerX ? 1 : -1) * 5.0;
              g.shake = Math.max(g.shake || 0, 0.16);
              sfx.puddle(mutedRef.current);
              pushPopup('¡ROCE!', '#FACC15');
            } else if (
              g.onTruck !== obj &&
              Math.abs(obj.z - Z_PLAYER) < obj.halfD + 0.35 &&
              dxTruck <= 0.65 &&
              g.playerY < 1.55
            ) {
              const side = g.playerX >= obj.x ? 1 : -1;
              g.status = 'crashing';
              g.speed = 0;
              g.nearMissStreak = 0;
              g.nearMissTimer = 0;
              g.crashTimer = 0.8;
              g.crashSide = side;
              g.crashBodyPos = { x: 0, y: g.playerY, z: 0 };
              g.crashBodyVel = { x: side * (3.0 + Math.random() * 1.2), y: 5.0, z: 3.2 };
              g.crashBoardPos = { x: 0, y: g.playerY, z: 0 };
              g.crashBoardVel = { x: -side * (4.0 + Math.random() * 1.4), y: 1.8, z: 2.4 };
              g.shake = 0.32;
              sfx.crash(mutedRef.current);
              break;
            }
          } else if (hitZ && hitX) {
            if (obj.type === 'puddle' && !obj.hit && g.playerY < 0.30) {
              obj.hit = true;
              g.slipTimer = 0.8;
              g.nearMissStreak = 0;
              g.nearMissTimer = 0;
              g.shake = Math.max(g.shake || 0, 0.11);
              sfx.puddle(mutedRef.current);
              if (!flags.noParticles) {
                for (let p = 0; p < 14; p++) {
                  const pm = particlePool.length > 0 ? particlePool.pop() : null;
                  if (!pm) break;
                  const sSize = 0.22 + Math.random() * 0.14;
                  pm.scale.set(sSize, sSize, 1);
                  pm.position.set(g.playerX, 0.25, Z_PLAYER);
                  pm.visible = true;
                  const pt = acquireParticleEntry();
                  pt.mesh = pm;
                  pt.vx = (Math.random() - 0.5) * 6.5;
                  pt.vy = 3.5 + Math.random() * 4.5;
                  pt.vz = (Math.random() - 0.5) * 4.0;
                  pt.life = 0.48;
                  g.particles.push(pt);
                }
              }
            } else if (obj.type === 'car') {
              const clearY = 1.55;
              if (g.playerY >= clearY) {
                if (!obj.dodged) {
                  obj.dodged = true;
                  g.bonusPoints += 100;
                  g.shake = Math.max(g.shake || 0, 0.14);
                  sfx.airDodge(mutedRef.current);
                  pushPopup('+100 AIRE!', '#4ADE80');
                }
              } else {
                const side = g.playerX >= obj.x ? 1 : -1;
                const frontZ = -(obj.halfD + 0.45);
                if (obj.z > frontZ) {
                  obj.z = frontZ;
                  obj.mesh.position.z = frontZ;
                }
                g.status = 'crashing';
                g.speed = 0;
                g.nearMissStreak = 0;
                g.nearMissTimer = 0;
                g.crashTimer = 0.8;
                g.crashSide = side;
                g.crashBodyPos = { x: 0, y: g.playerY, z: 0 };
                g.crashBodyVel = { x: side * (3.0 + Math.random() * 1.2), y: 5.0, z: 3.2 };
                g.crashBoardPos = { x: 0, y: g.playerY, z: 0 };
                g.crashBoardVel = { x: -side * (4.0 + Math.random() * 1.4), y: 1.8, z: 2.4 };
                g.shake = 0.32;
                sfx.crash(mutedRef.current);
                break;
              }
            }
          }

          // Near-miss bonus (+150, multiplier capped at x5, 5s decay) — mutually exclusive with collision:
          // ONLY after car passes skater plane (obj.z > Z_PLAYER) in adjacent lane without colliding
          if (g.status === 'playing' && obj.type === 'car' && !obj.nearMissAwarded && !(hitZ && hitX)) {
            const centeredInLane =
              Math.abs(g.playerX - LANES_X[g.lane]) < 0.35 && Math.abs(g.playerX) > 0.7;
            const onLeftSide = g.lane <= 1 && g.playerX < -0.5;
            const onRightSide = g.lane >= 2 && g.playerX > 0.5;
            const activeInInnerRight = g.lane !== 2 || (g.playerLaneChanges > 0 && g.timeSinceLaneChange <= 3.0);
            const sameSideOncoming = obj.dir === 'oncoming' && obj.x < -0.5 && onLeftSide;
            const gapOncoming =
              !g.hasMedianCurb &&
              obj.dir === 'oncoming' &&
              obj.x < -0.5 &&
              g.lane === 2 &&
              g.playerLaneChanges > 0 &&
              g.timeSinceLaneChange <= 1.5;
            const sameSideSameDir = obj.dir === 'same' && obj.x > 0.5 && onRightSide && activeInInnerRight;
            const validNearMissSide = sameSideOncoming || gapOncoming || sameSideSameDir;
            const dxCar = Math.abs(g.playerX - obj.x);
            if (
              centeredInLane &&
              validNearMissSide &&
              obj.z > Z_PLAYER &&
              obj.z < obj.halfD + 0.85 &&
              dxCar >= obj.halfW + 0.35 &&
              dxCar < obj.halfW + 1.75
            ) {
              obj.nearMissAwarded = true;
              g.nearMissStreak = Math.min(5, (g.nearMissStreak || 0) + 1);
              g.nearMissTimer = 5.0;
              const mult = g.nearMissStreak;
              const pts = 150 * mult;
              g.bonusPoints += pts;
              g.shake = Math.max(g.shake || 0, 0.13);
              sfx.airDodge(mutedRef.current);
              pushPopup(
                mult > 1 ? `¡CASI x${mult}! +${pts}` : `¡CASI! +${pts}`,
                mult > 1 ? '#FACC15' : '#F472B6'
              );
            }
          }
        }

        // Update 3D splash particles
        for (let i = g.particles.length - 1; i >= 0; i--) {
          const pt = g.particles[i];
          pt.mesh.position.x += pt.vx * dt;
          pt.mesh.position.y += pt.vy * dt;
          pt.mesh.position.z += pt.vz * dt;
          pt.vy -= 18 * dt;
          pt.life -= dt;
          if (pt.life <= 0 || pt.mesh.position.y < 0) {
            pt.mesh.visible = false;
            particlePool.push(pt.mesh);
            pt.mesh = null;
            particleEntryPool.push(pt);
            const lastPtIdx = g.particles.length - 1;
            if (i !== lastPtIdx) g.particles[i] = g.particles[lastPtIdx];
            g.particles.pop();
          }
        }
      } else if (g && g.status === 'crashing') {
        g.crashTimer = Math.max(0, g.crashTimer - dt);
        g.speed = 0;

        // Thrown character physics
        g.crashBodyPos.x += g.crashBodyVel.x * dt;
        g.crashBodyPos.y += g.crashBodyVel.y * dt;
        g.crashBodyPos.z += g.crashBodyVel.z * dt;
        g.crashBodyVel.y -= 18.0 * dt;
        if (g.crashBodyPos.y < 0.14) {
          g.crashBodyPos.y = 0.14;
          g.crashBodyVel.y = Math.abs(g.crashBodyVel.y) * 0.25;
          g.crashBodyVel.x *= 0.85;
          g.crashBodyVel.z *= 0.85;
        }

        // Skateboard rolling away physics
        g.crashBoardPos.x += g.crashBoardVel.x * dt;
        g.crashBoardPos.y += g.crashBoardVel.y * dt;
        g.crashBoardPos.z += g.crashBoardVel.z * dt;
        g.crashBoardVel.y -= 16.0 * dt;
        if (g.crashBoardPos.y < 0) {
          g.crashBoardPos.y = 0;
          g.crashBoardVel.y = Math.abs(g.crashBoardVel.y) * 0.32;
        }

        if (g.crashTimer <= 0) {
          g.status = 'gameover';
          setDiagSummary({
            mode: flags.modeLabel,
            worstMs: Math.round(g.runWorstRafMs),
            over50Count: g.runOver50Count
          });
          setHud({ distance: Math.floor(g.distance), score: g.score, speedKmh: 0, slowed: false, slipRatio: 0 });
          setUiState('gameover');
          if (onGameOverRef.current) {
            onGameOverRef.current(g.score);
          }
        }
      }

      if (g && (g.status === 'playing' || g.status === 'crashing')) {
        let carShadowIdx = 0;
        for (let i = 0; i < g.objects.length && carShadowIdx < 40; i++) {
          const o = g.objects[i];
          if (o.type === 'car') {
            dummyObj.position.set(o.x, 0.012, o.z);
            dummyObj.rotation.set(-Math.PI / 2, 0, 0);
            dummyObj.scale.set(1, 1, 1);
            dummyObj.updateMatrix();
            carShadowInstanced.setMatrixAt(carShadowIdx++, dummyObj.matrix);
          }
        }
        carShadowInstanced.count = carShadowIdx;
        if (carShadowIdx > 0) carShadowInstanced.instanceMatrix.needsUpdate = true;
      } else {
        carShadowInstanced.count = 0;
      }

      // Animation states: cruise (bent knees + arm sway), push (ground-touching on speed change), carve, & ollie
      const px = g ? g.playerX : 0;
      const py = g ? g.playerY : 0;
      const steer = g ? g.steerDir : 0;
      const tNow = now * 0.001;
      const isPlaying = Boolean(g && g.status === 'playing');

      let carve = 0;
      let pushLift = 0;
      let pushStroke = 0;
      let preCrouch = 0;
      let popWeight = 0;
      let levelWeight = 0;
      let tuckWeight = 0;
      let landWeight = 0;

      if (g && isPlaying) {
        const targetCarve = Math.max(-1, Math.min(1, g.playerVx / 5.4));
        g.smoothCarve += (targetCarve - g.smoothCarve) * (1 - Math.exp(-10.0 * dt));
        carve = g.smoothCarve;

        // 2. Fluid, pronounced back-foot push cycle (ONLY when accelerating or losing speed)
        if (g.pushPhase > 0) {
          g.pushPhase += dt / 0.88;
          if (g.pushPhase >= 1 || py > 0.12 || preCrouch > 0.25) {
            g.pushPhase = 0;
          } else {
            const p = g.pushPhase;
            if (p < 0.24) {
              pushLift = Math.sin((p / 0.24) * Math.PI * 0.5);
              pushStroke = 0.58 * pushLift;
            } else if (p < 0.70) {
              pushLift = 1;
              const s = (p - 0.24) / 0.46;
              pushStroke = 0.58 - s * 1.40; // Smooth, marked push stroke along asphalt
            } else {
              const r = (p - 0.70) / 0.30;
              pushLift = Math.cos(r * Math.PI * 0.5);
              pushStroke = -0.82 * pushLift;
            }
          }
        }

        // 3. Ollie phases: tail pop -> front-foot level & knee tuck
        if (g.ollieTimer > 0) {
          g.ollieTimer += dt;
          const ot = g.ollieTimer;
          if (ot < 0.18) {
            popWeight = Math.sin((ot / 0.18) * Math.PI);
          }
          if (ot >= 0.12 && py > 0.05) {
            levelWeight = Math.min(1, (ot - 0.12) / 0.22);
            tuckWeight = Math.sin(Math.min(1, (ot - 0.08) / 0.55) * Math.PI * 0.5);
          }
          if (py <= 0.02 && ot > 0.25) {
            g.ollieTimer = 0;
          }
        }

        // 4. Landing absorption with deep knee flex & elastic rebound
        if (g.wasAirborne && py <= 0.02 && g.playerVy <= 0) {
          g.wasAirborne = false;
          g.landingTimer = 0.46;
        }
        if (g.landingTimer > 0) {
          g.landingTimer = Math.max(0, g.landingTimer - dt);
          const u = 1 - g.landingTimer / 0.46;
          landWeight =
            u < 0.38
              ? Math.sin((u / 0.38) * Math.PI * 0.5)
              : Math.cos(((u - 0.38) / 0.62) * Math.PI * 0.5) -
                0.28 * Math.sin(((u - 0.38) / 0.62) * Math.PI * 2);
        }
      }

      if (skaterModel.wheels && (isPlaying || g?.status === 'crashing')) {
        const wSpeed = g?.status === 'crashing' ? 28 : g.speed * 5.2;
        for (const w of skaterModel.wheels) {
          w.rotation.x -= wSpeed * dt;
        }
      }

      const terrainBump =
        isPlaying && py <= 0.04 ? Math.sin(tNow * 9.5) * 0.55 + Math.sin(tNow * 15.8) * 0.45 : 0;
      const airBlend = Math.min(1, py / 0.55);

      const rig = skaterModel.rig;
      if (g?.status === 'crashing' && rig?.body && rig?.board) {
        // 0.8s crash: character thrown & tumbling, skateboard rolling away separately
        skaterModel.root.position.set(px, 0, Z_PLAYER);
        skaterModel.shadow.visible = false;
        skaterModel.skater.rotation.set(0, 0, 0);

        const bRest = rig.board.userData.restPos;
        rig.board.position.set(
          bRest.x + g.crashBoardPos.x,
          bRest.y + g.crashBoardPos.y,
          bRest.z + g.crashBoardPos.z
        );
        rig.board.rotation.y += g.crashSide * 4.5 * dt;
        rig.board.rotation.z += g.crashSide * 2.2 * dt;

        const bodyRest = rig.body.userData.restPos;
        rig.body.position.set(
          bodyRest.x + g.crashBodyPos.x,
          bodyRest.y + g.crashBodyPos.y,
          bodyRest.z + g.crashBodyPos.z
        );
        rig.body.rotation.x -= 8.5 * dt;
        rig.body.rotation.z += g.crashSide * 5.5 * dt;
        if (rig.leftArm && rig.rightArm) {
          rig.leftArm.rotation.z = rig.leftArm.userData.restRot.z - 1.0;
          rig.rightArm.rotation.z = rig.rightArm.userData.restRot.z + 1.0;
        }
      } else {
        skaterModel.shadow.visible = true;
        skaterModel.root.position.set(px, py + terrainBump * 0.008, Z_PLAYER);
        skaterModel.shadow.position.set(px, 0.016, Z_PLAYER);
        const shadowScale = Math.max(0.45, 1 - py * 0.18);
        skaterModel.shadow.scale.set(shadowScale, shadowScale, 1);
        if (skaterModel.shadow.material) {
          skaterModel.shadow.material.opacity = Math.max(0.18, 0.85 - py * 0.28);
        }

        // Unified carving lean + ollie pitch + puddle slip wobble
        const slipBlend = isPlaying && g?.slipTimer > 0 ? Math.min(1, g.slipTimer / 0.15) : 0;
        const slipYaw = slipBlend * Math.sin(tNow * 22) * 0.48;
        const slipRoll = slipBlend * Math.cos(tNow * 16) * 0.18;
        const olliePitch =
          airBlend > 0.04 || popWeight > 0.04
            ? popWeight * 0.24 + airBlend * (0.16 * (1 - levelWeight) - 0.05 * levelWeight)
            : 0;
        skaterModel.skater.rotation.z = -carve * 0.44 + slipRoll;
        skaterModel.skater.rotation.y = -carve * 0.28 + slipYaw;
        skaterModel.skater.rotation.x = olliePitch;

        if (rig?.body) {
          const swayPhase = tNow * 3.4;
          const armSway = Math.sin(swayPhase);

          // Reset crash offsets and keep board tucked right under both feet in air
          if (rig.board) {
            const bRestPos = rig.board.userData.restPos;
            const bRestRot = rig.board.userData.restRot;
            rig.board.position.set(bRestPos.x, bRestPos.y + tuckWeight * 0.12, bRestPos.z);
            rig.board.rotation.set(
              bRestRot.x + popWeight * 0.12,
              bRestRot.y + slipYaw * 0.65,
              bRestRot.z
            );
          }

          // Foot-locked knee flexion: cruise pump + carve compression + crouch + deep landing rebound
          const cruiseFlex = isPlaying && py <= 0.04 ? 0.14 + 0.055 * Math.sin(tNow * 3.8) : 0.08;
          const carveFlex = Math.abs(carve) * 0.18 * (1 - airBlend);
          const groundFlex =
            (cruiseFlex + carveFlex + preCrouch * 0.36 + landWeight * 0.54) * (1 - airBlend);
          const frontPushBend = pushLift * 0.30;

          // Keep shoes pressed onto deck on ground AND when tucked in air
          const bodyRest = rig.body.userData.restPos;
          rig.body.rotation.set(0, 0, 0);
          rig.body.position.set(
            bodyRest.x,
            bodyRest.y - (groundFlex + frontPushBend) * 0.135 - tuckWeight * 0.02,
            bodyRest.z
          );

          // Torso & shoulders: forward athletic lean & carve lean (no pointless side-to-side dancing)
          if (rig.torso) {
            const tRest = rig.torso.userData.restRot;
            rig.torso.rotation.x =
              tRest.x -
              pushLift * 0.30 -
              preCrouch * 0.28 -
              Math.max(0, landWeight) * 0.28 -
              Math.abs(carve) * 0.14;
            rig.torso.rotation.y = tRest.y - carve * 0.18;
            rig.torso.rotation.z = tRest.z - carve * 0.16;
          }

          // Front leg: locked on front truck during cruise, carve, push, crouch, ollie, and landing
          if (rig.leftLeg && rig.leftKnee) {
            const lRest = rig.leftLeg.userData.restRot;
            const lkRest = rig.leftKnee.userData.restRot;
            rig.leftLeg.rotation.x =
              lRest.x +
              (groundFlex + frontPushBend) * 0.50 +
              tuckWeight * 0.42 +
              levelWeight * 0.12;
            rig.leftKnee.rotation.x =
              lkRest.x - (groundFlex + frontPushBend) * 1.00 - tuckWeight * 0.68;
          }

          // Back leg: locked on rear truck when riding/jumping; steps down to touch asphalt & push when accelerating/slowing
          if (rig.rightLeg && rig.rightKnee) {
            const rRest = rig.rightLeg.userData.restRot;
            const rkRest = rig.rightKnee.userData.restRot;
            if (pushLift > 0.01) {
              rig.rightLeg.rotation.x = rRest.x + pushStroke * 0.85;
              rig.rightLeg.rotation.z = rRest.z + pushLift * 0.24;
              rig.rightKnee.rotation.x =
                rkRest.x + pushLift * 0.42 - Math.max(0, -pushStroke) * 0.36;
            } else {
              rig.rightLeg.rotation.x =
                rRest.x + groundFlex * 0.50 - popWeight * 0.18 + tuckWeight * 0.42;
              rig.rightLeg.rotation.z = rRest.z;
              rig.rightKnee.rotation.x =
                rkRest.x - groundFlex * 1.00 + popWeight * 0.18 - tuckWeight * 0.68;
            }
          }

          // Arms:
          // - Cruising: close to body, small symmetric swing (never crossing behind back)
          // - Pushing: symmetric swing opposite to pushing leg
          // - Carving: outward balance opening with counterweight opposite to turn direction
          // - Slipping: wide balance arms waving asymmetrically
          // - Landing: arms dip & absorb impact alongside knee flex
          // - Air (ramp/ollie): clean outward T-pose
          if (rig.leftArm && rig.rightArm) {
            const laRest = rig.leftArm.userData.restRot;
            const raRest = rig.rightArm.userData.restRot;
            const cruiseArmSwing = (1 - airBlend) * (pushLift > 0.01 ? 0 : armSway * 0.08);
            const pushArmSwing = pushStroke * 0.65;
            const landAbsorbX = Math.max(0, landWeight) * 0.32;
            const landAbsorbZ = Math.max(0, landWeight) * 0.34;
            const carveAbs = Math.abs(carve) * (1 - airBlend);
            const leftCounterZ = carveAbs * 0.24 + Math.max(0, carve) * (1 - airBlend) * 0.32;
            const rightCounterZ = carveAbs * 0.24 + Math.max(0, -carve) * (1 - airBlend) * 0.32;
            const airOpenZ = airBlend * 0.96;
            const slipArmLeftZ = slipBlend * (0.78 + Math.sin(tNow * 22) * 0.22);
            const slipArmRightZ = slipBlend * (0.78 - Math.sin(tNow * 22) * 0.22);

            // LeftArm (-X side): negative rotation.z opens arm OUTWARD
            rig.leftArm.rotation.x =
              laRest.x +
              cruiseArmSwing +
              pushArmSwing +
              preCrouch * 0.20 +
              landAbsorbX;
            rig.leftArm.rotation.z =
              laRest.z -
              Math.max(airOpenZ, landAbsorbZ, leftCounterZ, slipArmLeftZ) +
              preCrouch * 0.06;

            // RightArm (+X side): positive rotation.z opens arm OUTWARD
            rig.rightArm.rotation.x =
              raRest.x -
              cruiseArmSwing -
              pushArmSwing +
              preCrouch * 0.20 +
              landAbsorbX;
            rig.rightArm.rotation.z =
              raRest.z +
              Math.max(airOpenZ, landAbsorbZ, rightCounterZ, slipArmRightZ) -
              preCrouch * 0.06;
          }
        } else {
          const targetRoll = -carve * 0.28;
          skaterModel.skater.rotation.z += (targetRoll - skaterModel.skater.rotation.z) * 0.22;
          if (skaterModel.leftArm && skaterModel.rightArm) {
            skaterModel.leftArm.rotation.z = 0.42 + (py > 0.1 ? 0.55 : -carve * 0.2);
            skaterModel.rightArm.rotation.z = -0.42 + (py > 0.1 ? -0.55 : -carve * 0.2);
          }
        }
      }

      // Third-person camera: subtle skating sway, speed-reactive FOV, dodge shake & edge blur
      const speedNorm = isPlaying ? Math.max(0, Math.min(1, (g.speed - 18) / 26)) : 0;
      const swayActive = isPlaying && py <= 0.08 ? 1 : 0;
      const swayX = swayActive * Math.sin(tNow * 7.2) * 0.055;
      const swayY = swayActive * Math.abs(Math.cos(tNow * 7.2)) * 0.045;
      const swayRoll = swayActive * Math.sin(tNow * 7.2) * 0.012 - steer * 0.018;

      let shakeX = 0;
      let shakeY = 0;
      if (g && g.shake > 0.002) {
        shakeX = (Math.random() - 0.5) * g.shake;
        shakeY = (Math.random() - 0.5) * g.shake * 0.7;
        g.shake *= Math.pow(0.02, dt);
      } else if (g) {
        g.shake = 0;
      }

      const aspectBoost = Math.max(0, (0.62 - camera.aspect) * 28);
      const targetFov = 66 + aspectBoost + speedNorm * 7;
      if (Math.abs(camera.fov - targetFov) > 0.02) {
        camera.fov += (targetFov - camera.fov) * 0.08;
        camera.updateProjectionMatrix();
      }
      vignettePass.uniforms.uSpeedFactor.value +=
        (speedNorm - vignettePass.uniforms.uSpeedFactor.value) * 0.1;

      camera.position.x += (px * 0.62 + swayX - camera.position.x) * 0.18;
      camera.position.y += (3.05 + py * 0.48 + swayY - camera.position.y) * 0.14;
      camera.position.x += shakeX;
      camera.position.y += shakeY;
      camera.lookAt(px * 0.42 + shakeX * 0.4, 0.85 + py * 0.32 + shakeY * 0.4, -9.5);
      camera.rotation.z += swayRoll;

      uOceanTime.value = tNow;

      // Animate floating dust motes & instanced drifting leaves
      if (!flags.noParticles) {
        const airScroll = isPlaying ? g.speed * dt * 0.85 : 3.5 * dt;
        const dAttr = dustGeo.attributes.position;
        for (let i = 0; i < dustCount; i++) {
          let dx = dAttr.getX(i) - 0.35 * dt;
          let dy = dAttr.getY(i) + Math.sin(tNow * 2.0 + i) * 0.12 * dt;
          let dz = dAttr.getZ(i) + airScroll;
          if (dz > 8) dz -= 70;
          if (dx < -8) dx += 16;
          dAttr.setXYZ(i, dx, dy, dz);
        }
        dAttr.needsUpdate = true;

        for (let i = 0; i < LEAF_COUNT; i++) {
          const lm = ambientLeaves[i];
          lm.x += lm.vx * dt;
          lm.y += (lm.vy + Math.sin(tNow * 3 + lm.z) * 0.25) * dt;
          lm.z += airScroll * 1.1;
          lm.rx += lm.spin * dt;
          lm.rz += lm.spin * 0.7 * dt;
          if (lm.z > 8 || lm.y < 0.15) {
            lm.x = 4 + Math.random() * 4;
            lm.y = 2.2 + Math.random() * 3.0;
            lm.z = -52 - Math.random() * 12;
          }
          dummyObj.position.set(lm.x, lm.y, lm.z);
          dummyObj.rotation.set(lm.rx, lm.ry, lm.rz);
          dummyObj.scale.set(1, 1, 1);
          dummyObj.updateMatrix();
          leafInstanced.setMatrixAt(i, dummyObj.matrix);
        }
        leafInstanced.instanceMatrix.needsUpdate = true;
      }

      skyDome.rotation.y = -Math.PI / 2 + tNow * 0.004;
      const tRen0 = performance.now();
      const frameLogicMs = tRen0 - tFrame0;
      if (!useComposer) renderer.render(scene, camera);
      else composer.render();
      const tEnd = performance.now();
      const frameRenderMs = tEnd - tRen0;
      const frameTotalMs = tEnd - tFrame0;
      const frameCompMs = Math.max(0, rafDtMs - frameTotalMs);

      perfStats.frames++;
      perfStats.winFrames++;
      perfStats.lastRenderMs = frameRenderMs;
      perfStats.lastLogicMs = frameLogicMs;
      perfStats.lastTotalMs = frameTotalMs;
      perfStats.lastCompMs = frameCompMs;

      if (rafDtMs > 50 || frameTotalMs > 50) {
        perfStats.stallsOver50ms++;
      }

      let perfDirty = perfStats.frames === 1 || perfStats.frames % 15 === 0;
      if (frameTotalMs > perfStats.maxFrameMs) perfStats.maxFrameMs = frameTotalMs;
      if (frameLogicMs > perfStats.maxLogicMs) perfStats.maxLogicMs = frameLogicMs;
      if (rafDtMs > perfStats.maxRafMs && perfStats.frames > 2) perfStats.maxRafMs = rafDtMs;
      if (frameLaneDecisionMs > perfStats.maxLaneDecisionMs) perfStats.maxLaneDecisionMs = frameLaneDecisionMs;
      if (frameSignalMs > perfStats.maxSignalMs) perfStats.maxSignalMs = frameSignalMs;
      if (frameHudMs > perfStats.maxHudMs) perfStats.maxHudMs = frameHudMs;
      if (frameRenderMs > perfStats.maxRenderMs) perfStats.maxRenderMs = frameRenderMs;

      const winDt = tEnd - perfStats.winLastTs;
      if (winDt >= 1000) {
        perfStats.fps = Math.round((perfStats.winFrames * 1000) / winDt);
        perfStats.winFrames = 0;
        perfStats.winLastTs = tEnd;
        perfDirty = true;
      }

      if (flags.isTester && perfDirty && tEnd - lastPerfDomTs >= 250) {
        lastPerfDomTs = tEnd;
        let max1s = 0;
        let over50In1s = 0;
        for (let k = 0; k < rafRingCount; k++) {
          const idx = (rafRingHead - 1 - k + RAF_RING_SIZE) % RAF_RING_SIZE;
          if (now - rafTsRing[idx] > 1000) break;
          const iv = rafIntervalRing[idx];
          if (iv > max1s) max1s = iv;
          if (iv > 50) over50In1s++;
        }
        perfStats.realMax1sMs = max1s;
        perfStats.realOver50In1s = over50In1s;

        const objCount = g ? g.objects.length : 0;
        const drawCalls = renderer.info.render.calls;
        const runOver50 = g ? g.runOver50Count : perfStats.stallsOver50ms;
        if (canvas) {
          canvas.dataset.perfMax = perfStats.maxFrameMs.toFixed(1);
          canvas.dataset.perfRaf = perfStats.maxRafMs.toFixed(1);
          canvas.dataset.perfRaf1s = max1s.toFixed(1);
          canvas.dataset.perfLogic = perfStats.lastLogicMs.toFixed(1);
          canvas.dataset.perfStalls = String(runOver50);
          canvas.dataset.perfOver501s = String(over50In1s);
          canvas.dataset.perfRender = perfStats.lastRenderMs.toFixed(1);
          canvas.dataset.perfPr = currentDpr.toFixed(2);
          canvas.dataset.perfFps = String(perfStats.fps);
          canvas.dataset.perfDc = String(drawCalls);
          canvas.dataset.perfMode = flags.modeLabel;
        }
        if (perfOverlayRef.current) {
          perfOverlayRef.current.textContent =
            `${flags.modeLabel} FPS:${perfStats.fps} PR:${currentDpr.toFixed(2)} MAX1s:${max1s.toFixed(0)}ms >50ms:${over50In1s}(tot:${runOver50}) REN:${perfStats.lastRenderMs.toFixed(1)}ms LOG:${perfStats.lastLogicMs.toFixed(1)}ms OBJ:${objCount} DC:${drawCalls}`;
        }
      }
      } catch (err) {
        console.error('AsphaltOllie loop error:', err);
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (longTaskObs) longTaskObs.disconnect();
      envRT.dispose();
      wornLineTex.dispose();
      medianCurbGeo.dispose();
      medianCurbMat.dispose();
      medianCurbInstanced.dispose();
      medianTopGeo.dispose();
      medianTopMat.dispose();
      medianTopInstanced.dispose();
      gapTex.dispose();
      medianGapGeo.dispose();
      medianGapMat.dispose();
      medianGapInstanced.dispose();
      arrowTex.dispose();
      arrowGeo.dispose();
      arrowMat.dispose();
      arrowInstanced.dispose();
      dustGeo.dispose();
      dustTex.dispose();
      dustMat.dispose();
      leafGeo.dispose();
      leafMat.dispose();
      leafInstanced.dispose();
      dashGeo.dispose();
      dashMat.dispose();
      dashInstanced.dispose();
      curbRedProto.geometry.dispose();
      curbRedProto.material.dispose();
      curbRedInstanced.dispose();
      curbWhiteProto.geometry.dispose();
      curbWhiteProto.material.dispose();
      curbWhiteInstanced.dispose();
      carShadowProto.geometry.dispose();
      carShadowProto.material.dispose();
      carShadowInstanced.dispose();
      for (const ei of sceneryInstancedEntries) {
        for (const im of ei.meshes) {
          im.geometry.dispose();
          im.material?.dispose?.();
          im.dispose();
        }
      }
      for (const im of palmInstancedMeshes) {
        im.geometry.dispose();
        im.dispose();
      }
      oceanMat.dispose();
      for (const pbr of [asphaltPbr, sandPbr, grassPbr, palmBarkPbr, palmFrondPbr, rampPbr]) {
        pbr.map.dispose();
        pbr.normalMap.dispose();
        pbr.roughnessMap.dispose();
      }
      asphaltMat.dispose();
      sandMat.dispose();
      grassMat.dispose();
      rampDeckMat.dispose();
      palmPbrMats.palmBarkMat.dispose();
      palmPbrMats.palmFrondMat.dispose();
      splashTex.dispose();
      particleMat.dispose();
      composer.dispose();
      renderer.dispose();
    };
  }, [pushPopup]);

  const handlePointerDown = (e) => {
    if (modalOpenRef.current) return;
    sfx.unlock();
    const g = gameRef.current;
    if (!g || g.status !== 'playing') return;
    dragRef.current.active = true;
    dragRef.current.pointerId = e.pointerId;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    dragRef.current.consumed = false;
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active || dragRef.current.consumed || !gameRef.current || gameRef.current.status !== 'playing') return;
    if (dragRef.current.pointerId != null && e.pointerId != null && e.pointerId !== dragRef.current.pointerId) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - (dragRef.current.lastY ?? e.clientY);
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    if (absDx < 28 && absDy < 28) return;
    if (absDy >= absDx * 1.5) {
      if (dy < 0) {
        dragRef.current.consumed = true;
        triggerManualOllie();
      }
    } else if (absDx >= absDy * 1.5) {
      dragRef.current.consumed = true;
      shiftLane(dx > 0 ? 1 : -1);
    }
  };

  const handlePointerUp = (e) => {
    if (e && dragRef.current.pointerId != null && e.pointerId != null && e.pointerId !== dragRef.current.pointerId) return;
    dragRef.current.active = false;
    dragRef.current.pointerId = null;
    dragRef.current.consumed = false;
    if (gameRef.current) gameRef.current.steerDir = 0;
  };

  return (
    <div
      className={
        isFullscreen
          ? 'relative w-full h-full flex items-center justify-center select-none'
          : 'relative w-full max-w-sm mx-auto select-none space-y-3'
      }
    >
      <div
        className={
          flags.isBare
            ? 'relative overflow-hidden bg-[#0F172A]'
            : isFullscreen
              ? 'relative h-[min(94dvh,calc(94vw*16/9))] aspect-[9/16] max-w-full rounded-2xl overflow-hidden border border-black/15 dark:border-white/15 bg-[#0F172A] shadow-2xl'
              : 'relative rounded-2xl overflow-hidden border border-black/15 dark:border-white/15 bg-[#0F172A] shadow-2xl'
        }
      >
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          data-lane-changes={hud.laneChanges}
          data-signaling={hud.signaling}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          style={{ touchAction: 'none' }}
          className={isFullscreen ? 'w-full h-full block cursor-ew-resize' : 'w-full h-auto block cursor-ew-resize'}
        />

        {/* Tester performance overlay (updated via ref without React re-renders) */}
        {flags.isTester && (
          <div
            ref={perfOverlayRef}
            className={
              flags.isBare
                ? 'pointer-events-none absolute top-1 left-2 right-2 z-20 bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300 whitespace-normal break-words leading-tight'
                : 'pointer-events-none absolute top-11 left-3 right-3 z-20 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300 border border-emerald-400/30 whitespace-normal break-words leading-tight'
            }
          >
            {flags.modeLabel} FPS:-- PR:-- MAX1s:--ms &gt;50ms:0 REN:-- LOG:-- OBJ:0 DC:0
          </div>
        )}

        {/* In-game HUD */}
        {uiState === 'playing' && !flags.noHud && (
          <>
            <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 font-mono text-xs font-bold">
              <div className="bg-slate-900/80 text-sky-400 px-3 py-1.5 rounded-lg border border-white/10 flex items-center gap-2">
                <span>{hud.distance} m</span>
                <span className="text-slate-400 text-[11px] font-medium">{hud.speedKmh} km/h</span>
                {hud.slowed && <span className="text-yellow-300">FRENADO</span>}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePause();
                }}
                title="Pausa (P / Esc)"
                aria-label="Pausa"
                className="pointer-events-auto bg-slate-900/80 text-zinc-200 px-2.5 py-1.5 rounded-lg border border-white/10 cursor-pointer"
              >
                ⏸
              </button>
              <div className="bg-slate-900/80 text-white px-3 py-1.5 rounded-lg border border-white/10">
                {hud.score} PTS
              </div>
            </div>

            {/* Puddle slip indicator with countdown bar */}
            {hud.slipRatio > 0 && (
              <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 bg-sky-950/90 border border-sky-400/70 px-4 py-1.5 rounded-xl">
                <span className="font-mono text-xs font-black tracking-wider text-sky-300">
                  ¡PATINANDO!
                </span>
                <div className="w-28 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-400"
                    style={{ width: `${Math.round(hud.slipRatio * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Floating score popups */}
            <div className="pointer-events-none absolute inset-x-0 top-1/3 z-10 flex flex-col items-center gap-1">
              {popups.map((p) => (
                <span
                  key={p.id}
                  className={flags.isBare ? 'font-mono text-sm font-black tracking-wide' : 'font-mono text-sm font-black tracking-wide animate-bounce'}
                  style={flags.isBare ? { color: p.color } : { color: p.color, textShadow: '0 2px 0 #0F172A' }}
                >
                  {p.text}
                </span>
              ))}
            </div>
          </>
        )}

        {!flags.isBare && onToggleFullscreen && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFullscreen();
            }}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            className="absolute bottom-3 left-3 z-20 p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white border border-white/15 transition cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        )}

        {(!flags.isBare || !flags.noAudio) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              sfx.unlock();
              setMuted((m) => !m);
            }}
            title={muted ? 'Activar sonido' : 'Silenciar sonido'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
            className={
              flags.isBare
                ? 'absolute bottom-3 right-3 z-20 p-2 bg-black/75 text-white border border-white/20 cursor-pointer'
                : 'absolute bottom-3 right-3 z-20 p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white border border-white/15 transition cursor-pointer'
            }
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}

        {/* Welcome Screen */}
        {uiState === 'idle' && (
          <div
            onClick={resetAndStart}
            className="absolute inset-0 z-10 flex flex-col items-center justify-between p-5 text-center cursor-pointer overflow-hidden"
          >
            {!flags.isBare && (
              <>
                <img
                  src={welcomeBg}
                  alt="Asphalt Ollie"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#081020]/80 via-transparent to-[#081020]/85" />
              </>
            )}
            <div className="relative z-10 pt-4 space-y-1.5">
              <h3
                className="font-display text-3xl font-black tracking-tight text-white uppercase"
                style={flags.isBare ? undefined : { textShadow: '0 3px 0 #081020, 0 0 18px rgba(251, 191, 36, 0.55)' }}
              >
                Asphalt Ollie 3D
              </h3>
              <span className="inline-block font-mono text-[11px] font-bold tracking-wider text-cyan-200 bg-black/65 border border-white/15 px-2.5 py-0.5 rounded-full">
                v{pkg.version} · {flags.modeLabel}
              </span>
            </div>
            <div className="relative z-10 pb-3 flex flex-col items-center gap-2.5 w-full max-w-[260px]">
              {!flags.isBare && (
                <div className="w-full rounded-xl bg-black/65 backdrop-blur-sm border border-white/15 px-3 py-2 text-[11px] font-mono text-zinc-200 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Moverse</span>
                    <span className="font-bold text-cyan-200">A / D · ← / → · Deslizar</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Ollie</span>
                    <span className="font-bold text-cyan-200">Espacio / ↑ / Subir</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Pausa</span>
                    <span className="font-bold text-cyan-200">P / Esc</span>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  resetAndStart();
                }}
                className={
                  flags.isBare
                    ? 'font-mono text-xs sm:text-sm font-bold uppercase tracking-wider bg-[#00DCDC] text-[#081020] px-6 py-2.5 border-2 border-white cursor-pointer'
                    : 'font-mono text-xs sm:text-sm font-bold uppercase tracking-wider bg-[#00DCDC] hover:bg-cyan-300 text-[#081020] px-6 py-2.5 rounded-full shadow-xl border-2 border-white/80 transition cursor-pointer'
                }
              >
                Empezar partida
              </button>
            </div>
          </div>
        )}

        {/* Pause Screen */}
        {uiState === 'paused' && (
          <div className={flags.isBare ? 'absolute inset-0 z-10 bg-[#090F1E]/90 flex items-center justify-center p-4' : 'absolute inset-0 z-10 bg-[#090F1E]/85 backdrop-blur-sm flex items-center justify-center p-4'}>
            <div className="w-full max-w-[240px] flex flex-col items-center gap-3 text-center">
              <p className="font-display text-2xl font-black uppercase tracking-wider text-white">
                Pausa
              </p>
              <button
                type="button"
                onClick={togglePause}
                className="w-full font-mono text-xs font-bold uppercase tracking-wider bg-[#00DCDC] text-[#081020] px-4 py-2.5 rounded-xl cursor-pointer"
              >
                Reanudar (P / Esc)
              </button>
              <button
                type="button"
                onClick={resetAndStart}
                className="w-full font-mono text-xs font-bold uppercase tracking-wider bg-white/10 text-white border border-white/15 px-4 py-2 rounded-xl cursor-pointer"
              >
                Reiniciar (R)
              </button>
            </div>
          </div>
        )}

        {/* Game Over Screen */}
        {uiState === 'gameover' && !modalOpen && (
          <div className="absolute inset-0 z-10 bg-[#090F1E]/95 flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-xs flex flex-col items-center gap-3 text-center">
              <p className="font-display text-xl font-bold text-white leading-none">
                Puntos: <span className="text-[#00DCDC]">{gameRef.current?.score || 0} pts</span>
              </p>
              {!flags.isBare && (
                <div className="relative w-32 h-32 rounded-xl overflow-hidden border-2 border-rose-500/75 shadow-2xl bg-[#1E293B]">
                  <img
                    src={welcomeBg}
                    alt="Asphalt Ollie Game Over"
                    className="w-full h-full object-cover opacity-45 grayscale"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent pt-6 pb-2 px-2 text-center">
                    <p
                      className="font-display text-lg font-black uppercase tracking-wider text-rose-500 leading-none"
                      style={{ textShadow: '0 2px 0 #000' }}
                    >
                      GAME OVER
                    </p>
                  </div>
                </div>
              )}
              {flags.isBare && (
                <p className="font-mono text-lg font-black uppercase tracking-wider text-rose-500">
                  GAME OVER
                </p>
              )}

              <div
                data-diag-mode={diagSummary.mode}
                data-diag-worst={diagSummary.worstMs}
                data-diag-over50={diagSummary.over50Count}
                className="w-full bg-black/75 border border-white/15 px-3 py-2 font-mono text-[11px] text-zinc-200 space-y-0.5 text-left"
              >
                <div className="flex justify-between">
                  <span className="text-zinc-400">Modo:</span>
                  <span className="font-bold text-emerald-300">{diagSummary.mode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Peor frame:</span>
                  <span className="font-bold text-amber-300">{diagSummary.worstMs} ms</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Frames &gt;50ms:</span>
                  <span className="font-bold text-rose-300">{diagSummary.over50Count}</span>
                </div>
              </div>

              <div className="w-full space-y-2.5">
                {gameOverContent ? (
                  gameOverContent
                ) : (
                  <button
                    type="button"
                    onClick={resetAndStart}
                    className="w-full font-mono text-xs font-bold uppercase tracking-wider bg-[#00DCDC] text-[#081020] px-4 py-2.5 cursor-pointer"
                  >
                    Jugar otra vez
                  </button>
                )}
              </div>
              <p className="font-mono text-[10px] text-zinc-400">
                Pulsa <span className="text-cyan-300 font-bold">R</span> o{' '}
                <span className="text-cyan-300 font-bold">Espacio</span> para reiniciar
              </p>
              <span className="font-mono text-[10px] text-zinc-500">v{pkg.version}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
