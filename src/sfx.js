let audioCtx = null;
let unlocked = false;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state !== 'running') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, type = 'square', volume = 0.08, slideTo = null, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
  }
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  unlock() {
    const ctx = getCtx();
    if (!ctx || unlocked) return;
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      unlocked = true;
    } catch {
      // ignore
    }
  },
  start(muted) {
    if (muted) return;
    playTone(392, 0.07, 'square', 0.06, null, 0);
    playTone(523, 0.07, 'square', 0.06, null, 0.07);
    playTone(659, 0.12, 'square', 0.07, null, 0.14);
  },
  ramp(muted) {
    if (muted) return;
    playTone(330, 0.14, 'triangle', 0.09, 784, 0);
    playTone(659, 0.12, 'square', 0.06, 988, 0.06);
  },
  airDodge(muted) {
    if (muted) return;
    playTone(587, 0.07, 'square', 0.06);
    playTone(880, 0.12, 'square', 0.07, null, 0.06);
  },
  puddle(muted) {
    if (muted) return;
    playTone(220, 0.12, 'sawtooth', 0.06, 95, 0);
    playTone(160, 0.16, 'triangle', 0.07, 70, 0.04);
  },
  crash(muted) {
    if (muted) return;
    playTone(190, 0.18, 'sawtooth', 0.1, 65, 0);
    playTone(130, 0.28, 'sawtooth', 0.09, 45, 0.12);
  }
};
