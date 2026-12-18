/** The armory: each rifle's handling, the sights it can carry, and the difficulty of the round. */

export type WeaponId = "ak74" | "m416" | "m249" | "m24" | "magnum";
export type OpticId = "iron" | "kobra" | "kashtan" | "pso";
export type ModeId = "easy" | "medium" | "hard";
/** round length in seconds; 0 is free play (no timer, the score is not kept); -1 is "fun": every plate stands until hit, against the stopwatch */
export type RoundSecs = -1 | 0 | 30 | 60;
/** limited: a magazine, then a reload; infinite: no magazine to change */
export type AmmoId = "limited" | "infinite";

export type Weapon = {
  id: WeaponId;
  name: string;
  kind: string;
  caliber: string;
  /** rounds per minute */
  rpm: number;
  mag: number;
  /** seconds: a tactical reload (a round still chambered) and one from empty (the bolt is racked) */
  reload: number;
  reloadEmpty: number;
  /** overall length (m): the model is scaled to it */
  length: number;
  /** how the magazine goes in: rocked in from a front hook (AK) or pushed straight up into the well */
  magFit: "rock" | "straight";
  /** the rifle's glTF model (public/playground/models) */
  model: string;
  /** for a model built in one piece: the magazine is what lies in this box (canonical frame, metres) */
  magBox?: { y: [number, number]; z: [number, number] };
  /** how far behind the front post the rear sight may sit (m, default 0.5) */
  rearSight?: number;
  /** radians per shot: muzzle climb, random sideways kick, steady drift as a burst goes on */
  recoil: { up: number; side: number; drift: number };
  /** how fast it comes up to the eye: × the sight's raise time (heavier is slower) */
  handling: number;
  /** the synthesised report (used while there is no recording) */
  voice: Voice;
  /** hip-fire cone (radians); aimed fire is near exact */
  spread: number;
  credit?: { title: string; author: string; url: string; license: string };
  /** its round's punch in a team battle, × an ordinary round (a heavy rifle drops anyone with one) */
  power?: number;
  /** false: one shot per pull (a bolt or semi-automatic); default is full auto while the trigger is held */
  auto?: boolean;
  /** true: a reload leaves no round in the chamber (a revolver), so the count is exactly `mag` */
  noChamber?: boolean;
  /**
   * a shell: `n` pellets, each on its own line inside a cone of `cone` radians (hip fire); each carries `power`
   * in full out to `full` m, thinning to `min` × by `far` m, and none flies past `reach` m. `aiPower`: what a
   * soldier carrying it hits for with its one round
   */
  pellets?: { n: number; cone: number; full: number; far: number; min: number; reach: number; aiPower: number };
  /** a scoped rifle: aiming looks through its scope, at this magnification, in place of iron sights */
  scope?: { zoom: number; /** names of the model's meshes that make up its scope (a regular expression) */ meshes: string };
  /** this rifle's recorded sounds (over the shared ones) */
  sounds?: SoundFiles;
  /** its tracer rounds: the streak's colour, and one round in `every` is lit (defaults: orange, every 3rd) */
  tracer?: { color: number; every: number };
};

/**
 * A rifle's synthesised report: `body` the blast's low-pass (Hz, lower = deeper), `crack` the supersonic snap's
 * level, `thump` the punch's pitch (Hz), `decay` its length (s), `tail` the echo off the berm, `mech` the action
 * cycling (Hz), `ring` a spring's twang (Hz), `rattle` belt links.
 */
export type Voice = { body: number; crack: number; thump: number; decay: number; tail: number; mech: number; ring?: number; rattle?: boolean };

/** recorded sounds (files in public/playground/sounds); any that is missing is synthesised */
export type SoundFiles = { shot?: string; dry?: string; magOut?: string; magIn?: string; boltBack?: string; boltHome?: string };
/** shared by every rifle */
export const SOUNDS: SoundFiles = {};

export const WEAPONS: Weapon[] = [
  {
    id: "ak74",
    power: 2.35, // 47 a round, as in PUBG (a soldier has 100)
    name: "AK-47",
    kind: "Assault rifle",
    caliber: "7.62×39 mm",
    rpm: 600,
    mag: 30,
    reload: 2.2,
    reloadEmpty: 2.75,
    length: 0.94,
    magFit: "rock",
    model: "/playground/models/ak47-new.glb",
    // the model is one piece: the magazine is what hangs below the well (canonical frame, metres)
    magBox: { y: [-1, 0.025], z: [-0.1, 0.085] },
    // a heavy bolt carrier: it climbs hard and wanders; a deep, chunky report
    recoil: { up: 0.0105, side: 0.0032, drift: 0.0011 },
    handling: 1,
    voice: { body: 1500, crack: 0.35, thump: 112, decay: 0.22, tail: 0.14, mech: 950 },
    spread: 0.013,
    tracer: { color: 0xff8a2a, every: 1 },
    credit: {
      title: "AK47",
      author: "SD Designer",
      url: "https://sketchfab.com/3d-models/ak47-72f6f7e25b424142834c4f90aee25af6",
      license: "CC BY 4.0",
    },
  },
  {
    id: "m416",
    power: 2.05, // 41
    name: "M416",
    kind: "Assault rifle",
    caliber: "5.56×45 mm",
    rpm: 850,
    mag: 30,
    reload: 2.1,
    reloadEmpty: 2.6,
    length: 0.9,
    magFit: "straight",
    model: "/playground/models/m416.glb",
    // a gas piston: a smooth, low push that drifts a little left; a tight, sharp report
    recoil: { up: 0.0075, side: 0.0022, drift: -0.0007 },
    handling: 0.95,
    voice: { body: 2050, crack: 0.5, thump: 138, decay: 0.17, tail: 0.12, mech: 1650 },
    spread: 0.011,
    tracer: { color: 0xff3a2a, every: 1 },
    credit: {
      title: "M416",
      author: "KisameBR",
      url: "https://sketchfab.com/3d-models/m416-c4af2388345b47b995cd5daa8531bde2",
      license: "CC BY 4.0",
    },
  },
  {
    id: "m249",
    power: 2.25, // 45
    name: "M249",
    kind: "Light machine gun",
    caliber: "5.56×45 mm",
    rpm: 750,
    // a 200-round belt in its box
    mag: 200,
    reload: 4.2,
    reloadEmpty: 4.9,
    length: 1.04,
    magFit: "straight",
    model: "/playground/models/low-poly_m249_saw.glb",
    // a long sight radius: the rear sight sits on the back of the feed cover, 55 cm behind the post
    rearSight: 0.6,
    // heavy: it climbs less per shot, but from the hip it sprays
    recoil: { up: 0.0062, side: 0.0038, drift: 0.0014 },
    // heavy: slow to the eye; a deep boom, the open bolt slamming, links rattling off the belt
    handling: 1.5,
    voice: { body: 1250, crack: 0.3, thump: 92, decay: 0.27, tail: 0.2, mech: 720, rattle: true },
    spread: 0.02,
    // every round lit, for the night-range look
    tracer: { color: 0xff4a1a, every: 1 },
    credit: {
      title: "Low-Poly M249 SAW",
      author: "TastyTony",
      url: "https://sketchfab.com/3d-models/low-poly-m249-saw-76011c365636451c90a8e3a46c2d8ca5",
      license: "CC BY 4.0",
    },
  },
  {
    id: "m24",
    power: 50,
    name: "M24",
    kind: "Sniper rifle",
    caliber: "7.62×51 mm",
    rpm: 45,
    mag: 5,
    reload: 3.3,
    reloadEmpty: 3.9,
    length: 1.09,
    magFit: "straight",
    model: "/playground/models/m24_sniper_rifle_-_custom_scope.glb",
    // bolt action: one shot per pull, worked by hand; a long, hard kick; a scope in place of iron sights
    auto: false,
    scope: { zoom: 5, meshes: "^MainScope|ScopeGlass" },
    recoil: { up: 0.022, side: 0.004, drift: 0 },
    handling: 1.6,
    voice: { body: 1100, crack: 0.8, thump: 78, decay: 0.34, tail: 0.3, mech: 800 },
    spread: 0.006,
    tracer: { color: 0xffb040, every: 1 },
    credit: {
      title: "M24 Sniper Rifle - Custom Scope",
      author: "M37_R",
      url: "https://sketchfab.com/3d-models/m24-sniper-rifle-custom-scope-84b72eaf37a54ecb945017e3955455a0",
      license: "CC BY 4.0",
    },
  },
  {
    id: "magnum",
    power: 50, // one round kills, anywhere on a soldier (as the M24)
    name: "Magnum",
    kind: "Revolver",
    caliber: ".357 Magnum",
    rpm: 150,
    // six in the cylinder, none left in the chamber after a reload
    mag: 6,
    noChamber: true,
    reload: 3.2,
    reloadEmpty: 3.2,
    length: 0.3,
    magFit: "straight",
    model: "/playground/models/357_magnum_revolver.glb",
    // single action pace: one shot per pull, a sharp kick up, light and quick to the eye
    auto: false,
    recoil: { up: 0.016, side: 0.003, drift: 0 },
    handling: 0.6,
    voice: { body: 1700, crack: 0.7, thump: 105, decay: 0.26, tail: 0.2, mech: 1100 },
    spread: 0.012,
    tracer: { color: 0xffa040, every: 1 },
  },
];

/**
 * Right click brings up the sight. `zoom` narrows the whole view a little as the rifle comes up;
 * a scope's `mag` is what its lens shows (relative to the naked eye), the rest of the view stays wide.
 * `raise` is how long the rifle takes to come up: heavier glass is slower.
 */
export type Optic = { id: OpticId; label: string; name: string; note: string; zoom: number; mag?: number; raise: number };
export const OPTICS: Optic[] = [
  { id: "iron", label: "Iron", name: "Iron sights", note: "Rear notch and front post", zoom: 1.2, raise: 0.2 },
  // shelved for now (not offered in the armory): the scopes built in optics.ts
  { id: "kobra", label: "Kobra", name: "Kobra EKP-1S", note: "Red dot · side mount", zoom: 1.25, raise: 0.24 },
  { id: "kashtan", label: "2.8×", name: "1P78 Kashtan", note: "2.8× scope · side mount", zoom: 1.15, mag: 2.8, raise: 0.28 },
  { id: "pso", label: "4×", name: "PSO-1", note: "4× scope · side mount", zoom: 1.15, mag: 4, raise: 0.32 },
];

/**
 * How hard the round is: how long a plate stays up (×), how many stand at once (start → end of the
 * round), the pause between plates (s), what the score is worth, and the share of plates that move.
 * `reach` is how far the steel stands (m): the range is built out to 75 m, but easy keeps it close.
 */
export type Mode = { id: ModeId; label: string; note: string; reach: number; hold: number; crowd: [number, number]; gap: [number, number]; score: number; moving: number;
  /** where the next plate stands: the share that is near (first third of the reach), middle, and far (the rest) */
  mix: [number, number, number] };
export const MODES: Mode[] = [
  { id: "easy", label: "Easy", note: "Steel out to 35 m, up longer · score ×0.75", reach: 35, hold: 1.6, crowd: [2, 3], gap: [0.55, 1.1], score: 0.75, moving: 0, mix: [0.5, 0.4, 0.1] },
  { id: "medium", label: "Medium", note: "Steel out to 60 m · score ×1", reach: 60, hold: 1, crowd: [2, 4], gap: [0.25, 0.8], score: 1, moving: 0, mix: [0.4, 0.4, 0.2] },
  { id: "hard", label: "Hard", note: "Steel out to 75 m, drops fast, some moves · score ×1.5", reach: 75, hold: 0.6, crowd: [3, 5], gap: [0.15, 0.45], score: 1.5, moving: 0.4, mix: [0.3, 0.35, 0.35] },
];

export const ROUNDS: RoundSecs[] = [30, 60, 0, -1];

export const weaponById = (id: WeaponId) => WEAPONS.find((w) => w.id === id)!;
export const opticById = (id: OpticId) => OPTICS.find((o) => o.id === id)!;
export const modeById = (id: ModeId) => MODES.find((m) => m.id === id)!;
