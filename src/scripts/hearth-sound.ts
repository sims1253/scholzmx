// The sound of the pixel grotto, made from noise as it plays: the fire's rumble and
// crackle, the lake, wind in winter and autumn, birds by day and crickets on summer nights.
import type { Season, Sky } from '../lib/pixel/grotto.ts';

export interface Hearth {
  setScene(sky: Sky, season: Season): void;
  /** Fades in or out, and lets the audio hardware rest while silent */
  play(on: boolean): void;
}

const NOISE_SECONDS = 7;

/** Brown noise: each sample wanders from the last, so the low notes are the loudest. */
function brownNoise(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * NOISE_SECONDS, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < samples.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    samples[i] = last * 3.5;
  }
  // Blend the end into the start, so the loop has no click
  const seam = Math.floor(context.sampleRate / 4);
  for (let i = 0; i < seam; i++) {
    const at = samples.length - seam + i;
    samples[at] = ((samples[at] ?? 0) * (seam - i) + (samples[0] ?? 0) * i) / seam;
  }
  return buffer;
}

export function createHearth(context: AudioContext): Hearth {
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  const noise = brownNoise(context);

  /** A band of noise that swells and falls slowly. */
  const band = (type: BiquadFilterType, frequency: number, period: number, start: number) => {
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    const filter = new BiquadFilterNode(context, { type, frequency, Q: 0.6 });
    const swell = new GainNode(context, { gain: 0.65 });
    const wave = new OscillatorNode(context, { frequency: 1 / period });
    const depth = new GainNode(context, { gain: 0.35 });
    const level = new GainNode(context, { gain: 0 });
    source.connect(filter).connect(swell).connect(level).connect(master);
    wave.connect(depth).connect(swell.gain);
    source.start(0, start);
    wave.start();
    return level.gain;
  };
  band('lowpass', 220, 3.1, 0).value = 0.5; // The fire's rumble
  const lake = band('bandpass', 620, 5.3, 2);
  const wind = band('bandpass', 380, 11, 4);

  /** One short sound: a snap of noise in the fire. */
  const crackle = (at: number) => {
    const length = 0.004 + Math.random() ** 3 * 0.05;
    const source = new AudioBufferSourceNode(context, { buffer: noise });
    const filter = new BiquadFilterNode(context, {
      type: 'highpass',
      frequency: 900 + Math.random() * 2600,
    });
    const level = new GainNode(context, { gain: 0 });
    level.gain.setValueAtTime(1.5 + Math.random() ** 2 * 5, at);
    level.gain.exponentialRampToValueAtTime(0.001, at + length);
    source.connect(filter).connect(level).connect(master);
    source.start(at, Math.random() * (NOISE_SECONDS - 1), length);
  };

  /** A note that slides from one pitch to another. */
  const note = (at: number, from: number, to: number, length: number, loud: number) => {
    const source = new OscillatorNode(context, { frequency: from });
    const level = new GainNode(context, { gain: 0 });
    source.frequency.setValueAtTime(from, at);
    source.frequency.exponentialRampToValueAtTime(to, at + length);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(loud, at + length * 0.3);
    level.gain.linearRampToValueAtTime(0, at + length);
    source.connect(level).connect(master);
    source.start(at);
    source.stop(at + length);
  };

  let voices: 'crickets' | 'birds' | 'none' = 'none';
  /** What is heard in one half second, a little ahead of time. */
  const schedule = (from: number) => {
    const snaps = Math.random() < 0.18 ? 9 : Math.random() * 4;
    for (let i = 0; i < snaps; i++) crackle(from + Math.random() * 0.5);
    if (voices === 'crickets' && Math.random() < 0.6)
      for (let i = 0; i < 3; i++) note(from + i * 0.055, 4350, 4300, 0.035, 0.012);
    if (voices === 'birds' && Math.random() < 0.09) {
      const pitch = 2300 + Math.random() * 1500;
      const calls = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < calls; i++)
        note(from + i * 0.13, pitch * (1 + Math.random() * 0.2), pitch * 0.82, 0.09, 0.016);
    }
  };

  let timer: ReturnType<typeof setInterval> | undefined;
  let rest: ReturnType<typeof setTimeout> | undefined;
  return {
    setScene(sky, season) {
      const now = context.currentTime;
      // A frozen lake is quiet, and the wind is what is left
      lake.setTargetAtTime(season === 'winter' ? 0 : 0.5, now, 1);
      wind.setTargetAtTime({ winter: 0.9, autumn: 0.6, spring: 0.2, summer: 0.12 }[season], now, 1);
      if (season === 'winter') voices = 'none';
      else if (sky === 'night' || sky === 'dusk')
        voices = season === 'spring' ? 'none' : 'crickets';
      else voices = 'birds';
    },
    play(on) {
      clearInterval(timer);
      clearTimeout(rest);
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(on ? 0.7 : 0, context.currentTime, on ? 0.6 : 0.2);
      if (on) {
        void context.resume();
        timer = setInterval(() => schedule(context.currentTime + 0.1), 500);
      } else rest = setTimeout(() => void context.suspend(), 1500);
    },
  };
}
