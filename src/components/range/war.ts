import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createKit, WAR_HP, type BattleSetup, type Burst, type Enemy, type Fight, type Hooks, type News, type Report, type Command, type Mount } from "./battle";
import { COVER, HALF_X, HQ_FLOOR, HQ_U, MID_Z, REAR_U, REAR_X, createCover, floorAt, inHQ, layField, pushOut, rayBoxes, sideZ, BACK_U, START_U } from "./cover";
import { createSiege, type SiegeOrder } from "./siege";
import { createGrenades, type Grenade } from "./grenades";
import { createFlow, layNav } from "./nav";
import { AIR, createTracers, FLESH, SOLID } from "./fx";
import { attackerRoute, attackerSpots, LANE_X, TURAN_BACK, wingRoute, FORMATIONS, GARRISON, RESERVE, SPARES, SIDE, onBalcony, type Formation } from "./formations";

/**
 * Headquarters battle: ${SIDE} a side on a mirrored field. Each side has a garrison in and around its headquarters, a rear
 * line behind low walls, and attackers laid out in one of the FORMATIONS (yours is your pick, theirs a random one).
 * Win by clearing their headquarters and holding it, or by dropping them all. Everyone is alike: WAR_HP of health,
 * WAR_DAMAGE a round (twice that to the head), one aim.
 */

const TRACER_SPEED = 520;
const COLORS = [0x8fd0ff, 0xff3a2a]; // your side's rounds, and theirs
/** a machine gun: long bursts that hardly let up. A headquarters' own defenders, guns and all, hold their fire until the
 * enemy is up to the front before it (this far, m) */
const HQ_REACH = 48, MG_MAG = 100, MG_AIM = 0.4;
/** the headquarters is a fortress: what is left of the chance to hit one at its post there, how much faster they fire
 * with them at the walls, and how often its defenders lob grenades down (s) */
const FORTIFIED = 0.55, ALARM = 1.4, DEF_NADE_EVERY = 0.55;
const WAITING = 0.35; // one gathering for an assault keeps low
const FOE_MAG = 30, FOE_RELOAD = 2.6;
/** how far you may walk or fly either way (m) */
export const ARENA_X = HALF_X;
/** where you stand at the start (z), level with your attackers' front rank */
export const WAR_START_Z = sideZ(0, START_U - 2);
/** seconds your side (or theirs) must hold an emptied headquarters */
const HOLD = 10;
const NEAR = 38; // an attacker this close to its target (m) fights it where it is; farther, it keeps advancing
const RELEASE_AT = 180; // after this long (s), or with its attackers nearly spent, a side's rear line goes forward too
const RELEASE_LEFT = 30;
const TIME_LIMIT = 720; // a battle still going after this (s) goes to the side with more left
const STATION = 30; // the reserve holds the rear walls this long (s) before it too goes forward
/** how often a soldier's pieces are re-posed, by how far it is from you: every frame near, every few far off */
const NEAR_POSE = 35, FAR_POSE = 80;
const FLASHED = 90; // and muzzle flashes this close
const QUIET = 10; // no round fired for this long (s): the finale
const KEEP_OFF_YOU = 1.6; // no soldier of either side stands closer than this to you (m)
/** a round here takes more than in the 1 vs N (head: twice it), so a soldier falls to a few */
const WAR_DAMAGE = 20;
/** grenades: reach of the blast (m) and what it does at its heart (less farther out); how often a side throws one (s) */
const BLAST_R = 7, BLAST = 150, NADE_EVERY = 1.1, NADE_NEAR = 9, NADE_FAR = 32;
/** a headquarters with this many of them round it is besieged: its garrison breaks out this often (s), this many */
const BESIEGED = 8, SORTIE_EVERY = 22, SORTIE = 12;
const RUSH_PACE = 1.4; // running in at a door
/** fresh assault waves: how many, how often (s), how many a side has in all; and when the first lines stop trading fire and drive on (s) */
const WAVE = 20, WAVE_EVERY = 12, WAVE_MAX = 240, DRIVE_AT = 35;
/** the final hunt: with a side this thin, or nobody falling this long (s), everyone drops its post and goes for them */
const HUNT_LEFT = 40, HUNT_LULL = 35, HUNT_PACE = 1.3, HUNT_CLOSE = 6;
const HIT = 6; // scales every soldier's chance to hit, both sides alike: higher makes a shorter battle
const RUNNING = 0.3; // and of one running at them (drive, or round the ring), unless it is close
const COVERED = 0.5; // what is left of the chance to hit a soldier standing just behind a low wall
const BODY = 0.4; // a soldier's own radius against the walls (m)
const HEADS = 0.15; // the share of landed rounds that find the head
const HEAR = 45; // they hear your rifle this far off (m)
const LAST = 5; // with this few left on a side, everyone sees all round
/** the flag in the middle: its reach (m), how long to take it (s), and what holding it brings */
const FLAG_R = 14, CAPTURE = 6, EVERY = 30, GUARDS = 4, REINFORCE_MAX = 120;
/** the three flags on the middle line, left to right as you see them: where, what each wave brings, and what it is called */
const FLAGS = [{ x: -48, wave: 15, name: "Left flag" }, { x: 0, wave: 30, name: "Centre" }, { x: 48, wave: 15, name: "Right flag" }];
/** a headquarters about to fall (this few defenders left, with them at the walls) gets this much help, once */
const CRITICAL = 95, RESCUE = 100;
const CAPACITY = SIDE + REINFORCE_MAX + RESCUE;
/** the ways a soldier moves, as [toward the target, across it (+ to its right)]; the sideways ones come up twice */
const MOVES: [number, number][] = [[1, 0], [-0.8, 0], [0, -1], [0, 1], [0, -1], [0, 1], [0.7, -0.7], [0.7, 0.7], [-0.6, -0.7], [-0.6, 0.7], [0, 0]];
const VIEW_COS = Math.cos(1.22); // half of a ~140° field of view
const SENSE = 5; // closer than this (m), it notices you whichever way it faces
const RATE = 1.1; // how soon everyone fires again: one rate for both sides
const APART = 2.6; // soldiers keep this far from each other (m)
const CELL = APART; // the grid that finds neighbours
const REACH = 90; // fires at targets no farther than this (m)
const MUZZLE = new THREE.Vector3(0.06, 1.2, 1.0);
const GUN_Y = 1.2; // the height of a mounted gun's pivot above the floor
const GUN_MUZZLE = new THREE.Vector3(0, 1.22, 1.98); // the tip of a mounted gun's barrel

type Shot = { mg: boolean; team: number; at: number; hit: boolean; dmg: number; you: boolean; from: THREE.Vector3; dir: THREE.Vector3; tgt: Enemy | null };

const PIECES = ["leg", "torso", "head", "aim"] as const;

/** The outlines of an instanced piece: lines cannot be an InstancedMesh, so their shader reads the same matrices. */
function outlineMaterial(color: THREE.Color, opacity: number) {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { color: { value: color }, opacity: { value: opacity } }]),
    vertexShader: `
      attribute mat4 im;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * im * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 color;
      uniform float opacity;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(color, opacity);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true,
    fog: true,
  });
}

/**
 * Draws a whole army in 16 calls: for each side and each kind of piece, one instanced mesh and one set of outlines.
 * The soldiers themselves stay out of the scene; their pieces' matrices are copied here every frame (and the same
 * pieces are what your rounds are tested against).
 */
function createCrowd(scene: THREE.Scene, kit: ReturnType<typeof createKit>) {
  const edgeMat = outlineMaterial(kit.bodyEdge.color, kit.bodyEdge.opacity);
  const sides = kit.sets.map((set) => PIECES.map((name) => {
    const mesh = new THREE.InstancedMesh(set[name], kit.bodyMat, name === "leg" ? CAPACITY * 2 : CAPACITY);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const lineGeo = new THREE.InstancedBufferGeometry();
    lineGeo.setAttribute("position", set.edges[name].getAttribute("position"));
    lineGeo.setAttribute("im", mesh.instanceMatrix);
    const lines = new THREE.LineSegments(lineGeo, edgeMat);
    mesh.frustumCulled = lines.frustumCulled = false;
    mesh.visible = lines.visible = false;
    scene.add(mesh, lines);
    return { mesh, lines, lineGeo, n: 0 };
  }));
  return {
    draw(list: Enemy[]) {
      for (const side of sides) for (const p of side) p.n = 0;
      for (const e of list) {
        if (!e.alive) continue;
        const [leg, torso, head, aim] = sides[e.team];
        // (a soldier's pieces: head, torso, left leg, right leg; the arms and rifle hang off their own group)
        leg.mesh.setMatrixAt(leg.n++, e.hits[2].matrixWorld);
        leg.mesh.setMatrixAt(leg.n++, e.hits[3].matrixWorld);
        torso.mesh.setMatrixAt(torso.n++, e.torso.matrixWorld);
        head.mesh.setMatrixAt(head.n++, e.head.matrixWorld);
        aim.mesh.setMatrixAt(aim.n++, e.aimG.children[0].matrixWorld);
      }
      for (const side of sides) for (const p of side) {
        p.mesh.count = p.n; p.lineGeo.instanceCount = p.n;
        p.mesh.visible = p.n > 0; p.lines.visible = p.n > 0;
        p.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const side of sides) for (const p of side) { scene.remove(p.mesh, p.lines); p.mesh.dispose(); p.lineGeo.dispose(); }
      edgeMat.dispose();
    },
  };
}

export function createWar(scene: THREE.Scene, touch: boolean, burst: Burst, burstSeg: number): Fight {
  const kit = createKit(scene);
  const crowd = createCrowd(scene, kit);
  const walls = createCover(scene, kit.fillMat, kit.edgeMat, kit.redMat);
  const blockRay = (o: THREE.Vector3, d: THREE.Vector3, max: number) => rayBoxes(COVER, o, d, max);
  const lineO = new THREE.Vector3(), lineD = new THREE.Vector3();
  /** where the wall is on the straight line between two points, as the distance short of the far one, or null */
  const wallBetween = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
    lineO.set(ax, ay, az);
    lineD.set(bx - ax, by - ay, bz - az);
    const len = lineD.length() || 1;
    const t = blockRay(lineO, lineD.divideScalar(len), len);
    return t === null ? null : len - t;
  };
  // the soldiers are built as a round needs them, and kept
  const list: Enemy[] = [], mine: Enemy[] = [], theirs: Enemy[] = [];
  const ensure = (perSide: number) => {
    while (mine.length < perSide) { const e = kit.makeSoldier(0, true); scene.add(e.flash); mine.push(e); list.push(e); }
    while (theirs.length < perSide) { const e = kit.makeSoldier(1, true); scene.add(e.flash); theirs.push(e); list.push(e); }
  };

  // tracers: red for them, pale blue for your side
  const tracers = createTracers(scene, touch ? 260 : 520, TRACER_SPEED);
  const pending: Shot[] = [];
  /** where each of yours and theirs is headed, and when it sets off */
  type Spot = { x: number; z: number; box: object; until: number; there: boolean };
type Plan = SiegeOrder & { /** walking out of the building to strike back */ sortie?: boolean; /** pushing for their headquarters: it fires on the run, with no standing off */ drive?: boolean; /** its place in GARRISON */ seat?: number; /** waiting indoors to replace a balcony */ spare?: boolean; /** on the way up to that place: the points left (x, height, z) */ climb?: [number, number, number][]; /** an attacker of the front rank */ front?: boolean; /** Turan: falling back, chasing, or riding round: it walks its way and does not stop to skirmish */ retreat?: boolean; /** the flag it is making for, or (as a guard) walking about */ flag?: number; guard?: boolean; mg?: boolean; /** an attacker's lane, as its own side sees it */ lane?: number; cover?: Spot | null; coverIn?: number; lastCover?: object; /** getting itself unstuck */ dodge?: { x: number; z: number; t: number }; mark?: { x: number; z: number; walked: number }; post: boolean; go: number; way: [number, number][]; rear?: boolean; reserve?: boolean; /** on its way to the rear walls */ station?: boolean; /** its target is behind a wall */ blind?: boolean; /** how long it has been walking into something */ stuck?: number };
  const flows = [createFlow(), createFlow()]; // each side's way to the other
  let siegeIn = 0, waveIn = 0;
  const sortieIn = [0, 0], besieged = [false, false];
  const waved = [0, 0];
  const siege = createSiege(({ team, kind, strength, doors, flank }) => {
    // (flanks as you see the field)
    const where = flank < 0 ? "on the left" : flank > 0 ? "on the right" : "in the centre";
    if (kind === "gather") say(team === 0 ? `Your army is gathering ${where}` : `Enemy massing ${where}`, toneFor(team));
    else {
      const how = doors > 2 ? "from every side" : doors === 2 ? "in a pincer" : "as one";
      say(team === 0 ? `ASSAULT! ${strength} of yours go in ${how}` : `ASSAULT! ${strength} of them coming ${how}`, toneFor(team));
    }
  }, (u, at) => lobAt(u as Enemy, at[0], 0, at[1]));
  // grenades: what the last update had to hand, for the blasts that go off inside it
  const nadeIn = [0, 0], defNadeIn = [0, 0];
  let hear: Hooks | null = null, nowAt = 0, youAlive = false;
  const youEye = new THREE.Vector3(), from = new THREE.Vector3(), vel = new THREE.Vector3(), push = new THREE.Vector3();
  const nades = createGrenades(scene, blast, scatterFrom);

  /** a soldier lobs one so that it lands about (x, y, z) */
  function lobAt(e: Enemy, x: number, y: number, z: number) {
    from.set(e.x, (e.y ?? 0) + 1.5, e.z);
    const t = 0.8 + Math.hypot(x - e.x, z - e.z) / 36;
    vel.set((x - from.x) / t, (y - from.y) / t + 4.9 * t, (z - from.z) / t);
    nades.throw(from, vel, t + 0.45, e.team, false);
  }

  /** one lands: those it was thrown at who see it run from it */
  function scatterFrom(g: Grenade) {
    for (const [e, p] of plans) {
      if (!e.alive || e.team === g.team || p.post || p.rush || Math.random() < 0.35) continue;
      const dx = e.x - g.at.x, dz = e.z - g.at.z, d = Math.hypot(dx, dz);
      if (d < BLAST_R && d > 0.1) p.dodge = { x: dx / d, z: dz / d, t: 0.7 };
    }
  }

  /** it goes off: the other side's within reach (and you, near your own) are hurt, unless a wall is between */
  function blast(g: Grenade) {
    const { x, y, z } = g.at;
    hear?.boom?.(g.at);
    let down = 0;
    for (const e of list) {
      if (!e.alive || e.team === g.team || Math.abs(e.x - x) > BLAST_R || Math.abs(e.z - z) > BLAST_R) continue;
      const ey = (e.y ?? 0) + 1, d = Math.hypot(e.x - x, ey - y, e.z - z);
      if (d >= BLAST_R || wallBetween(x, y + 0.7, z, e.x, ey, e.z) !== null) continue;
      e.hp -= Math.ceil(BLAST * (1 - d / BLAST_R));
      if (e.hp > 0) continue;
      push.set(e.x - x, 1.5, e.z - z).normalize().multiplyScalar(2);
      die(e, "body", push, nowAt);
      down++;
    }
    if (g.you && down) hear?.blasted?.(down);
    const d = Math.hypot(youEye.x - x, youEye.y - 0.7 - y, youEye.z - z);
    if (youAlive && (g.you || g.team === 1) && d < BLAST_R && wallBetween(x, y + 0.7, z, youEye.x, youEye.y - 0.4, youEye.z) === null) {
      hear?.hurt(Math.round((g.you ? 60 : 80) * (1 - d / BLAST_R)), g.at);
    }
  }
  let flowIn = 0;
  const heading = { x: 0, z: 0 };
  const plans = new Map<Enemy, Plan>();
  const grid = new Map<number, Enemy[]>();
  const cellOf = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  const held = [0, 0]; // how long each side has held the other's emptied headquarters
  let winner: 0 | 1 | null = null;
  // the flags, the news, and the numbers for the end
  const flags = FLAGS.map((f) => ({ ...f, holder: null as 0 | 1 | null, sway: 0, gain: 0, held: [0, 0] }));
  let newsIn = 0;
  const brought = [0, 0], mgKills = [0, 0];
  const fallen: Report["fallen"] = [[0, 0, 0], [0, 0, 0]];
  const names: [string, string] = ["", ""];
  const lanes = [[0, 0, 0], [0, 0, 0]]; // attackers each side started with, by its own lane
  const said = new Set<string>();
  /** each side's Turan, if it is playing it: advancing, falling back, or closed (0, 1, 2); null if not */
  const turan: ({ step: number; since: number } | null)[] = [null, null];
  let feed: News[] = [], cues: { at: number; text: string }[] = [];
  const say = (text: string, tone: News["tone"] = "info") => { feed.push({ text, tone }); };
  const once = (key: string, text: string, tone: News["tone"] = "info") => { if (!said.has(key)) { said.add(key); say(text, tone); } };
  const toneFor = (team: number): News["tone"] => (team === 0 ? "us" : "them"); // good news for `team`
  const whose = (team: number) => (team === 0 ? "Your" : "Their");

  // the machine guns fixed to the balconies: a long barrel over the rail, a receiver, a drum and a post
  const gunParts = [
    new THREE.BoxGeometry(0.16, 0.18, 0.55).translate(0, 1.2, 0.35),
    new THREE.BoxGeometry(0.07, 0.07, 1.25).translate(0, 1.22, 1.2),
    new THREE.BoxGeometry(0.11, 0.11, 0.16).translate(0, 1.22, 1.88),
    new THREE.BoxGeometry(0.14, 0.2, 0.2).translate(0.16, 1.08, 0.35),
    new THREE.BoxGeometry(0.08, 1.1, 0.08).translate(0, 0.55, 0.45),
  ];
  const gunGeo = mergeGeometries(gunParts), gunEdge = new THREE.EdgesGeometry(gunGeo);
  gunParts.forEach((g) => g.dispose());
  gunGeo.translate(0, -GUN_Y, 0); gunEdge.translate(0, -GUN_Y, 0);
  const gunSeats = GARRISON.map((p, seat) => ({ ...p, seat })).filter((p) => p.mg);
  const guns = new THREE.Group();
  /** by side and place in GARRISON: the gun there, and how it points at rest (out from the building) */
  const mounted = [0, 1].map((t) => new Map(gunSeats.map((p) => {
    const mirror = t === 0 ? 1 : -1;
    const rest = p.l < 0 ? (t === 0 ? Math.PI : 0) : Math.sign(p.x * mirror) * (Math.PI / 2);
    const gun = new THREE.Group();
    gun.add(new THREE.Mesh(gunGeo, kit.fillMat), new THREE.LineSegments(gunEdge, kit.edgeMat));
    gun.position.set(p.x * mirror, HQ_FLOOR + GUN_Y, sideZ(t, HQ_U + p.l));
    gun.rotation.order = "YXZ";
    gun.rotation.y = rest;
    guns.add(gun);
    return [p.seat, { gun, rest }] as const;
  })));
  guns.visible = false;
  scene.add(guns);
  const stepBack = (e: Enemy, g: Mount, by: number) => { e.x -= Math.round(Math.sin(g.rest)) * by; e.z -= Math.round(Math.cos(g.rest)) * by; };
  /** the gun you are on */
  let yours: Mount | null = null;
  function man(m: Mount | null) {
    // whoever had it takes up a rifle and steps back behind you, and takes it up again when you go
    for (const now of [yours, m]) {
      if (!now) continue;
      for (const [e, p] of plans) {
        if (!e.alive || e.team !== now.team || p.seat !== now.seat || p.climb) continue;
        stepBack(e, now, now === m ? 1.4 : -1.4);
        p.mg = now !== m;
      }
    }
    if (yours) { const g = mounted[yours.team].get(yours.seat); g?.gun.rotation.set(0, g.rest, 0); }
    yours = m;
  }

  const flagGeos = [new THREE.RingGeometry(FLAG_R - 0.35, FLAG_R, 64).rotateX(-Math.PI / 2).translate(0, 0.04, 0), new THREE.CylinderGeometry(0.08, 0.08, 7).translate(0, 3.5, 0), new THREE.PlaneGeometry(2.6, 1.5).translate(1.35, 6.2, 0)];
  const poles = FLAGS.map((f) => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xe8e6e1, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    const group = new THREE.Group();
    group.add(...flagGeos.map((g) => new THREE.Mesh(g, mat)));
    group.position.set(f.x, 0, MID_Z);
    group.visible = false;
    scene.add(group);
    return { group, mat };
  });
  /** the finale: everyone comes out to the middle and the last side standing wins */
  let finale = false, lastShot = 0, lastDeath = 0;
  let limited = false;
  let cfg: BattleSetup = { total: SIDE, alive: 12, aim: "veteran", war: true };
  const spawned = [0, 0], alive = [0, 0];
  let kills = 0;
  let clock = 0, frame = 0; // seconds into the round: the standoff closes as it goes
  const yAxis = new THREE.Vector3(0, 1, 0), aimAt = new THREE.Vector3(), muzzle = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  function spawnOne(team: number, x: number, z: number, y: number, plan: Plan) {
    const pool = team === 0 ? mine : theirs;
    const e = pool.find((u) => !u.alive);
    if (!e) return;
    e.x = x; e.z = z; e.y = y;
    e.alive = true; e.hp = WAR_HP; e.t = Math.random() * 6; e.kick = 0;
    // (everyone is made exactly alike: one health, one aim, one rate of fire, one pace)
    e.stop = 24 + Math.random() * 12;
    e.speed = 4.2 + Math.random() * 1.8;
    e.amp = 1.2 + Math.random() * 2; e.w = 1 + Math.random() * 1.5; e.ph = Math.random() * Math.PI * 2;
    e.fireIn = 1.2 + Math.random() * 1.8; e.burstLeft = 0; e.flashT = 0;
    e.mag = Math.round(FOE_MAG * (0.6 + Math.random() * 0.4)); e.reload = 0;
    e.tgt = null; e.tp = false; e.reT = Math.random();
    e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = Math.random() * 2;
    e.flash.visible = false;
    e.heard = 0;
    e.root.visible = true;
    e.root.position.set(x, y, z);
    e.root.rotation.y = team === 0 ? Math.PI : 0; // (a soldier faces +z at rest: your side looks down the field, theirs at you)
    plans.set(e, plan);
    alive[team]++; spawned[team]++;
  }

  /** a side as it stands at the start. Its left is its own left: yours is -x, theirs +x */
  function deploy(team: number, f: Formation, skipOne: boolean) {
    names[team] = f.label;
    turan[team] = f.id === "turan" ? { step: 0, since: 0 } : null;
    lanes[team] = [...f.lanes];
    const who = whose(team);
    if (f.id === "waves") cues.push({ at: 20, text: `${who} second wave moves out` }, { at: 40, text: `${who} third wave moves out` });
    if (f.id === "center") cues.push({ at: 30, text: `${who} flanks move out` });
    if (f.id === "defend") cues.push({ at: 60, text: `${who} troops counter-attack` });
    const mirror = team === 0 ? 1 : -1;
    const stay = (): Plan => ({ post: true, go: 0, way: [] });
    for (const [i, p] of GARRISON.entries()) spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), p.up ? HQ_FLOOR : 0, { ...stay(), mg: p.mg, seat: i });
    for (const p of SPARES) spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), 0, { ...stay(), spare: true });
    for (const cx of REAR_X) for (let i = 0; i < 10; i++) spawnOne(team, cx - 9 + i * 2, sideZ(team, REAR_U + 1.4), 0, { ...stay(), rear: true });
    for (const [i, p] of RESERVE.entries()) spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), 0, { ...stay(), reserve: true, go: i });
    const full = f.lanes.indexOf(Math.max(...f.lanes));
    for (const p of attackerSpots(f)) {
        // (you take the place of one at the back of the fullest lane)
        if (skipOne && p.lane === full && p.i === f.lanes[full] - 1) continue;
        const x = p.x * mirror + (Math.random() - 0.5), z = sideZ(team, p.u);
        const route = attackerRoute(f, p), go = route.go;
        const way = route.way.map(([wx, u]): [number, number] => [wx * mirror, sideZ(team, u)]);
        // Turan: the centre goes out as the bait, the wings hold back until the enemy has followed it
        if (f.id === "turan") spawnOne(team, x, z, 0, { post: false, go: p.lane === 1 ? 0 : Infinity, lane: p.lane, front: p.rank === 0, way: p.lane === 1 ? [[x, sideZ(team, 2)]] : [] });
        // each lane's front rank makes for its flag
        else if (p.rank === 0) spawnOne(team, x, z, 0, { post: false, go, lane: p.lane, flag: team === 0 ? p.lane : 2 - p.lane, way: [[FLAGS[team === 0 ? p.lane : 2 - p.lane].x + (p.col - 4.5) * 2.2, sideZ(team, 4)]] });
        else spawnOne(team, x, z, 0, { post: false, go, lane: p.lane, way });
    }
  }

  /** each side's way to the other: to every enemy still up (to a spot that can see it, for one on a balcony) */
  function chart(eye: THREE.Vector3, playerAlive: boolean) {
    for (const team of [0, 1]) {
      const foe = 1 - team, goals: [number, number][] = [];
      let inside = false;
      for (const u of list) {
        if (!u.alive || u.team !== foe) continue;
        if (inHQ(foe, u.x, u.z)) inside = true;
        const l = (foe === 0 ? u.z - MID_Z : MID_Z - u.z) - HQ_U;
        goals.push(!u.y ? [u.x, u.z] : l < 0 ? [u.x, sideZ(foe, HQ_U - 20)] : [Math.sign(u.x) * 30, u.z]);
      }
      if (team === 1 && playerAlive) goals.push([eye.x, eye.z]);
      // their headquarters emptied: go in and hold it
      if (!inside && !finale) { goals.length = 0; for (const x of [-4, -2, 2, 4]) goals.push([x, sideZ(foe, HQ_U + 9)]); }
      flows[team].toward(goals);
    }
  }

  const called = [false, false]; // a side whose rear line has left calls up its reserve

  /** the rear lines go forward once the fight has run long or their attackers are nearly spent */
  function release() {
    for (const team of [0, 1]) {
      let attackers = 0;
      for (const e of team === 0 ? mine : theirs) { const p = e.alive ? plans.get(e) : null; if (p && !p.post) attackers++; }
      const spent = clock >= RELEASE_AT || attackers <= RELEASE_LEFT;
      for (const e of team === 0 ? mine : theirs) {
        const p = e.alive ? plans.get(e) : null;
        if (!p?.post) continue;
        if (p.rear && spent) { p.post = false; p.way = []; called[team] = true; once(`rear${team}`, `${whose(team)} rear line is attacking`); }
        else if (p.reserve && !p.station && p.go < REAR_X.length * 10 && called[team]) {
          // out by the front door and down to the rear wall (its place along them kept in `go`)
          const mirror = team === 0 ? 1 : -1, i = p.go, k = e.x < 0 ? -1 : 1;
          const x = REAR_X[Math.floor(i / 10)] * mirror - 9 + (i % 10) * 2;
          p.post = false; p.station = true; p.go = 0;
          once(`reserve${team}`, `${whose(team)} reserve is taking the rear walls`);
          p.way = [[k * 3.5, sideZ(team, HQ_U + 6)], [k * 2, sideZ(team, HQ_U + 1)], [k * 2, sideZ(team, HQ_U - 10)], [x, sideZ(team, REAR_U + 3.5)], [x, sideZ(team, REAR_U + 1.4)]];
        } else if (p.station && clock >= p.go) { p.post = false; p.station = false; p.reserve = false; p.way = []; }
      }
    }
  }

  /** down to this few, a side cannot hold anything: they come out, and are simply hunted down */
  const LAST_FEW = 12;
  function flushOut() {
    for (const e of list) {
      const p = e.alive && alive[e.team] <= LAST_FEW ? plans.get(e) : null;
      if (!p || !p.post) continue;
      if (e.y) { e.y = 0; e.x = Math.max(-5, Math.min(5, e.x * 0.35)); e.z = sideZ(e.team, HQ_U + 2.5); }
      p.post = false; p.station = false; p.go = 0; p.way = []; p.climb = undefined;
    }
  }

  /** the final hunt: the field has emptied, gone quiet or grown thin, so everyone leaves its post and closes in */
  function lastStand() {
    if (finale) return;
    let afield = false;
    for (const e of list) { const p = e.alive ? plans.get(e) : null; if (p && (!p.post || p.rear)) { afield = true; break; } }
    const thin = Math.min(alive[0], alive[1]) < HUNT_LEFT;
    const lull = clock > 60 && clock - lastDeath > HUNT_LULL;
    if (afield && clock - lastShot < QUIET && !thin && !lull) return;
    finale = true; flowIn = 0;
    say("Final hunt: everyone goes for them");
    // the weaker side holds its fortress to the last; the stronger one comes out after them
    const keeps = alive[0] === alive[1] ? -1 : alive[0] < alive[1] ? 0 : 1;
    for (const e of list) {
      const p = e.alive ? plans.get(e) : null;
      if (!p || (e.team === keeps && p.seat !== undefined && p.post)) continue;
      // one up on a balcony comes down inside, and out by the door with the rest
      if (e.y) { e.y = 0; e.x = Math.max(-5, Math.min(5, e.x * 0.35)); e.z = sideZ(e.team, HQ_U + 2.5); }
      p.post = false; p.station = false; p.go = 0; p.blind = false; p.way = []; p.cover = null; p.flag = undefined; p.guard = false; p.retreat = false; p.climb = undefined; p.hold = false; p.rush = false;
    }
    // (the survivors still gather and go in together)
    siege.clear(plans);
  }

  /** fresh soldiers come in behind their own headquarters and run for the flag that earned them */
  function reinforce(team: number, f: (typeof FLAGS)[number]) {
    for (let i = 0; i < f.wave; i++) {
      const k = i % 2 ? 1 : -1, x = k * (25 + (i % 6) * 1.1), z = sideZ(team, BACK_U - Math.floor(i / 6) * 1.6);
      const door = (f.x ? Math.sign(f.x) * (LANE_X + 8) : k * 19);
      const way: [number, number][] = [[x, sideZ(team, HQ_U - 7)], [door, sideZ(team, REAR_U + 6)], [door, sideZ(team, REAR_U - 10)], [f.x + ((i % 10) - 4.5) * 2.2, sideZ(team, 3 + Math.floor(i / 10) * 2.5)]];
      const before = alive[team];
      spawnOne(team, x, z, 0, { post: false, go: 0, flag: FLAGS.findIndex((g) => g.x === f.x), way });
      brought[team] += alive[team] - before;
    }
  }

  /** the ways out of a headquarters, in its own metres (x, l): front, left, right, back */
  const OUT: [number, number][][] = [
    [[4, 8], [3.2, 3], [1.4, 1], [1.4, -3], [5, -11]],
    [[-6, 9], [-12, 9.4], [-17, 10], [-26, 10]],
    [[6, 9], [12, 9.4], [17, 10], [26, 10]],
    [[1, 10], [1, 13], [1, 18], [1.4, 22.5], [8, 26]],
  ];
  const EXITS = ["front door", "left door", "right door", "back door"];

  /** a besieged headquarters hits back: some of those waiting indoors burst out where the ring is thinnest */
  function sally(team: number) {
    let count = 0;
    const near = [0, 0, 0, 0]; // them by the door they are nearest
    for (const e of list) {
      if (!e.alive || e.team === team) continue;
      const l = (team === 0 ? e.z - MID_Z : MID_Z - e.z) - HQ_U;
      if (l < -28 || Math.abs(e.x) > 42) continue;
      count++;
      near[Math.abs(e.x) > 15 ? (e.x < 0 ? 1 : 2) : l > 10 ? 3 : 0]++;
    }
    besieged[team] = count >= BESIEGED;
    if (!besieged[team] || finale || clock < sortieIn[team]) return;
    // the reserve first, then the spares, then whoever holds the ground floor
    const rank = (p: Plan) => (p.reserve ? 0 : 1);
    const ready: [Enemy, Plan][] = [];
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || !p.post || p.station || p.climb || e.y || !(p.reserve || p.spare)) continue;
      ready.push([e, p]);
    }
    if (ready.length < 4) return;
    sortieIn[team] = clock + SORTIE_EVERY;
    ready.sort((a, b) => rank(a[1]) - rank(b[1]));
    // out by the quietest door, and at them where they are thickest
    const door = near.indexOf(Math.min(...near));
    ready.slice(0, SORTIE).forEach(([e, p], i) => {
      p.reserve = false; p.spare = false; p.seat = undefined; p.sortie = true; p.defender = true;
      const off = (i % 3) * 0.5 - 0.5;
      p.climb = OUT[door].map(([x, l]): [number, number, number] => [x + off, 0, sideZ(team, HQ_U + l)]);
      // (they leave one behind another)
      p.climb.unshift([e.x, 0, e.z]);
      e.speed = 5.5 + (i % 4) * 0.3;
    });
    say(team === 0 ? `Your garrison is breaking out of the ${EXITS[door]}!` : `They are striking back from their ${EXITS[door]}!`, toneFor(team));
  }

  const rescued = [false, false], extra = [0, 0];
  /** a headquarters about to fall: fifty appear inside (the empty guns first) and fifty round it */
  function emergency(team: number) {
    if (finale || rescued[team] || !besieged[team] || alive[team] <= LAST_FEW) return;
    let holding = 0;
    const taken = new Set<number>();
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || !p.post) continue;
      if (!p.rear) holding++;
      if (p.seat !== undefined) taken.add(p.seat);
    }
    if (holding >= CRITICAL) return;
    rescued[team] = true;
    const mirror = team === 0 ? 1 : -1, before = alive[team];
    const empty = GARRISON.map((_, i) => i).filter((i) => !taken.has(i)).sort((a, b) => Number(!!GARRISON[b].mg) - Number(!!GARRISON[a].mg));
    const floor = GARRISON.filter((g) => !g.up && inside(g));
    for (let i = 0; i < RESCUE / 2; i++) {
      const seat = empty[i], g = seat === undefined ? floor[i % floor.length] : GARRISON[seat], jit = seat === undefined ? 1.2 : 0;
      spawnOne(team, g.x * mirror + (Math.random() - 0.5) * jit, sideZ(team, HQ_U + g.l + (Math.random() - 0.5) * jit), g.up ? HQ_FLOOR : 0, { post: true, go: 0, way: [], seat, mg: g.mg });
    }
    for (let i = 0; i < RESCUE / 2; i++) {
      // a ring close about it: before the front, down both sides, behind
      const k = i % 4, s = (Math.floor(i / 4) % 13) - 6;
      const x = k === 0 ? s * 3.1 : k === 1 ? -20 - (i % 3) : k === 2 ? 20 + (i % 3) : s * 2.4;
      const l = k === 0 ? -9.5 - (i % 3) : k === 3 ? 22.5 + (i % 3) : 10 + s * 1.5;
      spawnOne(team, x, sideZ(team, HQ_U + l), 0, { post: true, go: 0, way: [] });
    }
    extra[team] += alive[team] - before;
    say(team === 0 ? `Your headquarters is critical: ${alive[team] - before} defenders arrive!` : `They throw ${alive[team] - before} fresh defenders into their headquarters`, toneFor(team));
  }

  // ───── the commander ─────
  let defending = false;
  /** your attackers fall back to ring your own headquarters, or are let go again */
  function holdHome(on: boolean) {
    defending = on;
    let n = 0;
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== 0 || p.post || p.climb) continue;
      if (on) {
        const k = n % 4, s = (Math.floor(n / 4) % 15) - 7, row = Math.floor(n / 60) * 2.5;
        const x = k === 0 || k === 3 ? s * 3.4 : (k === 1 ? -1 : 1) * (29 + row);
        const l = k === 0 ? -16 - row : k === 3 ? 26 + row * 0.3 : 8 + s * 1.7;
        p.squad = undefined; p.flag = undefined; p.guard = false; p.drive = false; p.cover = null; p.go = 0;
        p.defender = true; p.retreat = true; p.hold = true; p.way = [[x, sideZ(0, HQ_U + l)]];
        n++;
      } else if (p.defender) { p.defender = false; p.retreat = false; p.hold = false; p.way = []; p.drive = true; }
    }
  }

  function command(c: Command): News | null {
    const reply = (text: string): News => ({ text, tone: "info" });
    if (c === "attack") {
      if (defending) holdHome(false);
      siege.attack(plans, clock, 0);
      return reply("Order: attack!");
    }
    if (c === "defend") {
      siege.drop(plans, 0);
      holdHome(true);
      return reply("Order: fall back and defend the headquarters");
    }
    if (defending) holdHome(false);
    return reply("Your officers take over");
  }

  /** the assault never lets up: while a side has room, fresh squads run out round the flanks and up the middle */
  function surge(team: number) {
    if (waved[team] >= WAVE_MAX || alive[team] > SIDE - WAVE) return;
    const wave = waved[team] / WAVE;
    const rescue = (team === 0 && defending) || (besieged[team] && wave % 2 === 0);
    for (let i = 0; i < WAVE; i++) {
      const k = i % 2 ? 1 : -1, x = k * (25 + (i % 5) * 1.2), z = sideZ(team, BACK_U - Math.floor(i / 10) * 1.8);
      // one in three waves goes up the middle, the rest swing wide to come at the headquarters from its sides
      const wide = wave % 3 === 2 ? k * 10 : k * (52 + (i % 5) * 5);
      const way: [number, number][] = [[x, sideZ(team, HQ_U - 7)], [wide, sideZ(team, REAR_U - 6)], [wide, sideZ(team, 0)], [wide * 0.8, sideZ(team, -(REAR_U - 10))]];
      const before = alive[team];
      if (rescue) spawnOne(team, x, z, 0, { post: false, go: 0, defender: true, way: [[k * (36 + (i % 4) * 3), sideZ(team, HQ_U + 8)], [k * (24 + (i % 5) * 3), sideZ(team, HQ_U - 16)]] });
      else spawnOne(team, x, z, 0, { post: false, go: 0, drive: true, way });
      waved[team] += alive[team] - before;
    }
    if (rescue) say(team === 0 ? "Help is running to your headquarters" : "Their help is running back to the headquarters", toneFor(team));
    else if (wave % 3 === 0) say(team === 0 ? "Your assault wave is moving up" : "A fresh wave of theirs is coming", toneFor(team));
  }

  /** the first lines do not trade fire across the middle for ever: after a while they drive on */
  function driveOn() {
    for (const [e, p] of plans) {
      if (!e.alive || p.drive || p.post || p.lane === undefined || (turan[e.team] && turan[e.team]!.step < 2)) continue;
      p.drive = true;
    }
  }

  /**
   * Whoever has more soldiers round a flag takes it. While its owner keeps someone on it, every so often brings that
   * side a wave of fresh soldiers (more for the centre).
   */
  function banners(dt: number, eye: THREE.Vector3, playerAlive: boolean) {
    for (const [i, f] of flags.entries()) {
      const count = [playerAlive && Math.hypot(eye.x - f.x, eye.z - MID_Z) < FLAG_R ? 1 : 0, 0];
      for (const e of list) if (e.alive && !e.y && Math.hypot(e.x - f.x, e.z - MID_Z) < FLAG_R) count[e.team]++;
      f.sway = Math.max(-1, Math.min(1, f.sway + (Math.sign(count[0] - count[1]) * dt) / CAPTURE)); // +1 yours, -1 theirs
      const now: 0 | 1 | null = f.sway >= 1 ? 0 : f.sway <= -1 ? 1 : f.holder;
      if (now !== f.holder) {
        f.holder = now; f.gain = 0;
        if (now !== null) say(now === 0 ? `${f.name} is yours` : `They took the ${f.name.toLowerCase()}`, toneFor(now));
        poles[i].mat.color.setHex(now === null ? 0xe8e6e1 : COLORS[now]);
      }
      const team = f.holder;
      if (team === null || finale || !count[team]) continue;
      f.held[team] += dt;
      f.gain += dt;
      if (f.gain < EVERY || brought[team] + f.wave > REINFORCE_MAX) continue;
      f.gain = 0;
      reinforce(team, f);
      say(`${f.name}: ${f.wave} reinforcements for ${team === 0 ? "you" : "them"}`, toneFor(team));
    }
  }

  /**
   * Turan, once a second: the centre breaks off and runs; those facing it give chase; once they are well into its half
   * the wings ride up the edges and close behind them, and the centre turns round.
   */
  function crescent(team: number) {
    const t = turan[team];
    if (!t || t.step === 2 || finale) return;
    const mirror = team === 0 ? 1 : -1, foe = 1 - team;
    const own = (u: Enemy) => (team === 0 ? u.z - MID_Z : MID_Z - u.z); // metres back into this side's half
    let centreLeft = 0, followed = 0;
    for (const e of list) {
      if (!e.alive) continue;
      if (e.team === team) { if (plans.get(e)?.lane === 1) centreLeft++; }
      else if (own(e) > 15 && Math.abs(e.x) < LANE_X * 0.8) followed++;
    }
    if (t.step === 0 && (centreLeft <= 96 || clock >= 30)) {
      t.step = 1; t.since = clock;
      for (const [e, p] of plans) {
        if (!e.alive || p.lane === undefined) continue;
        if (e.team === team && p.lane === 1) { p.retreat = true; p.cover = null; p.flag = undefined; p.guard = false; p.way = [[e.x, sideZ(team, TURAN_BACK - Math.random() * 12)]]; }
        // theirs in front of it take the bait
        else if (e.team === foe && Math.abs(e.x) < LANE_X * 0.7 && clock >= p.go) { p.retreat = true; p.cover = null; p.flag = undefined; p.guard = false; p.way = [[e.x * 0.8, sideZ(team, 36 + Math.random() * 16)]]; }
      }
      say(`${whose(team)} centre is falling back`);
    } else if (t.step === 1 && ((followed >= 30 && clock - t.since >= 10) || clock - t.since >= 24)) {
      t.step = 2;
      let n = 0;
      for (const [e, p] of plans) {
        if (!e.alive || e.team !== team || p.lane === undefined) continue;
        p.go = 0; p.cover = null; p.squad = undefined; p.hold = false;
        if (p.lane === 1) { p.retreat = false; p.way = []; continue; } // turns on its pursuers
        p.retreat = true;
        p.way = wingRoute(p.lane - 1, n++ % 10, Math.floor(n / 20)).map(([x, u]): [number, number] => [x * mirror, sideZ(team, u)]);
      }
      say(`${whose(team)} crescent is closing!`, toneFor(team));
    }
  }


  const worth = (p?: Plan) => (!p ? 0 : p.spare ? 3 : p.reserve ? 2 : p.seat !== undefined && inside(GARRISON[p.seat]) ? 1 : 0);
  const inside = (g: (typeof GARRISON)[number]) => Math.abs(g.x) < 15 && g.l > 0 && g.l < 20;

  /** once a second: one waiting indoors sets off for a balcony place that has nobody (a spare first, then the reserve) */
  function refill(team: number) {
    // three at a time: the guns do not stand idle long
    for (let i = 0; i < 3; i++) takeGun(team);
  }
  function takeGun(team: number) {
    if (finale) return;
    const taken = new Set<number>();
    let next: [Enemy, Plan] | null = null;
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team) continue;
      if (p.seat !== undefined) taken.add(p.seat);
      if (yours?.team === team) taken.add(yours.seat);
      // a spare first, then the reserve, then anyone holding the ground floor
      if (p.post && !p.station && !p.climb && !e.y && worth(p) > worth(next?.[1])) next = [e, p];
    }
    const seat = GARRISON.findIndex((p, i) => onBalcony(p) && !taken.has(i));
    if (seat < 0 || !next) return;
    const [, plan] = next, to = GARRISON[seat], mirror = team === 0 ? 1 : -1, x = to.x * mirror, k = x < 0 ? -1 : 1;
    const at = (px: number, y: number, l: number): [number, number, number] => [px, y, sideZ(team, HQ_U + l)];
    plan.spare = false; plan.reserve = false; plan.seat = seat; plan.mg = false;
    plan.climb = [
      at(k * 7.5, 0, 5), at(k * 11.5, 0, 9.5), at(k * 11.5, HQ_FLOOR, 18), // to the stairs and up
      at(k * 14.3, HQ_FLOOR, 18.8), at(k * 14.3, HQ_FLOOR, 7.5), // back along the side of the upper floor
      ...(Math.abs(to.x) > 15 ? [at(k * 16.8, HQ_FLOOR, 7.5)] : [at(k * 9.5, HQ_FLOOR, 2), at(k * 9.5, HQ_FLOOR, -1)]),
      at(x, HQ_FLOOR, to.l),
    ];
  }

  /** walking the set way to a balcony: straight from point to point, up the stairs and through the doors */
  function climb(e: Enemy, plan: Plan, dt: number) {
    const [x, y, z] = plan.climb![0], dx = x - e.x, dy = y - (e.y ?? 0), dz = z - e.z, d = Math.hypot(dx, dy, dz);
    const k = Math.min(1, (e.speed * 0.8 * dt) / (d || 1));
    e.x += dx * k; e.z += dz * k; e.y = (e.y ?? 0) + dy * k;
    if (k === 1) plan.climb!.shift();
    if (!plan.climb!.length) {
      plan.climb = undefined;
      // up at the gun: it takes it over
      if (plan.seat !== undefined && !plan.sortie) plan.mg = GARRISON[plan.seat].mg;
      // (come up to find you on it: stands behind you)
      if (yours && yours.team === e.team && yours.seat === plan.seat) { stepBack(e, yours, 1.4); plan.mg = false; }
    }
  }

  /** the turns of the battle, once a second */
  function report(playerAlive: boolean) {
    while (cues.length && cues[0].at <= clock) say(cues.shift()!.text);
    crescent(0);
    crescent(1);
    refill(0);
    refill(1);
    sally(0);
    sally(1);
    emergency(0);
    emergency(1);
    // (what is newly out joins the defence)
    if (defending && !finale) for (const [e, p] of plans) if (e.alive && e.team === 0 && !p.post && !p.climb && !p.defender) { p.defender = true; p.drive = false; p.flag = undefined; p.squad = undefined; p.retreat = true; p.hold = true; p.way = [[((e.x % 30) + 30) % 60 - 30, sideZ(0, HQ_U - 16 - Math.random() * 5)]]; }
    if (!finale && clock >= DRIVE_AT) driveOn();
    const attackers = [[0, 0, 0], [0, 0, 0]], guns = [0, 0], inside = [false, false];
    for (const e of list) {
      const p = e.alive ? plans.get(e) : null;
      if (!p) continue;
      if (p.lane !== undefined) attackers[e.team][p.lane]++;
      if (p.mg) guns[e.team]++;
      if (inHQ(1 - e.team, e.x, e.z)) inside[e.team] = true;
    }
    for (const team of [0, 1]) {
      const good = toneFor(1 - team); // bad for `team`
      for (let lane = 0; lane < 3; lane++) {
        if (lanes[team][lane] < 20 || attackers[team][lane] > lanes[team][lane] * 0.25) continue;
        // (their left is your right)
        const side = ["left flank", "centre", "right flank"][team === 0 ? lane : 2 - lane];
        once(`lane${team}${lane}`, `${whose(team)} ${side} is breaking`, good);
      }
      if (!guns[team]) once(`guns${team}`, `${whose(team)} machine guns are silenced`, good);
      if (alive[team] + (team === 0 && playerAlive ? 1 : 0) <= SIDE / 2) once(`half${team}`, `${whose(team)} side is down to half`, good);
      if (inside[team]) once(`inside${team}`, team === 0 ? "Your soldiers are inside their headquarters" : "They are inside your headquarters!", toneFor(team));
    }
  }

  /** a soldier goes down: its pieces fly along the round */
  function die(e: Enemy, zone: "head" | "body", dirIn: THREE.Vector3, now: number) {
    e.alive = false; e.root.visible = false; e.flash.visible = false;
    alive[e.team]--;
    lastDeath = clock;
    fallen[e.team][e.x < -HALF_X / 3 ? 0 : e.x > HALF_X / 3 ? 2 : 1]++;
    if (e.team === 1) kills++;
    e.root.updateMatrixWorld(true);
    burst(Math.min(burstSeg, touch ? 160 : 300), now, (_k, out) => {
      out.set((Math.random() - 0.5) * 0.5, 0.1 + Math.random() * 1.6, (Math.random() - 0.5) * 0.25);
      e.root.localToWorld(out);
      return zone === "head" || Math.random() < 0.4 ? 1 : 0;
    }, (_s, out) => {
      out.copy(dirIn).multiplyScalar(2 + Math.random() * 4);
      out.x += (Math.random() - 0.5) * 3; out.y += 1 + Math.random() * 3; out.z += (Math.random() - 0.5) * 3;
    });
  }

  /** a soldier sees you only in front of it (about 140° across), or if you are right on top of it; come at it from the side or behind and it does not know you are there, until you fire or the fight is down to its last few */
  function sees(e: Enemy, eye: THREE.Vector3) {
    const dx = eye.x - e.x, dz = eye.z - e.z, d = Math.hypot(dx, dz) || 1;
    if (d < SENSE || e.heard > clock || Math.min(alive[0] + 1, alive[1]) <= LAST) return true;
    const a = e.root.rotation.y;
    return (dx * Math.sin(a) + dz * Math.cos(a)) / d > VIEW_COS;
  }

  /** (one up on a balcony aims and is aimed at over its rail) */
  const chest = (u: Enemy) => (u.y ?? 0) + (u.y ? 1.55 : 1.15);
  const clearTo = (e: Enemy, x: number, y: number, z: number) => wallBetween(e.x, (e.y ?? 0) + (e.y ? 1.5 : 1.2), e.z, x, y, z) === null;
  const near: Enemy[] = [], nearD: number[] = [];
  const LOOK = 6; // only the few nearest are checked for a clear line

  function pick(e: Enemy, eye: THREE.Vector3, playerAlive: boolean) {
    near.length = 0; nearD.length = 0;
    for (const u of list) {
      if (!u.alive || u.team === e.team) continue;
      const d = Math.hypot(u.x - e.x, u.z - e.z) * (0.65 + Math.random() * 0.7); // loosely the nearest: they do not all pick the same one
      if (near.length === LOOK && d >= nearD[LOOK - 1]) continue;
      let i = Math.min(near.length, LOOK - 1);
      for (; i > 0 && nearD[i - 1] > d; i--) { near[i] = near[i - 1]; nearD[i] = nearD[i - 1]; }
      near[i] = u; nearD[i] = d;
    }
    // the nearest in the open; failing that, the nearest at all
    let best: Enemy | null = near[0] ?? null, bd = (nearD[0] ?? Infinity) * 2.5, you = false;
    for (let i = 0; i < near.length; i++) {
      if (nearD[i] >= bd) break;
      if (clearTo(e, near[i].x, chest(near[i]), near[i].z)) { best = near[i]; bd = nearD[i]; break; }
    }
    if (e.team === 1 && playerAlive && sees(e, eye)) {
      let d = Math.hypot(eye.x - e.x, eye.z - e.z) * (0.85 + Math.random() * 0.3); // you are one soldier of your side like any other
      if (!clearTo(e, eye.x, eye.y - 0.18, eye.z)) d *= 2.5;
      if (d < bd) { bd = d; best = null; you = true; }
    }
    // nobody else left to shoot at: go and find you
    if (!best && playerAlive && e.team === 1) you = true;
    e.tgt = best; e.tp = you; e.reT = 1.2 + Math.random() * 1.6;
  }

  function fire(e: Enemy, now: number, eye: THREE.Vector3, hooks: Hooks, tx: number, tz: number) {
    lastShot = clock;
    const mounting = plans.get(e);
    muzzle.copy(mounting?.mg ? GUN_MUZZLE : MUZZLE).applyAxisAngle(yAxis, e.root.rotation.y).add(e.root.position);
    const dist = Math.hypot(tx - e.x, tz - e.z);
    // one chance for everyone, whoever fires and whoever is aimed at (you included): a few percent far off, climbing as it closes
    // (low far off and rising as it closes: a firefight of a couple of minutes, not seconds)
    // (a low wall just in front of a soldier covers half of it)
    const ty = e.tp ? 0 : e.tgt?.y ?? 0;
    const hidden = e.tp ? null : wallBetween(muzzle.x, muzzle.y, muzzle.z, tx, ty + 0.5, tz);
    const mg = !!plans.get(e)?.mg;
    const chance = Math.min(0.6, (0.004 + 0.12 * Math.exp(-dist / 12)) * HIT) * (mg ? MG_AIM : 1);
    const aimed = e.tp || !e.tgt ? undefined : plans.get(e.tgt);
    const running = !!aimed && dist > 10 && !!(aimed.drive || aimed.squad) && aimed.way.length > 0;
    // (one at its post in its own headquarters is behind sills and sandbags; one waiting to attack keeps its head down)
    const fort = !!aimed?.post && !!e.tgt && inHQ(e.tgt.team, e.tgt.x, e.tgt.z);
    const low = !!aimed?.squad && aimed.squad.state === "rally" && !aimed.way.length;
    const p = chance * (hidden !== null && hidden < 3 ? COVERED : 1) * (running ? RUNNING : fort ? FORTIFIED : low ? WAITING : 1);
    if (e.tp) { aimAt.copy(eye); aimAt.y -= 0.18; } else aimAt.set(tx, ty + (ty ? 1.55 : 1.15), tz);
    const hit = Math.random() < p;
    const dmg = WAR_DAMAGE * (Math.random() < HEADS ? 2 : 1);
    let close = false;
    if (!hit) {
      const off = (0.4 + Math.random() * 2.2) * (Math.random() < 0.5 ? -1 : 1);
      side.set(-(tz - e.z), 0, tx - e.x).normalize();
      aimAt.addScaledVector(side, off);
      aimAt.y += (Math.random() - 0.4) * 1.4;
      close = Math.abs(off) < 1.5;
    }
    dir.copy(aimAt).sub(muzzle);
    let len = dir.length();
    dir.divideScalar(len);
    const travel = len;
    let end = e.tp ? AIR : FLESH; // (no flash in your own face)
    if (!hit) {
      // a miss flies on until a wall or the ground stops it
      len += 30;
      const wall = blockRay(muzzle, dir, len), ground = dir.y < 0 ? muzzle.y / -dir.y : Infinity;
      end = (wall ?? Infinity) < len || ground < len ? SOLID : AIR;
      len = Math.min(len, wall ?? Infinity, ground);
    }
    // (like your own rifle, not every round is a tracer: about one in two; a machine gun's nearly all)
    if (Math.random() < (mg ? 0.85 : 0.55)) tracers.fire(muzzle, dir, len, COLORS[e.team], end, mg ? 1.3 : 1);
    if (e.tp) { if (hit || close) pending.push({ mg, team: e.team, at: now + travel / TRACER_SPEED, hit, dmg, you: true, from: e.root.position.clone(), dir: dir.clone(), tgt: null }); }
    else if (hit && e.tgt) pending.push({ mg, team: e.team, at: now + travel / TRACER_SPEED, hit, dmg, you: false, from: e.root.position.clone(), dir: dir.clone(), tgt: e.tgt });
    const far = Math.hypot(e.x - eye.x, e.z - eye.z);
    e.flash.position.copy(muzzle);
    e.flash.visible = far < FLASHED; e.flashT = 0.06; e.kick = 1;
    e.flash.scale.setScalar((0.45 + far * 0.012) * (mg ? 2.2 : 1));
    if (mg) e.flash.visible = far < FLASHED * 2.5;
    hooks.shot(far, e.team === 0);
  }

  /** room to stand at (x, z) on the ground */
  const roomAt = (x: number, z: number) => Math.abs(x) < ARENA_X && !COVER.some((b) => !b.slab && !b.y && Math.abs(x - b.x) < b.w / 2 + BODY && Math.abs(z - b.z) < b.d / 2 + BODY);

  /** a low wall nearby to fight from: a spot behind it, as seen from the target, that nobody else is on */
  function findCover(e: Enemy, plan: Plan, tx: number, tz: number, dist: number): Spot | null {
    let best: Spot | null = null, bd = 13;
    for (const b of COVER) {
      if (b.slab || b.y || b.h > 1.3 || b === plan.lastCover || Math.abs(b.x - e.x) > 20 || Math.abs(b.z - e.z) > 20) continue;
      const wide = b.w >= b.d;
      const x = wide ? b.x + (Math.random() - 0.5) * Math.max(0, b.w - 1) : b.x - Math.sign(tx - b.x) * (b.w / 2 + 0.7);
      const z = wide ? b.z - Math.sign(tz - b.z) * (b.d / 2 + 0.7) : b.z + (Math.random() - 0.5) * Math.max(0, b.d - 1);
      const d = Math.hypot(x - e.x, z - e.z), to = Math.hypot(tx - x, tz - z);
      if (d >= bd || to < 8 || to > dist + 5 || !roomAt(x, z)) continue;
      if ((grid.get(cellOf(x, z)) ?? []).some((u) => u !== e && Math.hypot(u.x - x, u.z - z) < 1.6)) continue;
      best = { x, z, box: b, until: clock + 4, there: false }; bd = d;
    }
    return best;
  }

  /** a direction with room in it, to walk off whatever has it caught */
  function wayOut(e: Enemy) {
    const from = Math.random() * Math.PI * 2;
    for (let i = 0; i < 8; i++) {
      const a = from + (i * Math.PI) / 4, x = Math.sin(a), z = Math.cos(a);
      if (roomAt(e.x + x, e.z + z) && roomAt(e.x + x * 2.5, e.z + z * 2.5)) return { x, z, t: 0.9 };
    }
    return { x: Math.sin(from), z: Math.cos(from), t: 0.9 };
  }

  function step(e: Enemy, dt: number, now: number, eye: THREE.Vector3, hooks: Hooks, playerAlive: boolean) {
    e.t += dt;
    e.reT -= dt;
    if (e.reT <= 0 || (!e.tp && e.tgt && !e.tgt.alive) || (e.tp && (!playerAlive || (!sees(e, eye) && alive[0] > 0)))) pick(e, eye, playerAlive);
    const has = e.tp || !!e.tgt;
    const tx = e.tp ? eye.x : e.tgt ? e.tgt.x : e.x;
    const tz = e.tp ? eye.z : e.tgt ? e.tgt.z : e.z - (e.team === 0 ? 1 : -1);
    let dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz) || 1;
    const plan = plans.get(e)!;
    // in at a door and still inside: no standing off, it goes for them room by room
    const indoors = !!plan.stormed && inHQ(1 - e.team, e.x, e.z);
    let moving = false;
    const wasX = e.x, wasZ = e.z;
    if (plan.climb) { climb(e, plan, dt); moving = true; }
    // out of the door: from here it fights in the open
    if (plan.sortie && !plan.climb) { plan.sortie = false; plan.post = false; }
    if (plan.retreat && !plan.way.length) plan.retreat = false;
    if (plan.station && !plan.post && !plan.way.length) { plan.post = true; plan.go = clock + STATION; }
    // at its flag: a few stay on as its guard, never standing still; the rest carry the attack on
    if (plan.flag !== undefined && !plan.way.length) {
      const at = plan.flag;
      if (!plan.guard) {
        let guards = 0;
        for (const [u, p] of plans) if (u.alive && u.team === e.team && p.guard && p.flag === at) guards++;
        if (guards < GUARDS) plan.guard = true; else plan.flag = undefined;
      }
      if (plan.guard) {
        const a = Math.random() * Math.PI * 2, rad = 3 + Math.random() * (FLAG_R - 5);
        plan.way = [[FLAGS[at].x + Math.sin(a) * rad, MID_Z + Math.cos(a) * rad]];
      }
    }
    if (!plan.post && clock >= plan.go) {
      if (plan.dodge) {
        const k = e.speed * 0.8 * dt;
        e.x += plan.dodge.x * k; e.z += plan.dodge.z * k; moving = true;
        if ((plan.dodge.t -= dt) <= 0) plan.dodge = undefined;
      } else if (has && dist < NEAR && !plan.blind && !plan.station && !plan.retreat && !plan.hold && !indoors && !plan.drive && plan.flag === undefined && !finale && !e.y && (plan.cover || clock >= (plan.coverIn ?? 0)) && (plan.cover ??= findCover(e, plan, tx, tz, dist) ?? (plan.coverIn = clock + 1.5, null))) {
        // to a low wall, a few rounds from behind it, then on: never settled there for long
        const c = plan.cover, gx = c.x - e.x, gz = c.z - e.z, g = Math.hypot(gx, gz);
        if (!c.there && g < 0.8) { c.there = true; c.until = clock + 2 + Math.random() * 2.5; }
        if (!c.there) { const k = Math.min(g, e.speed * 0.85 * dt); e.x += (gx / g) * k; e.z += (gz / g) * k; moving = true; }
        if (clock >= c.until) { plan.lastCover = c.box; plan.cover = null; plan.coverIn = clock + 3 + Math.random() * 4; }
      } else if (has && dist < NEAR && !plan.blind && !plan.station && !plan.guard && !plan.retreat && !plan.hold && !indoors && !plan.drive && !finale) {
        // in a fight: every few seconds a soldier picks its own way: on, back, to either side, or on a diagonal, or stands
        e.mvT -= dt;
        if (e.mvT <= 0) { e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = 1 + Math.random() * 2.5; }
        let [rho, tau] = MOVES[e.mv];
        // (the standoff tightens with time, so a long fight comes to a head instead of stalling)
        const off = Math.max(-1, Math.min(1, (dist - Math.max(10, e.stop - clock * 0.1)) / 18));
        rho = rho * 0.6 + off * 0.9;
        if (dist < 8) rho = Math.min(rho, -0.6);
        const m = Math.hypot(rho, tau);
        if (m > 1) { rho /= m; tau /= m; }
        const ux = dx / dist, uz = dz / dist, sp = e.speed * 0.7;
        e.x += (ux * rho - uz * tau) * sp * dt;
        e.z += (uz * rho + ux * tau) * sp * dt;
        moving = Math.hypot(rho, tau) > 0.15;
      } else {
        // advancing: down its lane while that lasts, then (or with a wall in the way) by whatever way leads to them
        const way = plan.way[0];
        let ax = 0, az = 0;
        if (way && (plan.station || plan.guard || plan.retreat || plan.drive || !(plan.blind && dist < NEAR))) {
          const gx = way[0] - e.x, gz = way[1] - e.z, g = Math.hypot(gx, gz);
          if (g < 2.5) plan.way.shift();
          else { ax = gx / g; az = gz / g; }
        } else if (!plan.hold && !((finale || indoors) && has && dist < HUNT_CLOSE && !plan.blind) && flows[e.team].step(e.x, e.z, heading)) { ax = heading.x; az = heading.z; }
        // nowhere left to walk to: keep shifting about rather than stand
        if (!ax && !az && !way) {
          e.mvT -= dt;
          if (e.mvT <= 0) { e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = 1 + Math.random() * 2; }
          const [rho, tau] = MOVES[e.mv], ux = dx / dist, uz = dz / dist;
          ax = (ux * rho - uz * tau) * 0.7; az = (uz * rho + ux * tau) * 0.7;
        }
        if (ax || az) { const k = e.speed * 0.8 * (finale ? HUNT_PACE : plan.rush ? RUSH_PACE : 1) * dt; e.x += ax * k; e.z += az * k; moving = true; }
      }
    }
    // keep apart from each other and from you
    if (!plan.post) {
      const cx = Math.floor(e.x / CELL), cz = Math.floor(e.z / CELL);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const cell = grid.get((cx + i) * 4096 + cz + j);
        if (!cell) continue;
        for (const u of cell) {
          if (u === e || !u.alive) continue;
          const ax = e.x - u.x, az = e.z - u.z, d2 = ax * ax + az * az;
          if (d2 < APART * APART && d2 > 1e-6) { const d = Math.sqrt(d2), k = ((APART - d) / d) * Math.min(1, dt * 5); e.x += ax * k * 0.5; e.z += az * k * 0.5; }
        }
      }
    }
    const ex = e.x - eye.x, ez = e.z - eye.z, ed = Math.hypot(ex, ez) || 1;
    if (playerAlive && ed < KEEP_OFF_YOU && !plan.post) { e.x = eye.x + (ex / ed) * KEEP_OFF_YOU; e.z = eye.z + (ez / ed) * KEEP_OFF_YOU; }
    if (!plan.post) {
      const wantX = e.x - wasX, wantZ = e.z - wasZ;
      pushOut(e, wasX, wasZ, BODY, e.speed * 0.8 * dt, e.y);
      // walking into something and getting nowhere: step off to one side
      if (moving && (e.x - wasX) * wantX + (e.z - wasZ) * wantZ < (wantX * wantX + wantZ * wantZ) * 0.2) {
        plan.stuck = (plan.stuck ?? 0) + dt;
        if (plan.stuck > (plan.station ? 3 : 0.8)) { plan.stuck = 0; plan.way.shift(); }
      } else plan.stuck = 0;
      e.x = Math.max(-ARENA_X, Math.min(ARENA_X, e.x));
      e.y = floorAt(e.x, e.z, e.y ?? 0);
      // meant to walk several metres yet is still about where it was: caught, so step off another way
      const mark = (plan.mark ??= { x: e.x, z: e.z, walked: 0 });
      if (moving) mark.walked += e.speed * 0.7 * dt;
      if (mark.walked > 7) {
        if (Math.hypot(e.x - mark.x, e.z - mark.z) < 1.5) { plan.dodge = wayOut(e); plan.cover = null; plan.coverIn = clock + 3; }
        mark.x = e.x; mark.z = e.z; mark.walked = 0;
      }
    }
    dx = tx - e.x; dz = tz - e.z; dist = Math.hypot(dx, dz) || 1;
    const reach = plan.post && !plan.rear ? HQ_REACH : REACH;
    if (plan.mg && plan.seat !== undefined) { const g = mounted[e.team].get(plan.seat); if (g) g.gun.rotation.y = e.root.rotation.y; }
    e.dist = Math.hypot(e.x - eye.x, e.z - eye.z);

    const stride = e.t * e.speed * 1.9;
    const swing = moving ? Math.sin(stride) * 0.8 : Math.sin(e.t * 1.7) * 0.06;
    e.legL.rotation.x = swing; e.legR.rotation.x = -swing;
    e.root.position.set(e.x, (e.y ?? 0) + (moving ? Math.abs(Math.cos(stride)) * 0.06 : 0), e.z);
    // faces what it shoots at when that is near enough to matter, else the way it walks
    if (has && dist < reach) e.root.rotation.y = Math.atan2(tx - e.x, tz - e.z);
    else if (moving) e.root.rotation.y = Math.atan2(e.x - wasX, e.z - wasZ);
    e.torso.rotation.z = moving ? Math.sin(stride) * 0.05 : 0;
    e.kick *= Math.exp(-dt * 16);
    e.aimG.rotation.x = -e.kick * 0.1 + 0.9 * Math.min(1, e.reload * 6);
    e.aimG.position.z = 0.12 - e.kick * 0.05;
    // (posing is the heaviest work: far soldiers are posed every second or fourth frame)
    const every = e.dist < NEAR_POSE ? 1 : e.dist < FAR_POSE ? 2 : 4;
    if ((frame + e.root.id) % every === 0) e.root.updateMatrixWorld(true);

    const rate = RATE * (plan.post && besieged[e.team] ? ALARM : 1);
    e.fireIn -= dt;
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { e.reload = 0; e.mag = plan.mg ? MG_MAG : FOE_MAG; e.fireIn = 0.25 + Math.random() * 0.5; } }
    else if (e.fireIn <= 0 && has && dist < reach && !clearTo(e, tx, e.tp ? eye.y - 0.18 : chest(e.tgt!), tz)) {
      // a wall in the way: hold fire, look for someone else and move on
      plan.blind = true;
      e.fireIn = 0.35 + Math.random() * 0.3; e.reT = Math.min(e.reT, 0.6);
      e.mv = Math.random() < 0.5 ? 2 : 3; e.mvT = 1.2;
    } else if (e.fireIn <= 0 && has && dist < reach) {
      plan.blind = false;
      // (from the headquarters they rain them down far oftener)
      const holding = plan.post && besieged[e.team], next = holding ? defNadeIn : nadeIn;
      if (clock >= next[e.team] && dist > NADE_NEAR && dist < NADE_FAR && !plan.mg && Math.random() < (holding ? 0.3 : 0.12)) {
        next[e.team] = clock + (holding ? DEF_NADE_EVERY : NADE_EVERY) * (0.6 + Math.random() * 0.8);
        lobAt(e, tx + (Math.random() - 0.5) * 4, e.tp ? Math.max(0, eye.y - 1.6) : e.tgt?.y ?? 0, tz + (Math.random() - 0.5) * 4);
        e.kick = 1;
      }
      fire(e, now, eye, hooks, tx, tz);
      e.burstLeft -= 1;
      if ((limited || plan.mg) && --e.mag <= 0) { e.reload = (FOE_RELOAD + Math.random() * 0.9) / rate; e.burstLeft = 0; }
      else if (e.burstLeft > 0) e.fireIn = plan.mg ? 0.07 : (0.08 + Math.random() * 0.05) / rate;
      else if (plan.mg) { e.burstLeft = 14 + Math.floor(Math.random() * 14); e.fireIn = (0.25 + Math.random() * 0.5) / rate; }
      else { e.burstLeft = 2 + Math.floor(Math.random() * 3); e.fireIn = (0.55 + Math.random() * 1.2) / rate; }
    }
    if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) e.flash.visible = false; }
  }

  /** an emptied headquarters with the other side standing in it, long enough, wins */
  function holding(dt: number, eye: THREE.Vector3, playerAlive: boolean) {
    for (const team of [0, 1]) {
      let own = false, other = team === 0 && playerAlive && inHQ(1, eye.x, eye.z);
      for (const e of list) {
        if (!e.alive || !inHQ(1 - team, e.x, e.z)) continue;
        if (e.team === team) other = true; else own = true;
      }
      // (you, defending, count too)
      if (team === 1 && playerAlive && inHQ(0, eye.x, eye.z)) own = true;
      held[team] = other && !own ? held[team] + dt : 0;
      if (held[team] >= HOLD && winner === null) winner = team as 0 | 1;
    }
  }

  const reset = () => {
    pending.length = 0;
    siege.clear(); siegeIn = 0; waveIn = 0; sortieIn[0] = sortieIn[1] = 0; besieged[0] = besieged[1] = false; waved[0] = waved[1] = 0; rescued[0] = rescued[1] = false; extra[0] = extra[1] = 0; defending = false;
    plans.clear(); grid.clear(); held[0] = held[1] = 0; winner = null; finale = false; lastShot = 0; lastDeath = 0;
    called[0] = called[1] = false;
    newsIn = 0; feed = []; cues = []; said.clear();
    for (const a of [brought, mgKills, ...fallen]) a.fill(0);
    for (const [i, f] of flags.entries()) { f.holder = null; f.sway = 0; f.gain = 0; f.held = [0, 0]; poles[i].mat.color.setHex(0xe8e6e1); }
    for (const e of list) { e.alive = false; e.root.visible = false; e.flash.visible = false; e.tgt = null; }
    tracers.clear();
    yours = null;
    for (const side of mounted) for (const g of side.values()) g.gun.rotation.set(0, g.rest, 0);
    nades.clear(); nadeIn[0] = nadeIn[1] = defNadeIn[0] = defNadeIn[1] = 0;
  };

  return {
    begin(s, limitedAmmo = false) {
      cfg = s; limited = limitedAmmo;
      spawned[0] = spawned[1] = alive[0] = alive[1] = 0; kills = 0;
      clock = 0;
      ensure(CAPACITY);
      reset();
      layField();
      layNav();
      flowIn = 0;
      walls.build();
      walls.group.visible = true;
      guns.visible = true;
      for (const p of poles) p.group.visible = true;
      const chosen = FORMATIONS.find((f) => f.id === s.formation) ?? FORMATIONS[0];
      deploy(0, chosen, !s.watch);
      deploy(1, FORMATIONS[Math.floor(Math.random() * FORMATIONS.length)], false);
      cues.sort((a, b) => a.at - b.at);
      for (const e of list) if (e.alive) e.root.updateMatrixWorld(true);
      crowd.draw(list);
    },
    blockRay,
    clear() { walls.group.visible = false; guns.visible = false; for (const p of poles) p.group.visible = false; reset(); crowd.draw(list); },
    take(eye) {
      let best: Enemy | null = null, bd = Infinity;
      // the living soldier of yours nearest to where you look from, whatever its post
      for (const e of mine) { const d = e.alive ? Math.hypot(e.x - eye.x, e.z - eye.z) : Infinity; if (d < bd) { bd = d; best = e; } }
      if (!best) return null;
      best.alive = false; best.root.visible = false; best.flash.visible = false;
      alive[0]--;
      return { x: best.x, z: best.z, y: best.y ?? 0, hp: best.hp };
    },
    leave(x, z, hp, y = 0) {
      const foeHQ = sideZ(1, HQ_U + 9);
      // (left up on an upper floor, it stays there)
      spawnOne(0, x, z, y, { post: y > 0.5, go: 0, way: [[x, sideZ(1, REAR_U - 6)], [0, sideZ(1, HQ_U - 8)], [0, foeHQ]] });
      const e = mine.find((u) => u.alive && u.x === x && u.z === z);
      if (e) e.hp = hp;
    },
    winner: () => winner,
    alert(eye) {
      for (const e of theirs) {
        if (!e.alive || Math.hypot(eye.x - e.x, eye.z - e.z) > HEAR) continue;
        if (e.heard <= clock) e.reT = Math.min(e.reT, 0.2 + Math.random() * 0.6); // it takes a moment to turn on you
        e.heard = clock + 4;
      }
    },
    command,
    man,
    gunNear(x, y, z) {
      if (Math.abs(y - HQ_FLOOR) > 0.6) return null;
      let best: Mount | null = null, bd = 1.9;
      for (const team of [0, 1]) for (const [seat, g] of mounted[team]) {
        const d = Math.hypot(g.gun.position.x - x, g.gun.position.z - z);
        if (d < bd) { bd = d; best = { team, seat, x: g.gun.position.x, z: g.gun.position.z, rest: g.rest }; }
      }
      return best;
    },
    aimGun(heading, pitch) {
      if (yours) mounted[yours.team].get(yours.seat)?.gun.rotation.set(-pitch, heading, 0);
    },
    lob(eye, dir) {
      from.copy(eye).addScaledVector(dir, 0.6);
      vel.copy(dir).multiplyScalar(20);
      vel.y += 3.5;
      nades.throw(from, vel, 1.9, 0, true);
    },
    update(dt, now, eye, hooks, _moving: number | undefined, playerAlive = true) {
      clock += dt;
      hear = hooks; nowAt = now; youAlive = playerAlive; youEye.copy(eye);
      frame++;
      grid.clear();
      for (const e of list) if (e.alive) { const k = cellOf(e.x, e.z); const c = grid.get(k); if (c) c.push(e); else grid.set(k, [e]); }
      if ((flowIn -= dt) <= 0) { flowIn = 1.5; chart(eye, playerAlive); }
      for (const e of list) if (e.alive) step(e, dt, now, eye, hooks, playerAlive);
      if (!finale) holding(dt, eye, playerAlive);
      release();
      lastStand();
      if (finale) flushOut();
      if (!finale && clock >= waveIn) { waveIn = clock + WAVE_EVERY; if (clock > 1) { surge(0); surge(1); } }
      if ((siegeIn -= dt) <= 0) { siegeIn = 0.4; siege.update(plans, clock, (team) => held[team] > 0 || (finale && alive[1 - team] <= LAST_FEW)); }
      banners(dt, eye, playerAlive);
      if ((newsIn -= dt) <= 0) { newsIn = 1; report(playerAlive); }
      if (clock > TIME_LIMIT && winner === null) winner = alive[0] + (playerAlive ? 1 : 0) >= alive[1] ? 0 : 1;
      crowd.draw(list);
      tracers.update(dt, eye);
      nades.update(dt);
      for (let i = pending.length - 1; i >= 0; i--) {
        if (!pending[i] || pending[i].at > now) continue;
        const [p] = pending.splice(i, 1);
        if (p.you) { if (p.hit) hooks.hurt(p.dmg, p.from); else hooks.whiz(); }
        else if (p.tgt && p.tgt.alive) { p.tgt.hp -= p.dmg; if (p.tgt.hp <= 0) { if (p.mg) mgKills[p.team]++; die(p.tgt, "body", p.dir, now); } }
      }
    },
    live: () => theirs.filter((e) => e.alive).flatMap((e) => e.hits),
    damage(e, zone, dirIn, now) {
      // your round does what anyone's does: DAMAGE, twice that to the head
      e.hp -= zone === "head" ? WAR_DAMAGE * 2 : WAR_DAMAGE;
      if (e.hp > 0) return false;
      die(e, zone, dirIn, now);
      return true;
    },
    left: () => alive[1],
    onField: () => alive[0] + alive[1],
    kills: () => kills,
    total: () => SIDE + brought[1] + waved[1] + extra[1],
    mates: () => alive[0],
    matesOf: () => SIDE + brought[0] + waved[0] + extra[0] - (cfg.watch ? 0 : 1),
    news() { const out = feed; feed = []; return out; },
    report: () => ({ formation: [...names], held: flags.map((f) => [Math.round(f.held[0]), Math.round(f.held[1])]), reinforcements: [brought[0], brought[1]], guns: [mgKills[0], mgKills[1]], fallen: [[...fallen[0]], [...fallen[1]]] }),
    minimap(ctx, w, h, x, z, dx, dz) {
      // your side at the bottom
      const px = (v: number) => ((v + HALF_X) / (HALF_X * 2)) * w, py = (v: number) => ((v - (MID_Z - BACK_U)) / (BACK_U * 2)) * h, unit = w / (HALF_X * 2);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(232,230,225,0.45)";
      ctx.lineWidth = 1;
      for (const t of [0, 1]) ctx.strokeRect(px(-15), py(sideZ(t, t === 0 ? HQ_U : HQ_U + 20)), 30 * unit, 20 * unit);
      for (const f of flags) {
        ctx.beginPath();
        ctx.arc(px(f.x), py(MID_Z), FLAG_R * unit, 0, Math.PI * 2);
        ctx.strokeStyle = f.holder === null ? "#e8e6e1" : f.holder === 0 ? "#8fd0ff" : "#ff3a2a";
        ctx.stroke();
      }
      const dot = Math.max(2, w / 60);
      for (const team of [0, 1]) {
        ctx.fillStyle = team === 0 ? "#8fd0ff" : "#ff3a2a";
        for (const e of team === 0 ? mine : theirs) if (e.alive) ctx.fillRect(px(e.x) - dot / 2, py(e.z) - dot / 2, dot, dot);
      }
      // you: an arrow the way you face
      const len = Math.hypot(dx, dz) || 1, fx = dx / len, fz = dz / len, s = w / 18;
      ctx.fillStyle = "#ff4d00";
      ctx.beginPath();
      ctx.moveTo(px(x) + fx * s, py(z) + fz * s);
      ctx.lineTo(px(x) - fx * s * 0.6 - fz * s * 0.6, py(z) - fz * s * 0.6 + fx * s * 0.6);
      ctx.lineTo(px(x) - fx * s * 0.6 + fz * s * 0.6, py(z) - fz * s * 0.6 - fx * s * 0.6);
      ctx.fill();
    },
    dispose() {
      for (const e of list) scene.remove(e.flash);
      crowd.dispose();
      walls.dispose();
      scene.remove(guns);
      gunGeo.dispose(); gunEdge.dispose();
      for (const p of poles) { scene.remove(p.group); p.mat.dispose(); }
      flagGeos.forEach((g) => g.dispose());
      tracers.dispose();
      nades.dispose();
      kit.dispose();
    },
  };
}
