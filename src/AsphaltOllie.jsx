import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { sfx } from './sfx';
import { loadSkaterSprites } from './sprites';
import welcomeBg from './assets/welcome_bg.webp';

// Vertical 9:16 mobile-first arcade canvas
const W = 432;
const H = 768;
const HORIZON_Y = 256;
const Z_FAR = 18.0;
const Z_NEAR = 1.0;
const PLAYER_Z_POS = 1.38;

const LANES = [-0.64, 0, 0.64];

function projectZ(z, curveAmount) {
  const clamped = Math.max(Z_NEAR, Math.min(Z_FAR, z));
  const invFar = 1 / Z_FAR;
  const invNear = 1 / Z_NEAR;
  const t = (1 / clamped - invFar) / (invNear - invFar);
  const y = HORIZON_Y + t * (H - HORIZON_Y);
  const halfW = 16 + t * 188; // road spans ~32px at horizon to ~408px at bottom
  const centerX = W / 2 + curveAmount * (1 - t) * (1 - t);
  const scale = 0.08 + t * 0.92;
  return { y, halfW, centerX, scale, t };
}

function drawPalmTree(ctx, x, baseY, scale, side = 1) {
  const trunkH = 126 * scale;
  const trunkW = Math.max(2, 9 * scale);
  const lean = side * 12 * scale;
  ctx.strokeStyle = '#78350F';
  ctx.lineWidth = trunkW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.quadraticCurveTo(x + lean * 0.4, baseY - trunkH * 0.5, x + lean, baseY - trunkH);
  ctx.stroke();

  const topX = x + lean;
  const topY = baseY - trunkH;
  const leafR = 36 * scale;
  for (let a = 0; a < 6; a++) {
    const ang = -Math.PI * 0.95 + a * 0.44;
    ctx.fillStyle = a % 2 === 0 ? '#15803D' : '#16A34A';
    ctx.beginPath();
    ctx.ellipse(
      topX + Math.cos(ang) * leafR * 0.68,
      topY + Math.sin(ang) * leafR * 0.42 + 4 * scale,
      leafR * 0.72,
      Math.max(2, 7.5 * scale),
      ang,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
}

function drawUtilityPole(ctx, x, baseY, scale) {
  const h = 115 * scale;
  const w = Math.max(1.5, 4 * scale);
  ctx.fillStyle = '#713F12';
  ctx.fillRect(x - w / 2, baseY - h, w, h);
  ctx.fillRect(x - 16 * scale, baseY - h + 6 * scale, 32 * scale, Math.max(1.5, 3 * scale));
}

function drawRamp(ctx, cx, y, halfW, scale) {
  // Strictly 1 lane wide (~0.52 of halfW)
  const w = halfW * 0.52;
  const h = 44 * scale;
  const topW = w * 0.82;
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(cx - w / 2 - 2 * scale, y - 2 * scale, w + 4 * scale, 5 * scale);

  // Side wood thickness
  ctx.fillStyle = '#92400E';
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, y);
  ctx.lineTo(cx + w / 2, y);
  ctx.lineTo(cx + topW / 2, y - h);
  ctx.lineTo(cx - topW / 2, y - h);
  ctx.closePath();
  ctx.fill();

  // Plank surface
  ctx.fillStyle = '#D97706';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.44, y - 2 * scale);
  ctx.lineTo(cx + w * 0.44, y - 2 * scale);
  ctx.lineTo(cx + topW * 0.45, y - h + 3 * scale);
  ctx.lineTo(cx - topW * 0.45, y - h + 3 * scale);
  ctx.closePath();
  ctx.fill();

  // Metal coping lip
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(cx - topW / 2, y - h - 2 * scale, topW, Math.max(2, 4.5 * scale));

  // Yellow launch chevron
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.moveTo(cx, y - h * 0.78);
  ctx.lineTo(cx - w * 0.22, y - h * 0.34);
  ctx.lineTo(cx + w * 0.22, y - h * 0.34);
  ctx.closePath();
  ctx.fill();
}

function drawRoadwork(ctx, cx, y, halfW, scale) {
  // Occupies 2 full adjacent lanes (~1.22 * halfW)
  const w = halfW * 1.22;
  const h = 40 * scale;

  // Torn asphalt patch underneath
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.ellipse(cx, y - 3 * scale, w * 0.48, 12 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(cx - w / 2, y - 2 * scale, w, 5 * scale);

  // Two striped orange/white construction barriers side by side
  const barrierW = w * 0.46;
  for (const offset of [-w * 0.26, w * 0.26]) {
    const bx = cx + offset;
    ctx.fillStyle = '#334155';
    ctx.fillRect(bx - barrierW * 0.4, y - h * 0.42, 5 * scale, h * 0.42);
    ctx.fillRect(bx + barrierW * 0.4 - 5 * scale, y - h * 0.42, 5 * scale, h * 0.42);

    ctx.fillStyle = '#EA580C';
    ctx.fillRect(bx - barrierW / 2, y - h, barrierW, h * 0.58);
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(bx - barrierW * 0.28, y - h, barrierW * 0.18, h * 0.58);
    ctx.fillRect(bx + barrierW * 0.1, y - h, barrierW * 0.18, h * 0.58);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.strokeRect(bx - barrierW / 2, y - h, barrierW, h * 0.58);
  }

  // Traffic cones at edges & center
  for (const coneOffset of [-w * 0.47, 0, w * 0.47]) {
    const kx = cx + coneOffset;
    const cw = 12 * scale;
    const ch = 22 * scale;
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(kx - cw / 2, y);
    ctx.lineTo(kx + cw / 2, y);
    ctx.lineTo(kx + cw * 0.18, y - ch);
    ctx.lineTo(kx - cw * 0.18, y - ch);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(kx - cw * 0.28, y - ch * 0.55, cw * 0.56, ch * 0.22);
  }
}

function drawPuddle(ctx, cx, y, halfW, scale) {
  const rx = halfW * 0.26;
  const ry = 13 * scale;
  ctx.fillStyle = 'rgba(2, 132, 199, 0.72)';
  ctx.beginPath();
  ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + rx * 0.35, y + ry * 0.25, rx * 0.55, ry * 0.65, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
  ctx.lineWidth = Math.max(1, 1.6 * scale);
  ctx.stroke();
  ctx.fillStyle = 'rgba(224, 242, 254, 0.6)';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.25, y - ry * 0.22, rx * 0.34, ry * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawCar(ctx, cx, y, halfW, scale, variant = 'silver') {
  const w = halfW * 0.48;
  const h = 58 * scale;
  const body = variant === 'red' ? '#DC2626' : variant === 'blue' ? '#2563EB' : '#CBD5E1';
  const dark = variant === 'red' ? '#991B1B' : variant === 'blue' ? '#1E40AF' : '#64748B';

  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, y, w * 0.56, 8 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tires
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(cx - w * 0.47, y - 14 * scale, w * 0.17, 14 * scale);
  ctx.fillRect(cx + w * 0.3, y - 14 * scale, w * 0.17, 14 * scale);

  // Bumper & Hood
  ctx.fillStyle = dark;
  ctx.fillRect(cx - w * 0.48, y - h * 0.5, w * 0.96, h * 0.4);
  ctx.fillStyle = body;
  ctx.fillRect(cx - w * 0.46, y - h * 0.56, w * 0.92, h * 0.34);

  // Side mirrors
  ctx.fillStyle = dark;
  ctx.fillRect(cx - w * 0.54, y - h * 0.64, w * 0.08, 6 * scale);
  ctx.fillRect(cx + w * 0.46, y - h * 0.64, w * 0.08, 6 * scale);

  // Cabin & Windshield
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.36, y - h * 0.56);
  ctx.lineTo(cx + w * 0.36, y - h * 0.56);
  ctx.lineTo(cx + w * 0.27, y - h);
  ctx.lineTo(cx - w * 0.27, y - h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.31, y - h * 0.59);
  ctx.lineTo(cx + w * 0.31, y - h * 0.59);
  ctx.lineTo(cx + w * 0.22, y - h * 0.92);
  ctx.lineTo(cx - w * 0.22, y - h * 0.92);
  ctx.closePath();
  ctx.fill();

  // Windshield glare
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.22, y - h * 0.62);
  ctx.lineTo(cx - w * 0.04, y - h * 0.62);
  ctx.lineTo(cx - w * 0.08, y - h * 0.89);
  ctx.lineTo(cx - w * 0.18, y - h * 0.89);
  ctx.closePath();
  ctx.fill();

  // Grille & Headlights
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(cx - w * 0.18, y - h * 0.35, w * 0.36, h * 0.15);
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(cx - w * 0.42, y - h * 0.4, w * 0.16, h * 0.13);
  ctx.fillRect(cx + w * 0.26, y - h * 0.4, w * 0.16, h * 0.13);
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

  const spritesRef = useRef(null);
  const [spritesReady, setSpritesReady] = useState(false);
  const [uiState, setUiState] = useState('idle');
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const keysRef = useRef({ left: false, right: false });
  const dragRef = useRef({ active: false, lastX: 0 });

  useEffect(() => {
    let active = true;
    loadSkaterSprites().then((loaded) => {
      if (!active) return;
      spritesRef.current = loaded;
      setSpritesReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const gameRef = useRef(null);

  const resetAndStart = useCallback(() => {
    sfx.unlock();
    sfx.start(mutedRef.current);
    gameRef.current = {
      status: 'playing',
      elapsed: 0,
      distance: 0,
      bonusPoints: 0,
      score: 0,
      playerX: 0,
      steerDir: 0,
      playerZ: 0,
      playerVz: 0,
      baseSpeed: 4.5,
      speed: 4.5,
      slowTimer: 0,
      roadScroll: 0,
      curvePhase: 0,
      curveAmount: 0,
      spawnTimer: 0.75,
      objects: [],
      particles: [],
      popups: []
    };
    setUiState('playing');
  }, []);

  useEffect(() => {
    if (restartSignal > 0) {
      resetAndStart();
    }
  }, [restartSignal, resetAndStart]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (modalOpenRef.current) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        keysRef.current.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        keysRef.current.right = true;
      } else if (e.code === 'Space' && (!gameRef.current || gameRef.current.status === 'idle')) {
        e.preventDefault();
        resetAndStart();
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keysRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [resetAndStart]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let lastTs = performance.now();

    const loop = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const g = gameRef.current;
      const sprites = spritesRef.current;

      if (g && g.status === 'playing' && !modalOpenRef.current) {
        g.elapsed += dt;
        g.baseSpeed = Math.min(8.4, 4.5 + g.elapsed * 0.045);
        if (g.slowTimer > 0) {
          g.slowTimer = Math.max(0, g.slowTimer - dt);
          g.speed = g.baseSpeed * 0.54;
        } else {
          g.speed = g.baseSpeed;
        }

        g.distance += g.speed * 7.5 * dt;
        g.score = Math.floor(g.distance) + g.bonusPoints;
        g.roadScroll = (g.roadScroll + g.speed * 3.8 * dt) % 2;
        g.curvePhase += dt * 0.38;
        g.curveAmount = Math.sin(g.curvePhase) * 38;

        let steer = 0;
        if (keysRef.current.left) steer -= 1;
        if (keysRef.current.right) steer += 1;
        if (steer !== 0) {
          g.playerX = Math.max(-0.86, Math.min(0.86, g.playerX + steer * 1.9 * dt));
          g.steerDir = steer;
        } else if (!dragRef.current.active) {
          g.steerDir = 0;
        }

        if (g.playerZ > 0 || g.playerVz > 0) {
          g.playerZ += g.playerVz * dt;
          g.playerVz -= 6.4 * dt;
          if (g.playerZ <= 0) {
            g.playerZ = 0;
            g.playerVz = 0;
          }
        }

        // Spawn logic:
        // - 2-lane roadwork (occupies lanes 0+1 or 1+2, leaving 1 lane free) with a 1-lane ramp ahead of it!
        // - Oncoming cars in single lanes
        // - Water puddles in single lanes
        g.spawnTimer -= dt;
        if (g.spawnTimer <= 0) {
          const roll = Math.random();
          if (roll < 0.38) {
            // 2-lane roadwork: either left+center (centerX = -0.32) or center+right (centerX = +0.32)
            const leftPair = Math.random() < 0.5;
            const workCenter = leftPair ? -0.32 : 0.32;
            const rampLane = leftPair
              ? (Math.random() < 0.5 ? LANES[0] : LANES[1])
              : (Math.random() < 0.5 ? LANES[1] : LANES[2]);
            g.objects.push({ type: 'ramp', x: rampLane, z: Z_FAR, halfSpan: 0.25, hit: false });
            g.objects.push({ type: 'roadwork', x: workCenter, z: Z_FAR + 4.4, halfSpan: 0.56, dodged: false });
            g.spawnTimer = Math.max(0.95, 1.35 - g.elapsed * 0.005);
          } else if (roll < 0.72) {
            const lane = LANES[Math.floor(Math.random() * LANES.length)];
            const variants = ['red', 'silver', 'blue'];
            g.objects.push({
              type: 'car',
              variant: variants[Math.floor(Math.random() * variants.length)],
              x: lane,
              z: Z_FAR,
              halfSpan: 0.24,
              dodged: false
            });
            g.spawnTimer = Math.max(0.5, 0.9 - g.elapsed * 0.004);
          } else {
            const lane = LANES[Math.floor(Math.random() * LANES.length)];
            g.objects.push({ type: 'puddle', x: lane, z: Z_FAR, halfSpan: 0.24, hit: false });
            g.spawnTimer = Math.max(0.45, 0.8 - g.elapsed * 0.004);
          }
        }

        for (let i = g.objects.length - 1; i >= 0; i--) {
          const obj = g.objects[i];
          const objSpeed = obj.type === 'car' ? g.speed * 1.45 : g.speed;
          obj.z -= objSpeed * dt;

          if (obj.z < 0.85) {
            g.objects.splice(i, 1);
            continue;
          }

          if (Math.abs(obj.z - PLAYER_Z_POS) < 0.34 && Math.abs(g.playerX - obj.x) < obj.halfSpan) {
            if (obj.type === 'ramp' && !obj.hit && g.playerZ < 0.28) {
              obj.hit = true;
              g.playerVz = 3.45;
              g.bonusPoints += 50;
              sfx.ramp(mutedRef.current);
              g.popups.push({ x: W / 2, y: H - 230, text: 'OLLIE +50!', color: '#FDE047', life: 0.9 });
            } else if (obj.type === 'puddle' && !obj.hit && g.playerZ < 0.14) {
              obj.hit = true;
              g.slowTimer = 1.6;
              sfx.puddle(mutedRef.current);
              g.popups.push({ x: W / 2, y: H - 210, text: '¡CHARCO!', color: '#38BDF8', life: 0.85 });
              for (let p = 0; p < 14; p++) {
                g.particles.push({
                  x: W / 2 + g.playerX * 130,
                  y: H - 95,
                  vx: (Math.random() - 0.5) * 140,
                  vy: -70 - Math.random() * 110,
                  color: '#7DD3FC',
                  life: 0.45
                });
              }
            } else if (obj.type === 'car' || obj.type === 'roadwork') {
              const clearHeight = obj.type === 'car' ? 0.44 : 0.32;
              if (g.playerZ >= clearHeight) {
                if (!obj.dodged) {
                  obj.dodged = true;
                  const pts = 100;
                  g.bonusPoints += pts;
                  sfx.airDodge(mutedRef.current);
                  g.popups.push({
                    x: W / 2,
                    y: H - 260,
                    text: obj.type === 'roadwork' ? '¡OBRA SALTADA +100!' : '+100 AIRE!',
                    color: '#4ADE80',
                    life: 0.95
                  });
                }
              } else {
                g.status = 'gameover';
                sfx.crash(mutedRef.current);
                setUiState('gameover');
                if (onGameOverRef.current) {
                  onGameOverRef.current(g.score);
                }
                break;
              }
            }
          }
        }

        for (let i = g.particles.length - 1; i >= 0; i--) {
          const pt = g.particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 320 * dt;
          pt.life -= dt;
          if (pt.life <= 0) g.particles.splice(i, 1);
        }
        for (let i = g.popups.length - 1; i >= 0; i--) {
          const pp = g.popups[i];
          pp.y -= 38 * dt;
          pp.life -= dt;
          if (pp.life <= 0) g.popups.splice(i, 1);
        }
      }

      // --- RENDER ---
      const curve = g ? g.curveAmount : 0;
      const scroll = g ? g.roadScroll : 0;

      // Rich coastal sky backdrop from mockup
      if (sprites?.sky) {
        const shiftX = -curve * 0.4;
        ctx.drawImage(sprites.sky, shiftX - 40, 0, W + 80, HORIZON_Y + 6);
      } else {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
        skyGrad.addColorStop(0, '#0284C7');
        skyGrad.addColorStop(1, '#BAE6FD');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, W, HORIZON_Y);
      }

      // Road & Coastal Shoulders
      const strips = 64;
      for (let s = 0; s < strips; s++) {
        const z1 = Z_FAR - (s / strips) * (Z_FAR - Z_NEAR);
        const z2 = Z_FAR - ((s + 1) / strips) * (Z_FAR - Z_NEAR);
        const p1 = projectZ(z1, curve);
        const p2 = projectZ(z2, curve);
        const band = Math.floor((z1 + scroll) * 1.4) % 2 === 0;

        // Left shoulder: sandy beach & sparkling ocean
        ctx.fillStyle = band ? '#0284C7' : '#0369A1';
        ctx.fillRect(0, p1.y, Math.max(0, p2.centerX - p2.halfW * 1.35), p2.y - p1.y + 1);
        ctx.fillStyle = band ? '#FDE68A' : '#FCD34D';
        ctx.fillRect(
          Math.max(0, p2.centerX - p2.halfW * 1.35),
          p1.y,
          p2.halfW * 0.35 + 4,
          p2.y - p1.y + 1
        );

        // Right shoulder: coastal grass
        ctx.fillStyle = band ? '#22C55E' : '#16A34A';
        ctx.fillRect(p2.centerX + p2.halfW, p1.y, W, p2.y - p1.y + 1);

        // Rumble curbs
        const cw1 = p1.halfW * 0.075;
        const cw2 = p2.halfW * 0.075;
        ctx.fillStyle = band ? '#EF4444' : '#F8FAFC';
        ctx.beginPath();
        ctx.moveTo(p1.centerX - p1.halfW - cw1, p1.y);
        ctx.lineTo(p1.centerX - p1.halfW, p1.y);
        ctx.lineTo(p2.centerX - p2.halfW, p2.y + 1);
        ctx.lineTo(p2.centerX - p2.halfW - cw2, p2.y + 1);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(p1.centerX + p1.halfW, p1.y);
        ctx.lineTo(p1.centerX + p1.halfW + cw1, p1.y);
        ctx.lineTo(p2.centerX + p2.halfW + cw2, p2.y + 1);
        ctx.lineTo(p2.centerX + p2.halfW, p2.y + 1);
        ctx.closePath();
        ctx.fill();

        // Asphalt
        ctx.fillStyle = band ? '#334155' : '#3F4C5E';
        ctx.beginPath();
        ctx.moveTo(p1.centerX - p1.halfW, p1.y);
        ctx.lineTo(p1.centerX + p1.halfW, p1.y);
        ctx.lineTo(p2.centerX + p2.halfW, p2.y + 1);
        ctx.lineTo(p2.centerX - p2.halfW, p2.y + 1);
        ctx.closePath();
        ctx.fill();

        // Dashed lane lines (3 lanes)
        if (band) {
          ctx.fillStyle = '#E2E8F0';
          for (const laneEdge of [-0.33, 0.33]) {
            const lx1 = p1.centerX + laneEdge * p1.halfW;
            const lx2 = p2.centerX + laneEdge * p2.halfW;
            const lw = Math.max(1, 2.5 * p2.scale);
            ctx.beginPath();
            ctx.moveTo(lx1 - lw / 2, p1.y);
            ctx.lineTo(lx1 + lw / 2, p1.y);
            ctx.lineTo(lx2 + lw / 2, p2.y + 1);
            ctx.lineTo(lx2 - lw / 2, p2.y + 1);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // Guardrail rails
      const pTop = projectZ(Z_FAR, curve);
      const pBot = projectZ(Z_NEAR, curve);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pTop.centerX - pTop.halfW * 1.12, pTop.y - 4);
      ctx.lineTo(pBot.centerX - pBot.halfW * 1.12, pBot.y - 16);
      ctx.moveTo(pTop.centerX + pTop.halfW * 1.12, pTop.y - 4);
      ctx.lineTo(pBot.centerX + pBot.halfW * 1.12, pBot.y - 16);
      ctx.stroke();

      // Passing palm trees & utility poles
      for (let t = 0; t < 7; t++) {
        const tz = 1.4 + ((t * 2.5 - (scroll % 2.5) + 17.5) % 17.5);
        const tp = projectZ(tz, curve);
        drawPalmTree(ctx, tp.centerX + tp.halfW * 1.24, tp.y, tp.scale * 0.9, 1);
        if (t % 2 === 0) {
          drawUtilityPole(ctx, tp.centerX + tp.halfW * 1.42, tp.y, tp.scale * 0.95);
        } else {
          drawPalmTree(ctx, tp.centerX - tp.halfW * 1.26, tp.y, tp.scale * 0.85, -1);
        }
      }

      // Road objects far-to-near
      if (g) {
        const sorted = [...g.objects].sort((a, b) => b.z - a.z);
        for (const obj of sorted) {
          const p = projectZ(obj.z, curve);
          const ox = p.centerX + obj.x * p.halfW * 0.84;
          if (obj.type === 'puddle') drawPuddle(ctx, ox, p.y, p.halfW, p.scale);
          else if (obj.type === 'ramp') drawRamp(ctx, ox, p.y, p.halfW, p.scale);
          else if (obj.type === 'roadwork') drawRoadwork(ctx, ox, p.y, p.halfW, p.scale);
          else if (obj.type === 'car') drawCar(ctx, ox, p.y, p.halfW, p.scale, obj.variant);
        }
      }

      // Skater
      const pp = projectZ(PLAYER_Z_POS, curve);
      const px = g ? pp.centerX + g.playerX * pp.halfW * 0.84 : W / 2;
      const py = pp.y - (g ? g.playerZ * 115 : 0);
      const shadowScale = g ? Math.max(0.4, 1 - g.playerZ * 0.55) : 1;

      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(px, pp.y + 4, 28 * shadowScale, 7 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const skaterImg =
        g && g.playerZ > 0.06
          ? sprites?.ollie
          : g && g.steerDir < 0
            ? sprites?.left
            : g && g.steerDir > 0
              ? sprites?.right
              : sprites?.straight;

      if (skaterImg) {
        const sh = 118;
        const sw = (skaterImg.width / skaterImg.height) * sh;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(skaterImg, px - sw / 2, py - sh + 6, sw, sh);
        ctx.imageSmoothingEnabled = true;
      }

      // Particles, Popups & HUD
      if (g) {
        for (const pt of g.particles) {
          ctx.fillStyle = pt.color;
          ctx.fillRect(pt.x, pt.y, 4, 4);
        }
        ctx.textAlign = 'center';
        for (const pop of g.popups) {
          ctx.globalAlpha = Math.min(1, pop.life * 1.4);
          ctx.fillStyle = '#0F172A';
          ctx.font = 'bold 16px monospace';
          ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
          ctx.fillStyle = pop.color;
          ctx.fillText(pop.text, pop.x, pop.y);
          ctx.globalAlpha = 1;
        }
        ctx.textAlign = 'left';

        if (g.status === 'playing') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(12, 12, 150, 30);
          ctx.fillRect(W - 156, 12, 144, 30);
          ctx.fillStyle = '#38BDF8';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(`${Math.floor(g.distance)} m`, 22, 31);
          if (g.slowTimer > 0) {
            ctx.fillStyle = '#FDE047';
            ctx.fillText('FRENADO', 82, 31);
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'right';
          ctx.fillText(`${g.score} PTS`, W - 22, 31);
          ctx.textAlign = 'left';
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handlePointerDown = (e) => {
    if (modalOpenRef.current) return;
    sfx.unlock();
    const g = gameRef.current;
    if (!g || g.status !== 'playing') return;
    dragRef.current.active = true;
    dragRef.current.lastX = e.clientX;
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active || !gameRef.current || gameRef.current.status !== 'playing') return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    const deltaNorm = (dx / rect.width) * 2.4;
    gameRef.current.playerX = Math.max(-0.86, Math.min(0.86, gameRef.current.playerX + deltaNorm));
    gameRef.current.steerDir = dx < -1 ? -1 : dx > 1 ? 1 : 0;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    if (gameRef.current) gameRef.current.steerDir = 0;
  };

  return (
    <div className="relative w-full max-w-sm mx-auto select-none space-y-3">
      <div className="relative rounded-2xl overflow-hidden border border-black/15 dark:border-white/15 bg-[#0F172A] shadow-2xl">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
          style={{ touchAction: 'none' }}
          className="w-full h-auto block cursor-ew-resize"
        />

        {onToggleFullscreen && (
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

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            sfx.unlock();
            setMuted((m) => !m);
          }}
          title={muted ? 'Activar sonido' : 'Silenciar sonido'}
          aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          className="absolute bottom-3 right-3 z-20 p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white border border-white/15 transition cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {/* Welcome Screen */}
        {uiState === 'idle' && (
          <div
            onClick={resetAndStart}
            className="absolute inset-0 z-10 flex flex-col items-center justify-between p-5 text-center cursor-pointer overflow-hidden"
          >
            <img
              src={welcomeBg}
              alt="Asphalt Ollie"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#081020]/80 via-transparent to-[#081020]/85" />
            <div className="relative z-10 pt-4">
              <h3
                className="font-display text-3xl font-black tracking-tight text-white uppercase"
                style={{ textShadow: '0 3px 0 #081020, 0 0 18px rgba(251, 191, 36, 0.55)' }}
              >
                Asphalt Ollie
              </h3>
            </div>
            <div className="relative z-10 pb-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  resetAndStart();
                }}
                className="font-mono text-xs sm:text-sm font-bold uppercase tracking-wider bg-[#00DCDC] hover:bg-cyan-300 text-[#081020] px-6 py-2.5 rounded-full shadow-xl border-2 border-white/80 transition cursor-pointer"
              >
                {spritesReady ? 'Empezar partida' : 'Cargando...'}
              </button>
            </div>
          </div>
        )}

        {/* Game Over Screen */}
        {uiState === 'gameover' && !modalOpen && (
          <div className="absolute inset-0 z-10 bg-[#090F1E]/95 flex items-center justify-center p-4 overflow-y-auto">
            <div className="w-full max-w-xs flex flex-col items-center gap-4 text-center">
              <p className="font-display text-xl font-bold text-white leading-none">
                Puntos: <span className="text-[#00DCDC]">{gameRef.current?.score || 0} pts</span>
              </p>
              <div className="relative w-36 h-36 rounded-xl overflow-hidden border-2 border-rose-500/75 shadow-2xl bg-[#1E293B]">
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

              <div className="w-full space-y-2.5">
                {gameOverContent ? (
                  gameOverContent
                ) : (
                  <button
                    type="button"
                    onClick={resetAndStart}
                    className="font-mono text-xs font-bold bg-[#00DCDC] hover:bg-cyan-300 text-[#081020] px-5 py-2.5 rounded-full transition cursor-pointer"
                  >
                    Jugar de nuevo
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {!isFullscreen && uiState === 'playing' && (
        <p className="md:hidden text-center text-xs font-mono text-[#0891B2] dark:text-[#00DCDC]">
          Desliza el dedo ◀ ▶ sobre la carretera para esquivar
        </p>
      )}
    </div>
  );
}
