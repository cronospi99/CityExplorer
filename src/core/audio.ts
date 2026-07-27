/**
 * Sound — synthesised on the fly with the Web Audio API.
 *
 * No audio files means no loading, no licensing and no 404 in a classroom
 * with a blocked CDN. A single AudioContext is created lazily on the first
 * user gesture, which is what browsers require anyway.
 */

let ctx: AudioContext | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

function tone(
  freq: number,
  start: number,
  duration: number,
  type: OscillatorType,
  gain: number,
): void {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

export const sfx = {
  correct(): void {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.24, 'triangle', 0.16));
  },
  wrong(): void {
    [220, 160].forEach((f, i) => tone(f, i * 0.09, 0.22, 'sawtooth', 0.12));
  },
  discover(): void {
    [660, 880].forEach((f, i) => tone(f, i * 0.07, 0.18, 'sine', 0.1));
  },
  mission(): void {
    [523, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.08, 0.3, 'square', 0.08));
  },
  click(): void {
    tone(440, 0, 0.06, 'square', 0.05);
  },
  step(): void {
    tone(120 + Math.random() * 30, 0, 0.05, 'sine', 0.035);
  },
};
