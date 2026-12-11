// Efek suara dibuat langsung dengan Web Audio (tanpa berkas audio dari luar).
// Konteks audio baru dibuat setelah pemain berinteraksi (aturan browser); sebelum itu semua pemanggilan diabaikan.
export type SfxName = 'step' | 'jump' | 'land' | 'click' | 'open' | 'door' | 'emote' | 'bird' | 'success' | 'win' | 'lose' | 'draw' | 'correct' | 'wrong' | 'checkpoint' | 'finish' | 'splash';

export interface SfxOptions {
  createContext?: () => AudioContext;
  random?: () => number;
}

export function createSfx(options: SfxOptions = {}) {
  const random = options.random ?? Math.random;
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let enabled = true, volume = 0.7;
  let water: { gain: GainNode; source: AudioBufferSourceNode } | null = null;
  const lastPlayed = new Map<SfxName, number>();

  function context(): AudioContext | null {
    if (ctx) return ctx;
    try {
      ctx = options.createContext ? options.createContext() : new AudioContext();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
    } catch { ctx = null; }
    return ctx;
  }

  /** Dipanggil dari gerakan pemain (klik/ketuk/tombol) supaya browser mengizinkan suara. */
  function unlock() {
    const c = context();
    if (c && c.state === 'suspended') void c.resume().catch(() => {});
  }

  function tone(c: AudioContext, at: number, freq: number, length: number, gain: number, type: OscillatorType = 'sine', to?: number) {
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at + length);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(g).connect(master!);
    osc.start(at); osc.stop(at + length + 0.02);
  }
  function puff(c: AudioContext, at: number, length: number, gain: number, freq: number, q = 0.8, type: BiquadFilterType = 'lowpass') {
    const src = c.createBufferSource(), filter = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noise;
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(filter).connect(g).connect(master!);
    src.start(at, random() * 0.5); src.stop(at + length + 0.02);
  }
  const arpeggio = (c: AudioContext, at: number, notes: number[], gap: number, gain: number) =>
    notes.forEach((f, i) => tone(c, at + i * gap, f, 0.35, gain, 'triangle'));

  const SOUNDS: Record<SfxName, (c: AudioContext, t: number) => void> = {
    step: (c, t) => puff(c, t, 0.09, 0.22, 500 + random() * 500),
    jump: (c, t) => tone(c, t, 260, 0.16, 0.18, 'sine', 520),
    land: (c, t) => puff(c, t, 0.14, 0.3, 380),
    click: (c, t) => tone(c, t, 900, 0.05, 0.12, 'triangle'),
    open: (c, t) => { tone(c, t, 480, 0.1, 0.12, 'triangle', 720); },
    door: (c, t) => { puff(c, t, 0.22, 0.35, 300); tone(c, t, 110, 0.18, 0.15, 'sine', 70); },
    emote: (c, t) => tone(c, t, 560, 0.12, 0.14, 'sine', 900),
    bird: (c, t) => { const base = 2200 + random() * 900; for (let i = 0; i < 2 + Math.floor(random() * 3); i++) tone(c, t + i * 0.11, base + i * 120, 0.08, 0.05, 'sine', base * 1.35); },
    success: (c, t) => arpeggio(c, t, [523, 659, 784, 1047], 0.09, 0.14),
    checkpoint: (c, t) => arpeggio(c, t, [659, 880], 0.09, 0.14),
    finish: (c, t) => arpeggio(c, t, [523, 659, 784, 1047, 1319], 0.1, 0.15),
    win: (c, t) => { arpeggio(c, t, [392, 523, 659, 784, 1047], 0.13, 0.16); tone(c, t + 0.7, 1047, 0.7, 0.1, 'sine'); },
    lose: (c, t) => { tone(c, t, 330, 0.3, 0.14, 'triangle'); tone(c, t + 0.25, 247, 0.5, 0.14, 'triangle'); },
    draw: (c, t) => { tone(c, t, 440, 0.25, 0.12, 'triangle'); tone(c, t + 0.22, 440, 0.35, 0.12, 'triangle'); },
    correct: (c, t) => { tone(c, t, 660, 0.12, 0.14, 'triangle'); tone(c, t + 0.1, 880, 0.2, 0.14, 'triangle'); },
    wrong: (c, t) => tone(c, t, 200, 0.3, 0.14, 'sawtooth', 150),
    splash: (c, t) => puff(c, t, 0.35, 0.3, 1800, 0.5, 'bandpass'),
  };
  /** Jeda minimum antar pemutaran satu jenis suara (ms), supaya tidak berisik. */
  const MIN_GAP: Partial<Record<SfxName, number>> = { step: 230, click: 40, bird: 3000, land: 200, jump: 150 };

  return {
    unlock,
    play(name: SfxName) {
      if (!enabled || volume <= 0 || !ctx) return;
      const now = performance.now();
      if (now - (lastPlayed.get(name) ?? -1e9) < (MIN_GAP[name] ?? 0)) return;
      lastPlayed.set(name, now);
      try { SOUNDS[name](ctx, ctx.currentTime + 0.005); } catch { /* suara gagal: abaikan */ }
    },
    /** Suara air pelan yang makin keras saat mendekat (0–1); 0 = berhenti. */
    water(level: number) {
      const c = ctx;
      if (!c || !enabled) { level = 0; }
      if (!water) {
        if (level <= 0 || !c || !noise) return;
        const source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
        source.buffer = noise; source.loop = true;
        filter.type = 'bandpass'; filter.frequency.value = 900; filter.Q.value = 0.4;
        gain.gain.value = 0;
        source.connect(filter).connect(gain).connect(master!);
        source.start();
        water = { gain, source };
      }
      water.gain.gain.setTargetAtTime(Math.min(0.1, level * 0.1), ctx!.currentTime, 0.4);
    },
    configure(next: { enabled: boolean; volume: number }) {
      enabled = next.enabled; volume = Math.min(1, Math.max(0, next.volume));
      if (master && ctx) master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, 0.02);
      if (!enabled && water && ctx) water.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    /** Untuk tes dan pemeriksaan: apakah konteks audio sudah dibuat. */
    isUnlocked: () => ctx !== null,
    dispose() {
      try { water?.source.stop(); } catch { /* sudah berhenti */ }
      water = null;
      void ctx?.close().catch(() => {});
      ctx = null; master = null;
    },
  };
}
export type Sfx = ReturnType<typeof createSfx>;
