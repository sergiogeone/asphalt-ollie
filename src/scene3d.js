import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import skaterGlbUrl from './assets/models/skater.glb?url';
import palmGlbUrl from './assets/models/palm_tree.glb?url';

export const LANE_WIDTH = 2.2;
export const LANES_X = [-3.3, -1.1, 1.1, 3.3];
export const ROAD_HALF_W = 4.65;

let cachedContactTex = null;
export function createContactShadow(width = 1.6, depth = 2.2) {
  if (!cachedContactTex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(8, 12, 20, 0.72)');
    g.addColorStop(0.5, 'rgba(8, 12, 20, 0.36)');
    g.addColorStop(1.0, 'rgba(8, 12, 20, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    cachedContactTex = new THREE.CanvasTexture(c);
  }
  const mat = new THREE.MeshBasicMaterial({
    map: cachedContactTex,
    transparent: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.018;
  return mesh;
}

export async function loadGameModels(pbrMats = null) {
  const loader = new GLTFExporterSafeLoader();
  const [skaterGltf, palmGltf] = await Promise.all([
    loader.loadAsync(skaterGlbUrl),
    loader.loadAsync(palmGlbUrl)
  ]);

  const skaterRoot = skaterGltf.scene;
  const skateWheels = [];
  let skaterRig = skaterRoot;
  const rig = {};
  const nodeMap = {
    BoardGroup: 'board',
    BodyGroup: 'body',
    TorsoGroup: 'torso',
    LeftLeg: 'leftLeg',
    LeftLeg_Knee: 'leftKnee',
    RightLeg: 'rightLeg',
    RightLeg_Knee: 'rightKnee',
    LeftArm: 'leftArm',
    RightArm: 'rightArm',
    HeadGroup: 'head'
  };

  skaterRoot.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
    if (obj.name === 'SkaterRig') skaterRig = obj;
    if (obj.name && nodeMap[obj.name]) {
      const key = nodeMap[obj.name];
      rig[key] = obj;
      obj.userData.restPos = obj.position.clone();
      obj.userData.restRot = obj.rotation.clone();
    }
    if (obj.name && obj.name.startsWith('SkateWheel_')) {
      skateWheels.push(obj);
    }
  });

  const palmTemplate = palmGltf.scene;
  palmTemplate.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (pbrMats?.palmBarkMat && obj.geometry?.type === 'CylinderGeometry') {
        obj.material = pbrMats.palmBarkMat;
      }
    }
  });

  skaterRoot.scale.setScalar(0.96);

  return {
    skaterModel: {
      root: skaterRoot,
      skater: skaterRig,
      wheels: skateWheels,
      rig,
      shadow: createContactShadow(0.56, 1.12)
    },
    palmTemplate
  };
}

class GLTFExporterSafeLoader extends GLTFLoader {}

export function createSkaterModel() {
  const root = new THREE.Group();

  // Ground shadow
  const shadowGeo = new THREE.CircleGeometry(0.72, 16);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.38,
    depthWrite: false
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;

  const skater = new THREE.Group();
  root.add(skater);

  // Skateboard
  const board = new THREE.Group();
  board.position.y = 0.14;
  skater.add(board);

  const deckMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0xd97706 });
  const metalMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
  const wheelMat = new THREE.MeshLambertMaterial({ color: 0xfef3c7 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.85), deckMat);
  deck.castShadow = true;
  board.add(deck);

  const woodTrim = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 1.82), woodMat);
  woodTrim.position.y = -0.025;
  board.add(woodTrim);

  // Nose & tail kick
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.28), deckMat);
  nose.position.set(0, 0.05, -1.0);
  nose.rotation.x = 0.32;
  board.add(nose);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.28), deckMat);
  tail.position.set(0, 0.05, 1.0);
  tail.rotation.x = -0.32;
  board.add(tail);

  // Trucks & wheels
  for (const zOff of [-0.55, 0.55]) {
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.56, 8), metalMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, -0.06, zOff);
    board.add(axle);

    for (const xOff of [-0.26, 0.26]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(xOff, -0.07, zOff);
      wheel.castShadow = true;
      board.add(wheel);
    }
  }

  // Character body
  const body = new THREE.Group();
  body.position.y = 0.2;
  skater.add(body);

  const skinMat = new THREE.MeshLambertMaterial({ color: 0xf1b588 });
  const shirtMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const shortsMat = new THREE.MeshLambertMaterial({ color: 0x2563eb });
  const shoeMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const soleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const capMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const hairMat = new THREE.MeshLambertMaterial({ color: 0x78350f });

  // Legs (staggered skate stance)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.42, 0.24);
  const lThigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), shortsMat);
  lThigh.position.y = 0.14;
  lThigh.castShadow = true;
  const lCalf = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.32, 0.15), skinMat);
  lCalf.position.y = -0.18;
  lCalf.castShadow = true;
  const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.32), shoeMat);
  lShoe.position.set(0, -0.36, -0.04);
  lShoe.castShadow = true;
  const lSole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.33), soleMat);
  lSole.position.set(0, -0.41, -0.04);
  leftLeg.add(lThigh, lCalf, lShoe, lSole);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.42, -0.26);
  const rThigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), shortsMat);
  rThigh.position.y = 0.14;
  rThigh.castShadow = true;
  const rCalf = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.32, 0.15), skinMat);
  rCalf.position.y = -0.18;
  rCalf.castShadow = true;
  const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.32), shoeMat);
  rShoe.position.set(0, -0.36, -0.04);
  rShoe.castShadow = true;
  const rSole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.33), soleMat);
  rSole.position.set(0, -0.41, -0.04);
  rightLeg.add(rThigh, rCalf, rShoe, rSole);
  body.add(rightLeg);

  // Pelvis / Shorts waist
  const waist = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 0.34), shortsMat);
  waist.position.y = 0.66;
  waist.castShadow = true;
  body.add(waist);

  // Torso (white t-shirt, slight forward lean)
  const torso = new THREE.Group();
  torso.position.set(0, 0.78, 0);
  torso.rotation.x = -0.14;
  body.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.32), shirtMat);
  chest.position.y = 0.31;
  chest.castShadow = true;
  torso.add(chest);

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.36, 0.56, 0);
  const lSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.2), shirtMat);
  lSleeve.position.y = -0.06;
  const lForearm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), skinMat);
  lForearm.position.y = -0.34;
  lForearm.castShadow = true;
  leftArm.add(lSleeve, lForearm);
  leftArm.rotation.z = 0.42;
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.36, 0.56, 0);
  const rSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.2), shirtMat);
  rSleeve.position.y = -0.06;
  const rForearm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), skinMat);
  rForearm.position.y = -0.34;
  rForearm.castShadow = true;
  rightArm.add(rSleeve, rForearm);
  rightArm.rotation.z = -0.42;
  torso.add(rightArm);

  // Head + Backwards Cap
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.78, 0);
  torso.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.36), hairMat);
  hair.position.set(0, 0.05, 0.02);
  headGroup.add(hair);

  const capDome = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.38), capMat);
  capDome.position.set(0, 0.15, 0);
  capDome.castShadow = true;
  headGroup.add(capDome);

  // Backwards visor facing camera (+Z)
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.22), capMat);
  capVisor.position.set(0, 0.08, 0.24);
  headGroup.add(capVisor);

  return { root, skater, board, body, torso, leftArm, rightArm, leftLeg, rightLeg, shadow };
}

export function createRampMesh(rampDeckMat = null) {
  const g = new THREE.Group();

  if (!createRampMesh._cache) {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.72,
      metalness: 0.25
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.82
    });
    const fallbackDeckMat = new THREE.MeshStandardMaterial({
      color: 0xb45309,
      roughness: 0.7,
      metalness: 0.05
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.75,
      roughness: 0.2,
      metalness: 0.1
    });

    const sideShape = new THREE.Shape();
    sideShape.moveTo(0, 0);
    sideShape.lineTo(3.2, 0);
    sideShape.lineTo(3.2, 1.05);
    for (let s = 8; s >= 0; s--) {
      const t = s / 8;
      sideShape.lineTo(t * 3.2, Math.pow(t, 1.25) * 1.05);
    }
    sideShape.closePath();

    const sideGeo = new THREE.ExtrudeGeometry(sideShape, { depth: 0.06, bevelEnabled: false });
    sideGeo.rotateY(Math.PI / 2);
    sideGeo.translate(0, 0, 1.6);

    const deckGeo = new THREE.PlaneGeometry(0.68, 3.2, 1, 10);
    const dPos = deckGeo.attributes.position;
    for (let i = 0; i < dPos.count; i++) {
      const x = dPos.getX(i);
      const yPlane = dPos.getY(i);
      const t = (yPlane + 1.6) / 3.2;
      const zWorld = 1.6 - t * 3.2;
      const yWorld = Math.pow(t, 1.25) * 1.05 + 0.01;
      dPos.setXYZ(i, x, yWorld, zWorld);
    }
    deckGeo.computeVertexNormals();

    createRampMesh._cache = {
      frameMat,
      steelMat,
      fallbackDeckMat,
      glowMat,
      sideGeo,
      backWallGeo: new THREE.BoxGeometry(0.74, 1.05, 0.08),
      deckGeo,
      entryPlateGeo: new THREE.BoxGeometry(0.70, 0.025, 0.24),
      copingGeo: new THREE.CylinderGeometry(0.05, 0.05, 0.78, 12),
      lipGlowGeo: new THREE.BoxGeometry(0.74, 0.055, 0.10),
      entryGlowGeo: new THREE.BoxGeometry(0.72, 0.03, 0.09)
    };
  }

  const c = createRampMesh._cache;
  const deckMat = rampDeckMat || c.fallbackDeckMat;

  const leftSide = new THREE.Mesh(c.sideGeo, c.frameMat);
  leftSide.position.x = -0.37;
  leftSide.castShadow = true;
  leftSide.receiveShadow = true;
  const rightSide = new THREE.Mesh(c.sideGeo, c.frameMat);
  rightSide.position.x = 0.31;
  rightSide.castShadow = true;
  rightSide.receiveShadow = true;
  g.add(leftSide, rightSide);

  const backWall = new THREE.Mesh(c.backWallGeo, c.frameMat);
  backWall.position.set(0, 0.525, -1.56);
  backWall.castShadow = true;
  g.add(backWall);

  const deckMesh = new THREE.Mesh(c.deckGeo, deckMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  g.add(deckMesh);

  const entryPlate = new THREE.Mesh(c.entryPlateGeo, c.steelMat);
  entryPlate.position.set(0, 0.015, 1.56);
  entryPlate.rotation.x = 0.14;
  entryPlate.receiveShadow = true;
  g.add(entryPlate);

  const coping = new THREE.Mesh(c.copingGeo, c.steelMat);
  coping.rotation.z = Math.PI / 2;
  coping.position.set(0, 1.06, -1.58);
  coping.castShadow = true;
  g.add(coping);

  const glowMat = c.glowMat;
  const lipGlow = new THREE.Mesh(c.lipGlowGeo, glowMat);
  lipGlow.position.set(0, 1.07, -1.50);
  g.add(lipGlow);

  const entryGlow = new THREE.Mesh(c.entryGlowGeo, glowMat);
  entryGlow.position.set(0, 0.022, 1.56);
  g.add(entryGlow);

  // Glowing side-edge strips following the ramp curve
  const railGeo = new THREE.BoxGeometry(0.05, 0.05, 3.24);
  for (const sx of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(railGeo, glowMat);
    rail.position.set(sx, 0.54, 0);
    rail.rotation.x = 0.32;
    g.add(rail);
  }

  g.add(createContactShadow(0.95, 3.5));

  return g;
}

export function createRoadworkMesh() {
  const g = new THREE.Group();
  const orangeMat = new THREE.MeshLambertMaterial({ color: 0xea580c });
  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const legMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

  // Two barricades spanning 2 lanes (~4.8 units wide)
  for (const bx of [-1.25, 1.25]) {
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), legMat);
    legL.position.set(bx - 0.85, 0.575, 0);
    legL.castShadow = true;
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.14), legMat);
    legR.position.set(bx + 0.85, 0.575, 0);
    legR.castShadow = true;
    g.add(legL, legR);

    const boardTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.34, 0.16), orangeMat);
    boardTop.position.set(bx, 0.98, 0);
    boardTop.castShadow = true;
    const boardBot = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 0.16), orangeMat);
    boardBot.position.set(bx, 0.45, 0);
    boardBot.castShadow = true;
    g.add(boardTop, boardBot);

    for (const sx of [-0.55, 0.15, 0.75]) {
      const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.35, 0.18), whiteMat);
      stripe1.position.set(bx + sx, 0.98, 0);
      const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.29, 0.18), whiteMat);
      stripe2.position.set(bx + sx - 0.12, 0.45, 0);
      g.add(stripe1, stripe2);
    }
  }

  // 3 traffic cones in front
  for (const cx of [-2.25, 0, 2.25]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 0.55), orangeMat);
    base.position.set(cx, 0.04, 0.48);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 10), orangeMat);
    cone.position.set(cx, 0.38, 0.48);
    cone.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.16, 10), whiteMat);
    band.position.set(cx, 0.42, 0.48);
    g.add(base, cone, band);
  }

  return g;
}

export function createCarMesh(variant = 'silver') {
  const g = new THREE.Group();

  if (!createCarMesh._cache) {
    const gc = document.createElement('canvas');
    gc.width = 128;
    gc.height = 128;
    const gctx = gc.getContext('2d');
    const rg = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    rg.addColorStop(0.0, 'rgba(255, 248, 220, 1.0)');
    rg.addColorStop(0.28, 'rgba(254, 232, 160, 0.45)');
    rg.addColorStop(0.65, 'rgba(253, 210, 110, 0.12)');
    rg.addColorStop(1.0, 'rgba(253, 210, 110, 0.0)');
    gctx.fillStyle = rg;
    gctx.fillRect(0, 0, 128, 128);
    createCarMesh._glowTex = new THREE.CanvasTexture(gc);

    const profile = new THREE.Shape();
    profile.moveTo(-1.92, 0.28);
    profile.lineTo(1.92, 0.28);
    profile.lineTo(1.88, 0.72);
    profile.lineTo(0.95, 0.82);
    profile.lineTo(0.45, 1.32);
    profile.lineTo(-0.72, 1.32);
    profile.lineTo(-1.38, 0.84);
    profile.lineTo(-1.88, 0.78);
    profile.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: 1.84,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2
    });
    bodyGeo.rotateY(Math.PI / 2);
    bodyGeo.translate(-0.92, 0, 0);

    createCarMesh._cache = {
      bodyRed: new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        roughness: 0.24,
        metalness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14
      }),
      bodySilver: new THREE.MeshPhysicalMaterial({
        color: 0xcbd5e1,
        roughness: 0.24,
        metalness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14
      }),
      trimRed: new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.55, metalness: 0.4 }),
      trimSilver: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.4 }),
      glassMat: new THREE.MeshPhysicalMaterial({
        color: 0x0b1524,
        roughness: 0.05,
        metalness: 0.85,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.6
      }),
      tireMat: new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 }),
      rimMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 }),
      lightMat: new THREE.MeshBasicMaterial({ color: 0xfde68a }),
      tailLightMat: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
      glowMat: new THREE.SpriteMaterial({
        map: createCarMesh._glowTex,
        color: 0xfde68a,
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }),
      tailGlowMat: new THREE.SpriteMaterial({
        map: createCarMesh._glowTex,
        color: 0xef4444,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }),
      bodyGeo,
      windshieldGeo: new THREE.BoxGeometry(1.56, 0.44, 0.06),
      rearGlassGeo: new THREE.BoxGeometry(1.52, 0.42, 0.06),
      sideGlassGeo: new THREE.BoxGeometry(1.88, 0.36, 1.24),
      bumperGeo: new THREE.BoxGeometry(1.98, 0.22, 0.2),
      grilleGeo: new THREE.BoxGeometry(0.78, 0.2, 0.08),
      headlightGeo: new THREE.BoxGeometry(0.34, 0.16, 0.08),
      rearBumperGeo: new THREE.BoxGeometry(1.94, 0.20, 0.18),
      taillightGeo: new THREE.BoxGeometry(0.38, 0.15, 0.08),
      mirrorGeo: new THREE.BoxGeometry(0.18, 0.12, 0.16),
      tireGeo: new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14),
      rimGeo: new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10),
      spokeGeo: new THREE.BoxGeometry(0.25, 0.28, 0.05)
    };
  }

  const c = createCarMesh._cache;
  const bodyMat = variant === 'red' ? c.bodyRed : c.bodySilver;
  const trimMat = variant === 'red' ? c.trimRed : c.trimSilver;
  const glassMat = c.glassMat;
  const tireMat = c.tireMat;
  const rimMat = c.rimMat;

  const body = new THREE.Mesh(c.bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const windshield = new THREE.Mesh(c.windshieldGeo, glassMat);
  windshield.position.set(0, 1.07, 0.74);
  windshield.rotation.x = -0.68;
  g.add(windshield);

  const rearGlass = new THREE.Mesh(c.rearGlassGeo, glassMat);
  rearGlass.position.set(0, 1.08, -1.06);
  rearGlass.rotation.x = 0.72;
  g.add(rearGlass);

  const sideGlass = new THREE.Mesh(c.sideGlassGeo, glassMat);
  sideGlass.position.set(0, 1.06, -0.16);
  g.add(sideGlass);

  const bumper = new THREE.Mesh(c.bumperGeo, trimMat);
  bumper.position.set(0, 0.35, 1.9);
  g.add(bumper);

  const grille = new THREE.Mesh(c.grilleGeo, tireMat);
  grille.position.set(0, 0.56, 1.94);
  g.add(grille);

  for (const hx of [-0.66, 0.66]) {
    const headlight = new THREE.Mesh(c.headlightGeo, c.lightMat);
    headlight.position.set(hx, 0.56, 1.94);
    g.add(headlight);

    const glow = new THREE.Sprite(c.glowMat);
    glow.scale.set(0.55, 0.55, 1);
    glow.position.set(hx, 0.56, 2.02);
    g.add(glow);
  }

  const rearBumper = new THREE.Mesh(c.rearBumperGeo, trimMat);
  rearBumper.position.set(0, 0.36, -1.90);
  g.add(rearBumper);

  for (const tx of [-0.66, 0.66]) {
    const taillight = new THREE.Mesh(c.taillightGeo, c.tailLightMat);
    taillight.position.set(tx, 0.62, -1.92);
    g.add(taillight);

    const tGlow = new THREE.Sprite(c.tailGlowMat);
    tGlow.scale.set(0.48, 0.48, 1);
    tGlow.position.set(tx, 0.62, -2.0);
    g.add(tGlow);
  }

  for (const mx of [-1.04, 1.04]) {
    const mirror = new THREE.Mesh(c.mirrorGeo, bodyMat);
    mirror.position.set(mx, 0.86, 0.52);
    g.add(mirror);
  }

  const wheels = [];
  for (const wx of [-0.94, 0.94]) {
    for (const wz of [-1.18, 1.18]) {
      const wheelGroup = new THREE.Group();
      wheelGroup.position.set(wx, 0.32, wz);

      const tire = new THREE.Mesh(c.tireGeo, tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;

      const rim = new THREE.Mesh(c.rimGeo, rimMat);
      rim.rotation.z = Math.PI / 2;

      const spoke = new THREE.Mesh(c.spokeGeo, trimMat);
      wheelGroup.add(tire, rim, spoke);
      g.add(wheelGroup);
      wheels.push(wheelGroup);
    }
  }
  g.userData.wheels = wheels;

  // High-visibility amber turn signals (front & rear corners + blinking halo + overhead arrow)
  if (!createCarMesh._signalArrowTexLeft) {
    const makeArrowTex = (dir) => {
      const ac = document.createElement('canvas');
      ac.width = 128;
      ac.height = 128;
      const actx = ac.getContext('2d');
      actx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      actx.beginPath();
      actx.roundRect(12, 24, 104, 80, 18);
      actx.fill();
      actx.strokeStyle = '#ff9500';
      actx.lineWidth = 6;
      actx.stroke();
      actx.fillStyle = '#ff9500';
      actx.beginPath();
      if (dir < 0) {
        actx.moveTo(28, 64);
        actx.lineTo(66, 36);
        actx.lineTo(66, 52);
        actx.lineTo(98, 52);
        actx.lineTo(98, 76);
        actx.lineTo(66, 76);
        actx.lineTo(66, 92);
      } else {
        actx.moveTo(100, 64);
        actx.lineTo(62, 36);
        actx.lineTo(62, 52);
        actx.lineTo(30, 52);
        actx.lineTo(30, 76);
        actx.lineTo(62, 76);
        actx.lineTo(62, 92);
      }
      actx.closePath();
      actx.fill();
      const tex = new THREE.CanvasTexture(ac);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    createCarMesh._signalArrowTexLeft = makeArrowTex(-1);
    createCarMesh._signalArrowTexRight = makeArrowTex(1);
  }

  if (!createCarMesh._amberMat) {
    createCarMesh._amberMat = new THREE.MeshBasicMaterial({ color: 0xff6b00 });
    createCarMesh._amberGlowMat = new THREE.SpriteMaterial({
      map: createCarMesh._glowTex,
      color: 0xff7b00,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    createCarMesh._arrowBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    createCarMesh._arrowBorderMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  }

  const leftSignals = [];
  const rightSignals = [];
  for (const sz of [-1.93, 1.93]) {
    const lBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.28), createCarMesh._amberMat);
    lBox.position.set(-0.96, 0.68, sz);
    lBox.visible = false;
    const lGlow = new THREE.Sprite(createCarMesh._amberGlowMat);
    lGlow.scale.set(1.55, 1.55, 1);
    lGlow.position.set(-1.02, 0.68, sz + (sz > 0 ? 0.20 : -0.20));
    lGlow.visible = false;
    g.add(lBox, lGlow);
    leftSignals.push(lBox, lGlow);

    const rBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.28), createCarMesh._amberMat);
    rBox.position.set(0.96, 0.68, sz);
    rBox.visible = false;
    const rGlow = new THREE.Sprite(createCarMesh._amberGlowMat);
    rGlow.scale.set(1.55, 1.55, 1);
    rGlow.position.set(1.02, 0.68, sz + (sz > 0 ? 0.20 : -0.20));
    rGlow.visible = false;
    g.add(rBox, rGlow);
    rightSignals.push(rBox, rGlow);
  }

  const make3DArrow = (dir) => {
    const ag = new THREE.Group();
    // Compensate for g.scale.x = 0.58 so arrow is ~2.1m wide x 1.15m tall in world space
    ag.scale.set(1 / 0.58, 1, 1);
    ag.position.set(0, 2.65, 0);
    const border = new THREE.Mesh(new THREE.BoxGeometry(2.18, 1.18, 0.10), createCarMesh._arrowBorderMat);
    const bg = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.98, 0.14), createCarMesh._arrowBgMat);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.32, 0.20), createCarMesh._amberMat);
    shaft.position.set(-dir * 0.26, 0, 0);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.72, 4), createCarMesh._amberMat);
    head.rotation.z = -dir * (Math.PI / 2);
    head.position.set(dir * 0.38, 0, 0);
    ag.add(border, bg, shaft, head);
    ag.visible = false;
    return ag;
  };

  const arrowLeftSprite = make3DArrow(-1);
  const arrowRightSprite = make3DArrow(1);
  g.add(arrowLeftSprite, arrowRightSprite);

  g.userData.signals = {
    left: leftSignals,
    right: rightSignals,
    arrowLeft: arrowLeftSprite,
    arrowRight: arrowRightSprite
  };

  // Contact shadow
  const shadow = createContactShadow(2.1, 4.3);
  g.add(shadow);

  // Occupy ~0.58 of a 2.2m lane (1.31m mirrors / 1.22m wheels) so cars pass ramps & guardrails with clear margin
  g.scale.x = 0.58;

  return g;
}

export function createTruckRampMesh() {
  const g = new THREE.Group();
  const cabMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.32, metalness: 0.4 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.45, metalness: 0.25 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.2 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.7 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1.0
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.8 });

  // Truck chassis (halfW ~ 0.84, halfD = 4.8 -> fits inside 2.2m lane without invading adjacent lane)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.34, 9.2), trimMat);
  chassis.position.set(0, 0.46, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  // Front cab (-Z side, driving away from camera)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.65, 1.8), cabMat);
  cab.position.set(0, 1.42, -3.7);
  cab.castShadow = true;
  cab.receiveShadow = true;
  g.add(cab);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.56, 0.1), glassMat);
  windshield.position.set(0, 1.72, -4.58);
  g.add(windshield);

  // Cargo flatbed/box (top deck at y = 1.85, z from -2.8 to +2.8)
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.24, 5.6), boxMat);
  cargo.position.set(0, 1.23, 0.0);
  cargo.castShadow = true;
  cargo.receiveShadow = true;
  g.add(cargo);

  // High-grip top deck surface + yellow side rails so skater sees rideable surface
  const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.06, 5.62), deckMat);
  topDeck.position.set(0, 1.86, 0.0);
  topDeck.receiveShadow = true;
  g.add(topDeck);

  const railMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.2 });
  for (const rx of [-0.79, 0.79]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 5.6), railMat);
    rail.position.set(rx, 1.92, 0.0);
    g.add(rail);
  }

  // Rear ramp (+Z side, z from +2.8 to +4.8, sloping from y=0.04 up to y=1.85)
  if (!createTruckRampMesh._rampTex) {
    const rc = document.createElement('canvas');
    rc.width = 128;
    rc.height = 256;
    const rctx = rc.getContext('2d');
    rctx.fillStyle = '#0f172a';
    rctx.fillRect(0, 0, 128, 256);
    // Yellow/cyan hazard chevrons pointing up (-Z)
    rctx.fillStyle = '#facc15';
    for (let y = 20; y < 240; y += 52) {
      rctx.beginPath();
      rctx.moveTo(14, y + 32);
      rctx.lineTo(64, y);
      rctx.lineTo(114, y + 32);
      rctx.lineTo(114, y + 48);
      rctx.lineTo(64, y + 16);
      rctx.lineTo(14, y + 48);
      rctx.closePath();
      rctx.fill();
    }
    rctx.fillStyle = '#22d3ee';
    rctx.fillRect(0, 0, 12, 256);
    rctx.fillRect(116, 0, 12, 256);
    const tex = new THREE.CanvasTexture(rc);
    tex.colorSpace = THREE.SRGBColorSpace;
    createTruckRampMesh._rampTex = tex;
  }

  const rampSlopeMat = new THREE.MeshStandardMaterial({
    map: createTruckRampMesh._rampTex,
    roughness: 0.5,
    metalness: 0.15
  });
  // Wedge ramp: length ~2.75 along slope, tilted so +Z touches ground and -Z meets y=1.85 at z=+2.8
  const rampGeo = new THREE.BoxGeometry(1.56, 0.12, 2.76);
  const ramp = new THREE.Mesh(rampGeo, rampSlopeMat);
  ramp.position.set(0, 0.94, 3.8);
  ramp.rotation.x = 0.74;
  ramp.castShadow = true;
  ramp.receiveShadow = true;
  g.add(ramp);

  // Rear red taillights on truck corners
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  for (const tx of [-0.68, 0.68]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.08), tailMat);
    tl.position.set(tx, 0.72, 2.82);
    g.add(tl);
  }

  // 6 spinning wheels
  const wheels = [];
  for (const wx of [-0.78, 0.78]) {
    for (const wz of [-3.6, 0.4, 2.1]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.36, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 14), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10), rimMat);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
      g.add(wg);
      wheels.push(wg);
    }
  }
  g.userData.wheels = wheels;

  g.add(createContactShadow(1.85, 9.4));
  return g;
}

export function createLowObstacleMesh() {
  const g = new THREE.Group();
  if (!createLowObstacleMesh._cache) {
    const slatGeos = [-0.24, -0.08, 0.08, 0.24].map((sz) => {
      const barW = Math.sqrt(Math.max(0.1, 0.44 * 0.44 - sz * sz)) * 1.9;
      return { sz, geo: new THREE.BoxGeometry(barW, 0.03, 0.06) };
    });
    createLowObstacleMesh._cache = {
      rimMat: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.2 }),
      slatMat: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.5 }),
      holeMat: new THREE.MeshBasicMaterial({ color: 0x090d16 }),
      holeGeo: new THREE.CylinderGeometry(0.46, 0.46, 0.02, 16),
      collarGeo: new THREE.TorusGeometry(0.48, 0.06, 8, 16),
      lidGeo: new THREE.CylinderGeometry(0.44, 0.44, 0.06, 16),
      slatGeos
    };
  }
  const c = createLowObstacleMesh._cache;

  const hole = new THREE.Mesh(c.holeGeo, c.holeMat);
  hole.position.y = 0.012;
  const collar = new THREE.Mesh(c.collarGeo, c.rimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.04;

  for (const { sz, geo } of c.slatGeos) {
    const slat = new THREE.Mesh(geo, c.slatMat);
    slat.position.set(0, 0.03, sz);
    g.add(slat);
  }

  const lid = new THREE.Mesh(c.lidGeo, c.slatMat);
  lid.position.set(0.14, 0.20, 0);
  lid.rotation.z = 0.68;
  lid.castShadow = true;

  g.add(hole, collar, lid, createContactShadow(1.15, 1.15));
  return g;
}

export function createStreetlightMesh(side = 1) {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.78 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.45, 8), poleMat);
  base.position.y = 0.225;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 6.4, 8), poleMat);
  mast.position.y = 3.2;
  mast.castShadow = true;

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), poleMat);
  arm.position.set(-side * 0.7, 6.35, 0);
  arm.rotation.z = side * 0.12;
  arm.castShadow = true;

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.28), poleMat);
  housing.position.set(-side * 1.35, 6.42, 0);

  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.2), lampMat);
  bulb.position.set(-side * 1.35, 6.34, 0);

  g.add(base, mast, arm, housing, bulb);
  return g;
}

let cachedSignTextures = null;
function getSignTextures() {
  if (cachedSignTextures) return cachedSignTextures;
  const makeSign = (bg, border, text, sub = '') => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = border;
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, 108, 108);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 64, sub ? 54 : 66);
    if (sub) {
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(sub, 64, 96);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  cachedSignTextures = {
    speed: makeSign('#FFFFFF', '#EF4444', '60', 'KM/H'),
    caution: makeSign('#FACC15', '#0F172A', '!', 'PLAYA')
  };
  return cachedSignTextures;
}

export function createRoadSignMesh(type = 'speed') {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.75 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.8, 8), poleMat);
  pole.position.y = 1.4;
  pole.castShadow = true;

  const textures = getSignTextures();
  const faceMat = new THREE.MeshStandardMaterial({
    map: type === 'caution' ? textures.caution : textures.speed,
    roughness: 0.4,
    metalness: 0.1
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.05), [
    poleMat,
    poleMat,
    poleMat,
    poleMat,
    faceMat,
    poleMat
  ]);
  plate.position.set(0, 2.55, 0.04);
  plate.castShadow = true;
  g.add(pole, plate);
  return g;
}

export function createCurbSegmentMesh(isRed, length = 3.0) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0);
  shape.lineTo(0.22, 0);
  shape.lineTo(0.18, 0.18);
  shape.lineTo(-0.14, 0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length - 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 1
  });
  geo.translate(0, 0, -(length - 0.08) / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: isRed ? 0xef4444 : 0xf1f5f9,
    roughness: 0.78,
    metalness: 0.04
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createPuddleMesh() {
  const g = new THREE.Group();
  if (!createPuddleMesh._cache) {
    createPuddleMesh._cache = {
      waterMat: new THREE.MeshPhysicalMaterial({
        color: 0x0284c7,
        emissive: 0x0369a1,
        emissiveIntensity: 0.28,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 0.75,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.1,
        transparent: true,
        opacity: 0.90
      }),
      rimMat: new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.78,
        depthWrite: false
      }),
      mainGeo: new THREE.CircleGeometry(1.06, 20),
      subGeo: new THREE.CircleGeometry(0.68, 16),
      sub2Geo: new THREE.CircleGeometry(0.48, 14),
      rimGeo: new THREE.RingGeometry(0.95, 1.10, 24)
    };
  }
  const c = createPuddleMesh._cache;

  const main = new THREE.Mesh(c.mainGeo, c.waterMat);
  main.rotation.x = -Math.PI / 2;
  main.scale.set(1.05, 0.74, 1);
  main.position.y = 0.015;

  const sub = new THREE.Mesh(c.subGeo, c.waterMat);
  sub.rotation.x = -Math.PI / 2;
  sub.scale.set(1.1, 0.85, 1);
  sub.position.set(0.42, 0.016, 0.26);

  const sub2 = new THREE.Mesh(c.sub2Geo, c.waterMat);
  sub2.rotation.x = -Math.PI / 2;
  sub2.position.set(-0.52, 0.016, -0.18);

  const rim = new THREE.Mesh(c.rimGeo, c.rimMat);
  rim.rotation.x = -Math.PI / 2;
  rim.scale.set(1.05, 0.74, 1);
  rim.position.y = 0.017;

  g.add(main, sub, sub2, rim);
  return g;
}

function createArchedFrondGeo() {
  const geo = new THREE.PlaneGeometry(1.65, 2.45, 1, 5);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i); // -1.225 (base) to +1.225 (tip)
    const t = (y + 1.225) / 2.45; // 0 at base, 1 at tip
    pos.setY(i, t * 2.35);
    pos.setZ(i, -t * t * 0.72); // graceful downward arch
  }
  geo.computeVertexNormals();
  return geo;
}

const ARCHED_FROND_GEO = createArchedFrondGeo();

export function createPalmTreeMesh(side = 1, pbrMats = null) {
  const g = new THREE.Group();
  const trunkMat =
    pbrMats?.palmBarkMat || new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
  const frondMat =
    pbrMats?.palmFrondMat ||
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65, side: THREE.DoubleSide });

  // Curved trunk segments
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24 - i * 0.02, 0.28 - i * 0.02, 0.95, 8),
      trunkMat
    );
    seg.position.set(side * i * 0.11, 0.45 + i * 0.86, 0);
    seg.rotation.z = -side * 0.08 * i;
    seg.castShadow = true;
    seg.receiveShadow = true;
    g.add(seg);
  }

  const topX = side * 0.55;
  const topY = 5.25;
  const frondCount = 8;
  for (let a = 0; a < frondCount; a++) {
    const ang = (a / frondCount) * Math.PI * 2 + (side > 0 ? 0.2 : -0.2);
    const frondHolder = new THREE.Group();
    frondHolder.position.set(topX, topY, 0);
    frondHolder.rotation.y = ang;

    const frond = new THREE.Mesh(ARCHED_FROND_GEO, frondMat);
    frond.rotation.x = 1.05 + (a % 2) * 0.18;
    frond.castShadow = true;
    frondHolder.add(frond);
    g.add(frondHolder);
  }

  return g;
}

export function createUtilityPoleMesh() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x713f12, roughness: 0.9, metalness: 0.05 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 7), woodMat);
  pole.position.y = 3.1;
  pole.castShadow = true;
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.14), woodMat);
  crossbar.position.y = 5.6;
  g.add(pole, crossbar);
  return g;
}

export function createBushMesh() {
  const g = new THREE.Group();
  const mat1 = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85 });
  const mat2 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.82 });
  const b1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), mat1);
  b1.position.set(0, 0.45, 0);
  b1.castShadow = true;
  const b2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), mat2);
  b2.position.set(-0.45, 0.35, 0.15);
  b2.castShadow = true;
  const b3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), mat1);
  b3.position.set(0.45, 0.36, -0.1);
  b3.castShadow = true;
  g.add(b1, b2, b3);
  return g;
}
