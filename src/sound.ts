let audioCtx: AudioContext | null = null;
let ambience: { master: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      audioCtx = new Ctor();
    }
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Short synthesised notification chime (no audio assets needed). */
export function playChime(kind: 'info' | 'success' | 'error' = 'info'): void {
  const ctx = ensureContext();
  if (!ctx) return;
  const notes = kind === 'error' ? [392, 294] : kind === 'success' ? [659, 880] : [587, 784];
  const now = ctx.currentTime;
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const start = now + i * 0.1;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.05, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  });
}

/** Subtle UI click for world interactions (hover/select/workstation). */
export function playClick(): void {
  const ctx = ensureContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(880, now);
  osc.frequency.exponentialRampToValueAtTime(1320, now + 0.05);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.022, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
}

/** Low-volume office ambience: two soft drones plus filtered air noise. */
export function setAmbience(on: boolean): void {
  const ctx = ensureContext();
  if (!ctx) return;

  if (!on) {
    if (!ambience) return;
    const { master, nodes } = ambience;
    const stopAt = ctx.currentTime + 0.8;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25);
    for (const node of nodes) {
      try {
        node.stop(stopAt);
      } catch {
        /* already stopped */
      }
    }
    ambience = null;
    return;
  }

  if (ambience) return;

  const master = ctx.createGain();
  master.gain.value = 0.0001;
  master.connect(ctx.destination);
  master.gain.setTargetAtTime(0.5, ctx.currentTime, 0.8);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  filter.Q.value = 0.6;
  filter.connect(master);

  const nodes: AudioScheduledSourceNode[] = [];
  for (const [freq, type, level] of [
    [55, 'sine', 0.05],
    [82.5, 'sine', 0.03],
    [110, 'triangle', 0.018],
  ] as const) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = level;
    osc.connect(gain);
    gain.connect(filter);
    osc.start();
    nodes.push(osc);
  }

  // Air / HVAC noise.
  const bufferSize = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let lastSample = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    lastSample = (lastSample + 0.02 * white) / 1.02;
    data[i] = lastSample * 0.6;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const noiseGain = ctx.createGain();
  noiseGain.gain.value = 0.18;
  noise.connect(noiseGain);
  noiseGain.connect(filter);
  noise.start();
  nodes.push(noise);

  ambience = { master, nodes };
}

export function isAmbienceOn(): boolean {
  return !!ambience;
}
