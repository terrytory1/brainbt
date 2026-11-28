import { getSettings, subscribeSettings } from './storage';

/**
 * 효과음/배경음: 음원 파일 없이 Web Audio 로 직접 합성한다 (용량 0, 저작권 걱정 없음).
 * 브라우저 정책상 첫 터치 이후에만 소리가 난다 → unlockAudio() 를 첫 입력 때 호출.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = getSettings().volume;
    master.connect(ctx.destination);
  }
  return { ctx, out: master! };
}

subscribeSettings(() => {
  if (master) master.gain.value = getSettings().volume;
  if (!getSettings().bgm) stopBgm();
  else if (bgmWanted) startBgm();
});

export function unlockAudio(): void {
  const a = audio();
  if (a && a.ctx.state === 'suspended') void a.ctx.resume();
}

interface Tone {
  freq: number;
  /** 시작 지연(초) */
  at?: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  /** 끝 주파수 (미끄러지는 소리) */
  to?: number;
}

function play(tones: Tone[], out?: AudioNode): void {
  const a = audio();
  if (!a) return;
  const now = a.ctx.currentTime;
  for (const t of tones) {
    const osc = a.ctx.createOscillator();
    const g = a.ctx.createGain();
    const start = now + (t.at ?? 0);
    osc.type = t.type ?? 'sine';
    osc.frequency.setValueAtTime(t.freq, start);
    if (t.to) osc.frequency.exponentialRampToValueAtTime(t.to, start + t.dur);
    const peak = t.gain ?? 0.25;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
    osc.connect(g).connect(out ?? a.out);
    osc.start(start);
    osc.stop(start + t.dur + 0.02);
  }
}

export type Sfx = 'correct' | 'wrong' | 'tick' | 'go' | 'roundEnd' | 'win' | 'lose' | 'draw' | 'emote' | 'reward';

/** combo: 콤보가 쌓일수록 정답음이 높아진다 */
export function sfx(name: Sfx, combo = 0): void {
  if (!getSettings().sfx) return;
  const up = 2 ** (Math.min(combo, 10) / 12);
  switch (name) {
    case 'correct':
      return play([
        { freq: 880 * up, dur: 0.09, type: 'triangle', gain: 0.22 },
        { freq: 1320 * up, at: 0.05, dur: 0.12, type: 'triangle', gain: 0.18 },
      ]);
    case 'wrong':
      return play([{ freq: 220, to: 140, dur: 0.22, type: 'square', gain: 0.12 }]);
    case 'tick':
      return play([{ freq: 660, dur: 0.08, type: 'sine', gain: 0.2 }]);
    case 'go':
      return play([{ freq: 990, dur: 0.25, type: 'sine', gain: 0.25 }]);
    case 'roundEnd':
      return play([
        { freq: 523, dur: 0.12, type: 'triangle' },
        { freq: 392, at: 0.12, dur: 0.2, type: 'triangle' },
      ]);
    case 'win':
      return play([
        { freq: 523, dur: 0.14, type: 'triangle' },
        { freq: 659, at: 0.12, dur: 0.14, type: 'triangle' },
        { freq: 784, at: 0.24, dur: 0.14, type: 'triangle' },
        { freq: 1047, at: 0.36, dur: 0.4, type: 'triangle' },
      ]);
    case 'lose':
      return play([
        { freq: 392, dur: 0.2, type: 'sine' },
        { freq: 330, at: 0.18, dur: 0.2, type: 'sine' },
        { freq: 262, at: 0.36, dur: 0.45, type: 'sine' },
      ]);
    case 'draw':
      return play([
        { freq: 440, dur: 0.18, type: 'triangle' },
        { freq: 440, at: 0.22, dur: 0.3, type: 'triangle' },
      ]);
    case 'emote':
      return play([{ freq: 1200, to: 1600, dur: 0.08, type: 'sine', gain: 0.12 }]);
    case 'reward':
      return play([
        { freq: 784, dur: 0.1, type: 'triangle', gain: 0.18 },
        { freq: 1175, at: 0.08, dur: 0.25, type: 'triangle', gain: 0.18 },
      ]);
  }
}

// ───────────── 배경음: 잔잔한 아르페지오를 반복 ─────────────

const BGM_STEP = 0.32; // 초
const BGM_CHORDS = [
  [262, 330, 392, 494],
  [220, 277, 330, 440],
  [175, 220, 262, 349],
  [196, 247, 294, 392],
];
let bgmWanted = false;
let bgmTimer: number | undefined;
let bgmGain: GainNode | null = null;

export function startBgm(): void {
  bgmWanted = true;
  if (!getSettings().bgm || bgmTimer !== undefined) return;
  const a = audio();
  if (!a) return;
  bgmGain = a.ctx.createGain();
  bgmGain.gain.value = 0.35;
  bgmGain.connect(a.out);
  let step = 0;
  const tick = () => {
    const chord = BGM_CHORDS[Math.floor(step / 8) % BGM_CHORDS.length];
    const note = chord[[0, 1, 2, 3, 2, 1, 2, 3][step % 8]];
    play([{ freq: note, dur: BGM_STEP * 1.6, type: 'sine', gain: 0.07 }], bgmGain!);
    if (step % 8 === 0) play([{ freq: chord[0] / 2, dur: BGM_STEP * 7, type: 'triangle', gain: 0.05 }], bgmGain!);
    step++;
  };
  tick();
  bgmTimer = window.setInterval(tick, BGM_STEP * 1000);
}

export function stopBgm(keepWanted = true): void {
  if (!keepWanted) bgmWanted = false;
  if (bgmTimer !== undefined) window.clearInterval(bgmTimer);
  bgmTimer = undefined;
  bgmGain?.disconnect();
  bgmGain = null;
}
