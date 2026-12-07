import type { SoundFiles, Voice } from "./weapons";

/**
 * The range's sound, synthesised (no files): the shot, the dry click, the sights coming up, each step of the reload,
 * steel ringing when hit (late, by the speed of sound, when the plate is far), and the timer beeps.
 * The context starts on the first click (browsers allow sound only after a gesture).
 */
export function createAudio() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;

  // recorded sounds: fetched as soon as they are named, decoded once the context exists
  let files: SoundFiles = {};
  let voice: Voice = { body: 1900, crack: 0.4, thump: 130, decay: 0.2, tail: 0.12, mech: 1300 };
  const raw = new Map<string, Promise<ArrayBuffer | null>>();
  const bufs = new Map<string, AudioBuffer>();
  const decode = async (url: string) => {
    if (bufs.has(url) || !ctx) return;
    const ab = await raw.get(url);
    if (!ab || !ctx || bufs.has(url)) return;
    try { bufs.set(url, await ctx.decodeAudioData(ab.slice(0))); } catch { /* unreadable: the synthesised sound stays */ }
  };
  const want = (url: string) => {
    if (!raw.has(url)) raw.set(url, fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
    void decode(url);
  };
  /** play a recording, a little detuned each time so a burst is not a machine gun of copies; false if there is none */
  const sample = (url: string | undefined, gain: number, jitter = 0.035) => {
    const b = url ? bufs.get(url) : undefined;
    if (!b || !ctx || !master) return false;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = 1 + (Math.random() * 2 - 1) * jitter;
    const g = ctx.createGain();
    g.gain.value = gain;
    s.connect(g).connect(master);
    s.start();
    return true;
  };

  const init = () => {
    if (ctx) { void ctx.resume(); return; }
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const u of raw.keys()) void decode(u);
  };

  const env = (g: GainNode, t: number, peak: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  };

  /** filtered noise: the body of every mechanical sound here */
  const hiss = (type: BiquadFilterType, freq: number, q: number, peak: number, decay: number, delay = 0) => {
    if (!ctx || !master || !noise) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, peak, decay);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
  };

  const tone = (freq: number, peak: number, decay: number, delay = 0, type: OscillatorType = "sine", to?: number) => {
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + decay * 0.7);
    const g = ctx.createGain();
    env(g, t, peak, decay);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + decay + 0.05);
  };

  return {
    init,
    setMuted(m: boolean) {
      muted = m;
      if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.02);
    },
    /** the rifle in hand: its recordings (each one optional) */
    use(f: SoundFiles, v: Voice) {
      files = f;
      voice = v;
      for (const u of Object.values(f)) if (u) want(u);
    },
    /** the shot: the blast, the supersonic crack, the punch, the action cycling, the echo */
    shot() {
      if (sample(files.shot, 1.15)) return;
      const v = voice;
      hiss("lowpass", v.body * (0.85 + Math.random() * 0.3), 0.7, 0.9, v.decay);
      hiss("highpass", 2600, 0.5, v.crack, 0.05);
      tone(v.thump, 0.8, v.decay * 0.75, 0, "sine", v.thump * 0.33);
      hiss("bandpass", v.mech * (0.95 + Math.random() * 0.1), 4, 0.2, 0.035, 0.012);
      if (v.ring) tone(v.ring, 0.05, 0.12, 0.015, "triangle", v.ring * 0.97);
      if (v.rattle) hiss("highpass", 5200, 1, 0.07, 0.03, 0.03 + Math.random() * 0.03);
      // the report coming back off the berm
      hiss("lowpass", 700, 0.5, v.tail, v.decay * 1.6, 0.09);
    },
    dry() { if (sample(files.dry, 0.7)) return; hiss("bandpass", 3200, 5, 0.35, 0.03); },
    /** the rifle comes up to the eye: cloth, and a tick of steel on a scope's mount */
    aimIn(scope: boolean) {
      hiss("bandpass", 520, 0.8, 0.16, 0.16);
      hiss("highpass", 4200, 0.7, 0.035, 0.09, 0.02);
      if (scope) hiss("bandpass", 3600, 7, 0.1, 0.02, 0.15);
    },
    aimOut() { hiss("bandpass", 430, 0.8, 0.1, 0.13); },
    /** the reload, step by step */
    cloth() { hiss("bandpass", 650, 0.7, 0.13, 0.22); },
    release() { hiss("bandpass", 4300, 8, 0.28, 0.014); hiss("bandpass", 2500, 6, 0.18, 0.02, 0.012); },
    magOut() { if (sample(files.magOut, 0.8)) return; hiss("bandpass", 1350, 2, 0.32, 0.1); hiss("bandpass", 2600, 4, 0.18, 0.05, 0.07); },
    /** the old magazine lands on the bench and breaks */
    clatter() {
      hiss("bandpass", 850, 3, 0.45, 0.06);
      tone(320, 0.12, 0.08, 0, "triangle", 170);
      hiss("bandpass", 1900, 5, 0.3, 0.04, 0.045);
      hiss("bandpass", 1250, 4, 0.2, 0.03, 0.1);
      for (let i = 0; i < 7; i++) hiss("highpass", 3000 + Math.random() * 3000, 1, 0.05 + Math.random() * 0.05, 0.02, 0.06 + Math.random() * 0.4);
    },
    hook() { hiss("bandpass", 1800, 5, 0.26, 0.03); },
    seat() { if (sample(files.magIn, 0.9)) return; hiss("bandpass", 880, 2, 0.6, 0.07); hiss("bandpass", 3000, 6, 0.36, 0.03, 0.018); },
    boltBack() { if (sample(files.boltBack, 0.8)) return; hiss("bandpass", 1650, 3, 0.4, 0.1); hiss("bandpass", 2600, 5, 0.2, 0.03, 0.09); },
    boltHome() { if (sample(files.boltHome, 0.9)) return; hiss("bandpass", 1100, 2.5, 0.65, 0.08); tone(190, 0.2, 0.06, 0, "triangle"); hiss("bandpass", 3200, 6, 0.25, 0.025, 0.015); },
    /** steel ringing: higher and longer for the head plate, later and quieter far away */
    ping(head: boolean, dist: number) {
      const f = (head ? 2350 : 1480) * (0.97 + Math.random() * 0.06);
      const v = (head ? 0.4 : 0.3) * (1 - Math.min(0.7, dist / 120));
      const at = dist / 343;
      tone(f, v, head ? 0.8 : 0.5, at);
      tone(f * 2.76, v * 0.35, head ? 0.45 : 0.3, at);
    },
    /** a round hits you: a dull thud and a rush of air */
    hurt() {
      tone(95, 0.7, 0.28, 0, "sine", 42);
      hiss("lowpass", 900, 0.7, 0.45, 0.14);
      hiss("highpass", 3200, 0.8, 0.12, 0.05);
    },
    /** a foe's shot: a flat crack, later and quieter the farther it is */
    foe(dist: number) {
      const g = Math.max(0.05, 0.26 * (1 - Math.min(0.8, dist / 110))), at = Math.min(0.2, dist / 343);
      hiss("lowpass", 1500 * (0.9 + Math.random() * 0.2), 0.7, g, 0.16, at);
      hiss("highpass", 2800, 0.5, g * 0.5, 0.05, at);
      tone(105, g * 0.7, 0.14, at, "sine", 45);
      hiss("lowpass", 650, 0.5, g * 0.3, 0.3, at + 0.08);
    },
    /** a round snaps past your head */
    whiz() {
      hiss("bandpass", 3400, 3, 0.2, 0.12);
      tone(1900, 0.05, 0.1, 0, "sine", 700);
    },
    rise(dist: number) { hiss("bandpass", 600, 2, 0.12 * (1 - Math.min(0.8, dist / 90)), 0.08, dist / 343); },
    beep(high: boolean) { tone(high ? 1320 : 880, 0.25, high ? 0.35 : 0.12, 0, "triangle"); },
    end() { tone(660, 0.3, 0.6, 0, "triangle", 330); },
    dispose() { void ctx?.close(); ctx = null; },
  };
}
