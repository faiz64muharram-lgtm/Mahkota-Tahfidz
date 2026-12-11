// Efek suara cinematic disintesis dengan WebAudio (tidak memakai file audio).
import { CUES, type CueKind, type Frame, type Who } from './timeline.ts';

export interface CinematicAudio {
  update(frame: Frame, time: number): void;
  /** true bila browser masih menahan audio sampai ada sentuhan pengguna. */
  blocked(): boolean;
  setMuted(muted: boolean): void;
  resume(): void;
  dispose(): void;
}

export function createCinematicAudio(): CinematicAudio | null {
  if (typeof AudioContext === 'undefined') return null;
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  function loopNoise(type: BiquadFilterType, frequency: number, level: number) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = noise; source.loop = true;
    filter.type = type; filter.frequency.value = frequency; gain.gain.value = level;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    return gain;
  }
  loopNoise('lowpass', 420, 0.025); // angin pagi
  const road = loopNoise('lowpass', 800, 0);

  const engine = ctx.createOscillator(), engineFilter = ctx.createBiquadFilter(), engineGain = ctx.createGain();
  engine.type = 'sawtooth'; engine.frequency.value = 55; engineFilter.type = 'lowpass'; engineFilter.frequency.value = 190;
  engineGain.gain.value = 0;
  engine.connect(engineFilter).connect(engineGain).connect(master);
  engine.start();

  function tone(frequency: number, to: number, at: number, length: number, level: number) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(frequency, at); o.frequency.exponentialRampToValueAtTime(to, at + length);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(level, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    o.connect(g).connect(master); o.start(at); o.stop(at + length + 0.05);
  }
  function thud(frequency: number, length: number, level: number) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), g = ctx.createGain(), now = ctx.currentTime;
    source.buffer = noise; filter.type = 'lowpass'; filter.frequency.value = frequency;
    g.gain.setValueAtTime(level, now); g.gain.exponentialRampToValueAtTime(0.0001, now + length);
    source.connect(filter).connect(g).connect(master); source.start(now, Math.random() * 0.5); source.stop(now + length);
  }
  const play: Record<CueKind, () => void> = {
    'door-open': () => { thud(900, 0.12, 0.25); tone(320, 240, ctx.currentTime + 0.05, 0.1, 0.08); },
    'door-close': () => { thud(420, 0.22, 0.7); thud(1500, 0.05, 0.25); },
    arrive: () => [523.25, 659.25, 783.99].forEach((f, i) => tone(f, f, ctx.currentTime + i * 0.16, 0.9, 0.1)),
  };

  let last = -1, nextBird = 0, step = 0;
  return {
    update(frame, time) {
      if (ctx.state !== 'running') { last = time; return; }
      const driving = Math.min(1, frame.car.speed / 6);
      const idle = time < 60 ? 0.028 : 0;
      engineGain.gain.setTargetAtTime(idle + driving * 0.075, ctx.currentTime, 0.12);
      engine.frequency.setTargetAtTime(48 + driving * 42, ctx.currentTime, 0.2);
      road.gain.setTargetAtTime(driving * 0.07, ctx.currentTime, 0.2);
      for (const cue of CUES) if (last < cue.at && time >= cue.at) play[cue.kind]();
      if (ctx.currentTime > nextBird) { // kicauan pendek
        const base = 2200 + Math.random() * 1500;
        for (let i = 0; i < 3; i++) tone(base, base * (1.18 + Math.random() * 0.3), ctx.currentTime + i * 0.13, 0.09, 0.025);
        nextBird = ctx.currentTime + 1.6 + Math.random() * 2.6;
      }
      const walking = (Object.keys(frame.actors) as Who[]).filter((w) => frame.actors[w].anim === 'walk' && frame.actors[w].amount > 0.3);
      const phase = walking.length ? Math.floor(frame.actors[walking[0]!].distance / 0.68) : step;
      if (phase !== step) { thud(650, 0.07, 0.2); step = phase; }
      last = time;
    },
    blocked: () => ctx.state !== 'running',
    setMuted(muted) { master.gain.value = muted ? 0 : 0.5; },
    resume() { void ctx.resume(); },
    dispose() { void ctx.close(); },
  };
}
