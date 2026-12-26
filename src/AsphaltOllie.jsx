import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { sfx } from './sfx';
import { loadSkaterSprites } from './sprites';
import welcomeBg from './assets/welcome_bg.webp';

const W = 768;
const H = 432;
const HORIZON_Y = 176;
const Z_FAR = 18.0;
const Z_NEAR = 1.0;
const PLAYER_Z_POS = 1.32;

function projectZ(z, curveAmount) {
  const clamped = Math.max(Z_NEAR, Math.min(Z_FAR, z));
  const invFar = 1 / Z_FAR;
  const invNear = 1 / Z_NEAR;
  const t = (1 / clamped - invFar) / (invNear - invFar); // 0 at horizon, 1 at bottom
  const y = HORIZON_Y + t * (H - HORIZON_Y);
  const halfW = 24 + t * 296;
  const centerX = W / 2 + curveAmount * (1 - t) * (1 - t);
  const scale = 0.08 + t * 0.92;
  return { y, halfW, centerX, scale, t };
}

function drawPalmTree(ctx, x, baseY, scale) {
  const trunkH = 120 * scale;
  const trunkW = Math.max(2, 10 * scale);
  ctx.fillStyle = '#78350F';
  ctx.fillRect(x - trunkW / 2, baseY - trunkH, trunkW, trunkH);
  const topY = baseY - trunkH;
  const leafR = 38 * scale;
  ctx.fillStyle = '#15803D';
  for (let a = 0; a < 5; a++) {
    const ang = -Math.PI * 0.85 + (a * Math.PI * 0.42);
    ctx.beginPath();
    ctx.ellipse(
      x + Math.cos(ang) * leafR * 0.7,
      topY + Math.sin(ang) * leafR * 0.45 + 4 * scale,
      leafR * 0.75,
      Math.max(2, 9 * scale),
      ang,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
}

function drawRamp(ctx, cx, y, scale) {
  const w = 92 * scale;
  const h = 42 * scale;
  const topW = w * 0.76;
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(cx - w / 2 - 4 * scale, y - 3 * scale, w + 8 * scale, 6 * scale);
  // Ramp slope
  ctx.fillStyle = '#D97706';
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, y);
  ctx.lineTo(cx + w / 2, y);
  ctx.lineTo(cx + topW / 2, y - h);
  ctx.lineTo(cx - topW / 2, y - h);
  ctx.closePath();
  ctx.fill();
  // Wood plank highlights
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.42, y - 3 * scale);
  ctx.lineTo(cx + w * 0.42, y - 3 * scale);
  ctx.lineTo(cx + topW * 0.44, y - h + 4 * scale);
  ctx.lineTo(cx - topW * 0.44, y - h + 4 * scale);
  ctx.closePath();
  ctx.fill();
  // Metal lip
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(cx - topW / 2, y - h - 2 * scale, topW, Math.max(2, 5 * scale));
  // Up arrows
  ctx.fillStyle = '#FEF08A';
  ctx.beginPath();
  ctx.moveTo(cx, y - h * 0.75);
  ctx.lineTo(cx - 10 * scale, y - h * 0.35);
  ctx.lineTo(cx + 10 * scale, y - h * 0.35);
  ctx.closePath();
  ctx.fill();
}

function drawPuddle(ctx, cx, y, scale) {
  const rx = 56 * scale;
  const ry = 15 * scale;
  ctx.fillStyle = 'rgba(14, 165, 233, 0.72)';
  ctx.beginPath();
  ctx.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
  ctx.lineWidth = Math.max(1, 2 * scale);
  ctx.stroke();
  ctx.fillStyle = 'rgba(224, 242, 254, 0.65)';
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.28, y - ry * 0.2, rx * 0.35, ry * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBarrier(ctx, cx, y, scale) {
  const w = 88 * scale;
  const h = 38 * scale;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(cx - w / 2, y - 3 * scale, w, 6 * scale);
  // Legs
  ctx.fillStyle = '#334155';
  ctx.fillRect(cx - w * 0.42, y - h * 0.4, 8 * scale, h * 0.4);
  ctx.fillRect(cx + w * 0.42 - 8 * scale, y - h * 0.4, 8 * scale, h * 0.4);
  // Orange/white plank
  ctx.fillStyle = '#EA580C';
  ctx.fillRect(cx - w / 2, y - h, w, h * 0.62);
  ctx.fillStyle = '#F8FAFC';
  for (let i = -1; i <= 1; i += 2) {
    ctx.fillRect(cx + i * w * 0.24 - 7 * scale, y - h, 14 * scale, h * 0.62);
  }
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = Math.max(1, 1.5 * scale);
  ctx.strokeRect(cx - w / 2, y - h, w, h * 0.62);
}

function drawCar(ctx, cx, y, scale, variant = 'silver') {
  const w = 104 * scale;
  const h = 62 * scale;
  const bodyColor = variant === 'red' ? '#DC2626' : '#CBD5E1';
  const darkBody = variant === 'red' ? '#991B1B' : '#64748B';
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx, y, w * 0.56, 9 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  // Tires
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(cx - w * 0.46, y - 16 * scale, 18 * scale, 16 * scale);
  ctx.fillRect(cx + w * 0.46 - 18 * scale, y - 16 * scale, 18 * scale, 16 * scale);
  // Lower bumper/body
  ctx.fillStyle = darkBody;
  ctx.fillRect(cx - w * 0.48, y - h * 0.52, w * 0.96, h * 0.42);
  ctx.fillStyle = bodyColor;
  ctx.fillRect(cx - w * 0.46, y - h * 0.58, w * 0.92, h * 0.36);
  // Cabin / Windshield
  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.36, y - h * 0.58);
  ctx.lineTo(cx + w * 0.36, y - h * 0.58);
  ctx.lineTo(cx + w * 0.26, y - h);
  ctx.lineTo(cx - w * 0.26, y - h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.31, y - h * 0.6);
  ctx.lineTo(cx + w * 0.31, y - h * 0.6);
  ctx.lineTo(cx + w * 0.22, y - h * 0.93);
  ctx.lineTo(cx - w * 0.22, y - h * 0.93);
  ctx.closePath();
  ctx.fill();
  // Grille & Headlights
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(cx - w * 0.18, y - h * 0.36, w * 0.36, h * 0.16);
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(cx - w * 0.42, y - h * 0.42, w * 0.16, h * 0.14);
  ctx.fillRect(cx + w * 0.26, y - h * 0.42, w * 0.16, h * 0.14);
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
  const [uiState, setUiState] = useState('idle'); // idle | playing | gameover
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
      baseSpeed: 4.4,
      speed: 4.4,
      slowTimer: 0,
      roadScroll: 0,
      curvePhase: 0,
      curveAmount: 0,
      spawnTimer: 0.7,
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

    const LANES = [-0.62, 0, 0.62];

    const loop = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const g = gameRef.current;
      const sprites = spritesRef.current;

      if (g && g.status === 'playing' && !modalOpenRef.current) {
        g.elapsed += dt;
        g.baseSpeed = Math.min(8.2, 4.4 + g.elapsed * 0.045);
        if (g.slowTimer > 0) {
          g.slowTimer = Math.max(0, g.slowTimer - dt);
          g.speed = g.baseSpeed * 0.56;
        } else {
          g.speed = g.baseSpeed;
        }

        g.distance += g.speed * 7.5 * dt;
        g.score = Math.floor(g.distance) + g.bonusPoints;
        g.roadScroll = (g.roadScroll + g.speed * 3.8 * dt) % 2;
        g.curvePhase += dt * 0.42;
        g.curveAmount = Math.sin(g.curvePhase) * 62;

        // Keyboard steering
        let steer = 0;
        if (keysRef.current.left) steer -= 1;
        if (keysRef.current.right) steer += 1;
        if (steer !== 0) {
          g.playerX = Math.max(-0.88, Math.min(0.88, g.playerX + steer * 1.85 * dt));
          g.steerDir = steer;
        } else if (!dragRef.current.active) {
          g.steerDir = 0;
        }

        // Jump physics
        if (g.playerZ > 0 || g.playerVz > 0) {
          g.playerZ += g.playerVz * dt;
          g.playerVz -= 6.8 * dt;
          if (g.playerZ <= 0) {
            g.playerZ = 0;
            g.playerVz = 0;
          }
        }

        // Spawn road objects
        g.spawnTimer -= dt;
        if (g.spawnTimer <= 0) {
          const roll = Math.random();
          const lane = LANES[Math.floor(Math.random() * LANES.length)];
          if (roll < 0.25) {
            g.objects.push({ type: 'ramp', x: lane, z: Z_FAR, hit: false });
            // Often place a car or barrier behind the ramp to reward jumping!
            if (Math.random() < 0.65) {
              g.objects.push({
                type: Math.random() < 0.55 ? 'car' : 'barrier',
                variant: Math.random() < 0.5 ? 'red' : 'silver',
                x: lane,
                z: Z_FAR + 4.2,
                dodged: false
              });
            }
          } else if (roll < 0.48) {
            g.objects.push({ type: 'puddle', x: lane, z: Z_FAR, hit: false });
          } else if (roll < 0.8) {
            g.objects.push({
              type: 'car',
              variant: Math.random() < 0.5 ? 'red' : 'silver',
              x: lane,
              z: Z_FAR,
              dodged: false
            });
          } else {
            g.objects.push({ type: 'barrier', x: lane, z: Z_FAR, dodged: false });
          }
          const minGap = Math.max(0.45, 0.92 - g.elapsed * 0.005);
          g.spawnTimer = minGap + Math.random() * 0.45;
        }

        // Move & collide objects
        for (let i = g.objects.length - 1; i >= 0; i--) {
          const obj = g.objects[i];
          const objSpeed = obj.type === 'car' ? g.speed * 1.45 : g.speed;
          obj.z -= objSpeed * dt;

          if (obj.z < 0.85) {
            g.objects.splice(i, 1);
            continue;
          }

          if (Math.abs(obj.z - PLAYER_Z_POS) < 0.34 && Math.abs(g.playerX - obj.x) < 0.28) {
            if (obj.type === 'ramp' && !obj.hit && g.playerZ < 0.28) {
              obj.hit = true;
              g.playerVz = 3.25;
              g.bonusPoints += 50;
              sfx.ramp(mutedRef.current);
              g.popups.push({ x: W / 2, y: H - 150, text: 'OLLIE +50!', color: '#FDE047', life: 0.9 });
            } else if (obj.type === 'puddle' && !obj.hit && g.playerZ < 0.14) {
              obj.hit = true;
              g.slowTimer = 1.6;
              sfx.puddle(mutedRef.current);
              g.popups.push({ x: W / 2, y: H - 140, text: '¡CHARCO!', color: '#38BDF8', life: 0.85 });
              for (let p = 0; p < 12; p++) {
                g.particles.push({
                  x: W / 2 + g.playerX * 160,
                  y: H - 45,
                  vx: (Math.random() - 0.5) * 160,
                  vy: -60 - Math.random() * 110,
                  color: '#7DD3FC',
                  life: 0.45
                });
              }
            } else if (obj.type === 'car' || obj.type === 'barrier') {
              const clearHeight = obj.type === 'car' ? 0.42 : 0.3;
              if (g.playerZ >= clearHeight) {
                if (!obj.dodged) {
                  obj.dodged = true;
                  const pts = obj.type === 'car' ? 100 : 60;
                  g.bonusPoints += pts;
                  sfx.airDodge(mutedRef.current);
                  g.popups.push({
                    x: W / 2,
                    y: H - 170,
                    text: `+${pts} AIRE!`,
                    color: '#4ADE80',
                    life: 0.9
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

        // Particles & Popups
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
          pp.y -= 36 * dt;
          pp.life -= dt;
          if (pp.life <= 0) g.popups.splice(i, 1);
        }
      }

      // --- RENDER ---
      const curve = g ? g.curveAmount : 0;
      const scroll = g ? g.roadScroll : 0;

      // Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
      skyGrad.addColorStop(0, '#0284C7');
      skyGrad.addColorStop(1, '#BAE6FD');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, HORIZON_Y);

      // Sun & clouds
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(620, 62, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(110, 44, 90, 18);
      ctx.fillRect(130, 34, 52, 14);
      ctx.fillRect(360, 56, 110, 16);
      ctx.fillRect(385, 46, 60, 14);

      // Distant ocean (left) & green hills (right)
      ctx.fillStyle = '#0369A1';
      ctx.fillRect(0, HORIZON_Y, W * 0.45, H - HORIZON_Y);
      ctx.fillStyle = '#15803D';
      ctx.fillRect(W * 0.45, HORIZON_Y, W * 0.55, H - HORIZON_Y);

      // Road segments (striped OutRun projection)
      const strips = 52;
      for (let s = 0; s < strips; s++) {
        const z1 = Z_FAR - (s / strips) * (Z_FAR - Z_NEAR);
        const z2 = Z_FAR - ((s + 1) / strips) * (Z_FAR - Z_NEAR);
        const p1 = projectZ(z1, curve);
        const p2 = projectZ(z2, curve);
        const band = Math.floor((z1 + scroll) * 1.4) % 2 === 0;

        // Grass / Sand shoulders
        ctx.fillStyle = band ? '#16A34A' : '#15803D';
        ctx.fillRect(p2.centerX + p2.halfW, p1.y, W, p2.y - p1.y + 1);
        ctx.fillStyle = band ? '#FDE68A' : '#FCD34D';
        ctx.fillRect(0, p1.y, p2.centerX - p2.halfW, p2.y - p1.y + 1);

        // Curbs
        const cw1 = p1.halfW * 0.08;
        const cw2 = p2.halfW * 0.08;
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

        // Lane dividers (2 dashed lines for 3 lanes)
        if (band) {
          ctx.fillStyle = '#E2E8F0';
          for (const laneEdge of [-0.33, 0.33]) {
            const lx1 = p1.centerX + laneEdge * p1.halfW;
            const lx2 = p2.centerX + laneEdge * p2.halfW;
            const lw = Math.max(1, 3 * p2.scale);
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

      // Roadside palm trees
      for (let t = 0; t < 6; t++) {
        const tz = 1.6 + ((t * 2.8 - (scroll % 2.8) + 16.8) % 16.8);
        const tp = projectZ(tz, curve);
        drawPalmTree(ctx, tp.centerX + tp.halfW * 1.28, tp.y, tp.scale * 0.9);
        if (t % 2 === 0) {
          drawPalmTree(ctx, tp.centerX - tp.halfW * 1.32, tp.y, tp.scale * 0.85);
        }
      }

      // Sort & draw road objects far-to-near
      if (g) {
        const sorted = [...g.objects].sort((a, b) => b.z - a.z);
        for (const obj of sorted) {
          const p = projectZ(obj.z, curve);
          const ox = p.centerX + obj.x * p.halfW * 0.82;
          if (obj.type === 'puddle') drawPuddle(ctx, ox, p.y, p.scale);
          else if (obj.type === 'ramp') drawRamp(ctx, ox, p.y, p.scale);
          else if (obj.type === 'barrier') drawBarrier(ctx, ox, p.y, p.scale);
          else if (obj.type === 'car') drawCar(ctx, ox, p.y, p.scale, obj.variant);
        }
      }

      // Draw Skater
      const pp = projectZ(PLAYER_Z_POS, curve);
      const px = g ? pp.centerX + g.playerX * pp.halfW * 0.82 : W / 2;
      const py = pp.y - (g ? g.playerZ * 95 : 0);
      const shadowScale = g ? Math.max(0.4, 1 - g.playerZ * 0.55) : 1;

      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(px, pp.y + 4, 34 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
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
        const sh = 112;
        const sw = (skaterImg.width / skaterImg.height) * sh;
        ctx.drawImage(skaterImg, px - sw / 2, py - sh + 8, sw, sh);
      }

      // Particles & Popups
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

        // HUD
        if (g.status === 'playing') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.fillRect(14, 12, 165, 32);
          ctx.fillRect(W - 190, 12, 176, 32);
          ctx.fillStyle = '#38BDF8';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(`${Math.floor(g.distance)} m`, 24, 32);
          if (g.slowTimer > 0) {
            ctx.fillStyle = '#FDE047';
            ctx.fillText('FRENADO', 92, 32);
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'right';
          ctx.fillText(`${g.score} PTS`, W - 24, 32);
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
    const deltaNorm = (dx / rect.width) * 2.5;
    gameRef.current.playerX = Math.max(-0.88, Math.min(0.88, gameRef.current.playerX + deltaNorm));
    gameRef.current.steerDir = dx < -1 ? -1 : dx > 1 ? 1 : 0;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
    if (gameRef.current) gameRef.current.steerDir = 0;
  };

  return (
    <div className="relative w-full select-none space-y-3">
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
            className="absolute inset-0 z-10 flex flex-col items-center justify-between p-4 sm:p-6 text-center cursor-pointer overflow-hidden"
          >
            <img
              src={welcomeBg}
              alt="Asphalt Ollie"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#081020]/75 via-transparent to-[#081020]/80" />
            <div className="relative z-10 pt-1 sm:pt-3">
              <h3
                className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white uppercase"
                style={{ textShadow: '0 3px 0 #081020, 0 0 18px rgba(251, 191, 36, 0.55)' }}
              >
                Asphalt Ollie
              </h3>
            </div>
            <div className="relative z-10 pb-1 sm:pb-2">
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
          <div className="absolute inset-0 z-10 bg-[#090F1E]/95 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="w-full max-w-xl flex flex-row items-center gap-3.5 sm:gap-6">
              <div className="shrink-0 flex flex-col items-center space-y-1.5">
                <p className="font-display text-sm sm:text-xl font-bold text-white leading-none">
                  Puntos: <span className="text-[#00DCDC]">{gameRef.current?.score || 0} pts</span>
                </p>
                <div className="relative w-24 h-24 sm:w-40 sm:h-40 rounded-xl overflow-hidden border-2 border-rose-500/75 shadow-2xl bg-[#1E293B] flex items-center justify-center">
                  <img
                    src={welcomeBg}
                    alt="Asphalt Ollie Game Over"
                    className="w-full h-full object-cover opacity-45 grayscale"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent pt-6 pb-2 px-2 text-center">
                    <p
                      className="font-display text-xs sm:text-lg font-black uppercase tracking-wider text-rose-500 leading-none"
                      style={{ textShadow: '0 2px 0 #000' }}
                    >
                      GAME OVER
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex-1 min-w-0 text-left space-y-2.5">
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
