/** The armory: each rifle's handling, the sights it can carry, and the difficulty of the round. */

export type WeaponId = "ak74" | "m416" | "m4a1" | "scarl" | "m249";
export type OpticId = "iron" | "kobra" | "kashtan" | "pso";
export type ModeId = "easy" | "medium" | "hard";
export type RoundSecs = 30 | 60;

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
  /** null while the model is not in yet: the rifle shows, locked */
  model: string | null;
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
  /** this rifle's recorded sounds (over the shared ones) */
  sounds?: SoundFiles;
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
    name: "AK-74",
    kind: "Assault rifle",
    caliber: "5.45×39 mm",
    rpm: 650,
    mag: 30,
    reload: 2.2,
    reloadEmpty: 2.75,
    length: 0.94,
    magFit: "rock",
    model: "/playground/models/ak74.glb",
    // a heavy bolt carrier: it climbs hard and wanders; a deep, chunky report
    recoil: { up: 0.0105, side: 0.0032, drift: 0.0011 },
    handling: 1,
    voice: { body: 1500, crack: 0.35, thump: 112, decay: 0.22, tail: 0.14, mech: 950 },
    spread: 0.013,
    credit: {
      title: "Low-Poly AK-74",
      author: "TastyTony",
      url: "https://sketchfab.com/3d-models/low-poly-ak-74-b27f9003622a4c7499bfd8d2a06dc47b",
      license: "CC BY 4.0",
    },
  },
  {
    id: "m416",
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
    credit: {
      title: "M416",
      author: "KisameBR",
      url: "https://sketchfab.com/3d-models/m416-c4af2388345b47b995cd5daa8531bde2",
      license: "CC BY 4.0",
    },
  },
  {
    id: "m4a1",
    name: "M4A1",
    kind: "Carbine",
    caliber: "5.56×45 mm",
    rpm: 800,
    mag: 30,
    reload: 2.0,
    reloadEmpty: 2.5,
    length: 0.84,
    magFit: "straight",
    model: "/playground/models/m4a1_rifle.glb",
    // short and light: quick to the eye, a snappy kick; a loud crack and the buffer spring's twang
    recoil: { up: 0.0088, side: 0.003, drift: 0.0009 },
    handling: 0.85,
    voice: { body: 2300, crack: 0.6, thump: 150, decay: 0.15, tail: 0.11, mech: 2100, ring: 1850 },
    spread: 0.012,
    credit: {
      title: "M4A1 Rifle",
      author: "ErhanMatur",
      url: "https://sketchfab.com/3d-models/m4a1-rifle-02dc5977e560464dbf419c2aeac709e2",
      license: "CC BY 4.0",
    },
  },
  {
    id: "scarl",
    name: "SCAR-L",
    kind: "Assault rifle",
    caliber: "5.56×45 mm",
    rpm: 625,
    mag: 30,
    reload: 2.2,
    reloadEmpty: 2.7,
    length: 0.89,
    magFit: "straight",
    model: "/playground/models/scar-l___assault_rifles.glb",
    // the model is one piece: the magazine is cut out below the well
    magBox: { y: [-1, -0.04], z: [-0.08, 0.032] },
    // a slow rate and a big push straight up, but very little sideways; a full, mid report
    recoil: { up: 0.0096, side: 0.0018, drift: 0.0004 },
    handling: 1,
    voice: { body: 1800, crack: 0.42, thump: 125, decay: 0.2, tail: 0.13, mech: 1250 },
    spread: 0.011,
    credit: {
      title: "Scar-L Assault Rifles",
      author: "abhilash bhaskara",
      url: "https://sketchfab.com/3d-models/scar-l-assault-rifles-85872c59d11d4616b695e167dc5680f8",
      license: "CC BY 4.0",
    },
  },
  {
    id: "m249",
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
    credit: {
      title: "Low-Poly M249 SAW",
      author: "TastyTony",
      url: "https://sketchfab.com/3d-models/low-poly-m249-saw-76011c365636451c90a8e3a46c2d8ca5",
      license: "CC BY 4.0",
    },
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
 */
export type Mode = { id: ModeId; label: string; note: string; hold: number; crowd: [number, number]; gap: [number, number]; score: number; moving: number };
export const MODES: Mode[] = [
  { id: "easy", label: "Easy", note: "Steel stays up longer · score ×0.75", hold: 1.6, crowd: [2, 3], gap: [0.55, 1.1], score: 0.75, moving: 0 },
  { id: "medium", label: "Medium", note: "Standard timing · score ×1", hold: 1, crowd: [2, 4], gap: [0.25, 0.8], score: 1, moving: 0 },
  { id: "hard", label: "Hard", note: "Steel drops fast and some of it moves · score ×1.5", hold: 0.6, crowd: [3, 5], gap: [0.15, 0.45], score: 1.5, moving: 0.4 },
];

export const ROUNDS: RoundSecs[] = [30, 60];

export const weaponById = (id: WeaponId) => WEAPONS.find((w) => w.id === id)!;
export const opticById = (id: OpticId) => OPTICS.find((o) => o.id === id)!;
export const modeById = (id: ModeId) => MODES.find((m) => m.id === id)!;
