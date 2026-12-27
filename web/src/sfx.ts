/** 极简 Web 音效：振荡器合成，无外部素材，可静音。 */
import { studentKey } from './profiles';

let ctx: AudioContext | null = null;
let enabled = true;

try {
  enabled = localStorage.getItem(studentKey('wvz-sound')) !== 'off';
} catch { /* 忽略 */ }

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) ctx = new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0): void {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function slide(f1: number, f2: number, dur: number, type: OscillatorType = 'sine', vol = 0.12): void {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f1, t0);
  osc.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  get enabled() { return enabled; },
  toggle(): boolean {
    enabled = !enabled;
    try { localStorage.setItem(studentKey('wvz-sound'), enabled ? 'on' : 'off'); } catch { /* 忽略 */ }
    return enabled;
  },
  pea() { tone(660, 0.09, 'square', 0.06); },
  frost() { tone(880, 0.1, 'triangle', 0.07); },
  hit() { tone(220, 0.08, 'square', 0.08); },
  die() { slide(300, 90, 0.28, 'sawtooth', 0.08); },
  plant() { tone(392, 0.12, 'triangle', 0.1); tone(523, 0.14, 'triangle', 0.1, 0.08); },
  fuse() { tone(523, 0.1, 'triangle', 0.1); tone(659, 0.1, 'triangle', 0.1, 0.09); tone(784, 0.18, 'triangle', 0.1, 0.18); },
  sun() { tone(1046, 0.09, 'sine', 0.09); tone(1318, 0.12, 'sine', 0.08, 0.06); },
  correct() { tone(523, 0.1, 'sine', 0.12); tone(659, 0.1, 'sine', 0.12, 0.09); tone(784, 0.16, 'sine', 0.12, 0.18); },
  wrong() { slide(330, 200, 0.18, 'square', 0.07); },
  mower() { slide(120, 480, 0.5, 'sawtooth', 0.09); },
  wave() { tone(262, 0.2, 'triangle', 0.12); tone(392, 0.25, 'triangle', 0.12, 0.15); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, i * 0.14)); },
  lose() { slide(392, 130, 0.8, 'sawtooth', 0.1); },
};
