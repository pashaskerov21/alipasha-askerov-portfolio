import * as THREE from "three";
import { createKit, WAR_HP, type BattleSetup, type Burst, type Enemy, type Fight, type Hooks, type News, type Report } from "./battle";
import { COVER, HALF_X, HQ_FLOOR, HQ_U, MID_Z, REAR_U, REAR_X, createCover, floorAt, inHQ, layField, pushOut, rayBoxes, sideZ, BACK_U, START_U } from "./cover";
import { createFlow, layNav } from "./nav";
import { AIR, createTracers, FLESH, SOLID } from "./fx";
import { attackerRoute, attackerSpots, LANE_X, TURAN_BACK, wingRoute, FORMATIONS, GARRISON, RESERVE, SPARES, SIDE, type Formation } from "./formations";

/**
 * Headquarters battle: ${SIDE} a side on a mirrored field. Each side has a garrison in and around its headquarters, a rear
 * line behind low walls, and attackers laid out in one of the FORMATIONS (yours is your pick, theirs a random one).
 * Win by clearing their headquarters and holding it, or by dropping them all. Everyone is alike: WAR_HP of health,
 * WAR_DAMAGE a round (twice that to the head), one aim.
 */

const TRACER_SPEED = 520;
const COLORS = [0x8fd0ff, 0xff3a2a]; // your side's rounds, and theirs
/** a sniper: far heavier rounds, one at a time, accurate at any range */
const SNIPER_DAMAGE = 50, SNIPER_REACH = 130, SNIPER_HIT = 0.45, SNIPER_HIT_YOU = 0.3;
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
/** the final hunt: with a side this thin, or nobody falling this long (s), everyone drops its post and goes for them */
const HUNT_LEFT = 40, HUNT_LULL = 20, HUNT_PACE = 1.3, HUNT_CLOSE = 6;
const HIT = 6; // scales every soldier's chance to hit, both sides alike: higher makes a shorter battle
const COVERED = 0.5; // what is left of the chance to hit a soldier standing just behind a low wall
const BODY = 0.4; // a soldier's own radius against the walls (m)
const HEADS = 0.15; // the share of landed rounds that find the head
const HEAR = 45; // they hear your rifle this far off (m)
const LAST = 5; // with this few left on a side, everyone sees all round
/** the flag in the middle: its reach (m), how long to take it (s), and what holding it brings */
const FLAG_R = 14, CAPTURE = 6, EVERY = 30, GUARDS = 4, REINFORCE_MAX = 120;
/** the three flags on the middle line, left to right as you see them: where, what each wave brings, and what it is called */
const FLAGS = [{ x: -48, wave: 15, name: "Left flag" }, { x: 0, wave: 30, name: "Centre" }, { x: 48, wave: 15, name: "Right flag" }];
const CAPACITY = SIDE + REINFORCE_MAX;
/** the ways a soldier moves, as [toward the target, across it (+ to its right)]; the sideways ones come up twice */
const MOVES: [number, number][] = [[1, 0], [-0.8, 0], [0, -1], [0, 1], [0, -1], [0, 1], [0.7, -0.7], [0.7, 0.7], [-0.6, -0.7], [-0.6, 0.7], [0, 0]];
const VIEW_COS = Math.cos(1.22); // half of a ~140° field of view
const SENSE = 5; // closer than this (m), it notices you whichever way it faces
const RATE = 1.1; // how soon everyone fires again: one rate for both sides
const APART = 2.6; // soldiers keep this far from each other (m)
const CELL = APART; // the grid that finds neighbours
const REACH = 90; // fires at targets no farther than this (m)
const MUZZLE = new THREE.Vector3(0.06, 1.2, 1.0);

type Shot = { sniper: boolean; team: number; at: number; hit: boolean; dmg: number; you: boolean; from: THREE.Vector3; dir: THREE.Vector3; tgt: Enemy | null };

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
  const tracers = createTracers(scene, touch ? 160 : 320, TRACER_SPEED);
  const pending: Shot[] = [];
  /** where each of yours and theirs is headed, and when it sets off */
  type Spot = { x: number; z: number; box: object; until: number; there: boolean };
type Plan = { /** its place in GARRISON */ seat?: number; /** waiting indoors to replace a balcony */ spare?: boolean; /** on the way up to that place: the points left (x, height, z) */ climb?: [number, number, number][]; /** an attacker of the front rank */ front?: boolean; /** Turan: falling back, chasing, or riding round: it walks its way and does not stop to skirmish */ retreat?: boolean; /** the flag it is making for, or (as a guard) walking about */ flag?: number; guard?: boolean; sniper?: boolean; /** an attacker's lane, as its own side sees it */ lane?: number; cover?: Spot | null; coverIn?: number; lastCover?: object; /** getting itself unstuck */ dodge?: { x: number; z: number; t: number }; mark?: { x: number; z: number; walked: number }; post: boolean; go: number; way: [number, number][]; rear?: boolean; reserve?: boolean; /** on its way to the rear walls */ station?: boolean; /** its target is behind a wall */ blind?: boolean; /** how long it has been walking into something */ stuck?: number };
  const flows = [createFlow(), createFlow()]; // each side's way to the other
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
  const brought = [0, 0], sniperKills = [0, 0];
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
    for (const [i, p] of GARRISON.entries()) spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), p.up ? HQ_FLOOR : 0, { ...stay(), sniper: p.sniper, seat: i });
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
        else if (p.rank === 0) spawnOne(team, x, z, 0, { post: false, go, lane: p.lane, flag: team === 0 ? p.lane : 2 - p.lane, way: [[((p.lane - 1) * LANE_X + (p.col - 4.5) * 2.4) * mirror, sideZ(team, 4)]] });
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
        else if (p.reserve && !p.station && called[team]) {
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
    for (const e of list) {
      const p = e.alive ? plans.get(e) : null;
      if (!p) continue;
      // one up on a balcony comes down inside, and out by the door with the rest
      if (e.y) { e.y = 0; e.x = Math.max(-5, Math.min(5, e.x * 0.35)); e.z = sideZ(e.team, HQ_U + 2.5); }
      p.post = false; p.station = false; p.go = 0; p.blind = false; p.way = []; p.cover = null; p.flag = undefined; p.guard = false; p.retreat = false; p.climb = undefined;
    }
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
    if (t.step === 0 && (centreLeft <= 72 || clock >= 30)) {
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
        p.go = 0; p.cover = null;
        if (p.lane === 1) { p.retreat = false; p.way = []; continue; } // turns on its pursuers
        p.retreat = true;
        p.way = wingRoute(p.lane - 1, n++ % 10, Math.floor(n / 20)).map(([x, u]): [number, number] => [x * mirror, sideZ(team, u)]);
      }
      say(`${whose(team)} crescent is closing!`, toneFor(team));
    }
  }

  /** the balcony places (front and sides) as against the upstairs rooms */
  const onBalcony = (p: (typeof GARRISON)[number]) => !!p.up && (p.l < 0 || Math.abs(p.x) > 15);

  /** once a second: one waiting indoors sets off for a balcony place that has nobody (a spare first, then the reserve) */
  function refill(team: number) {
    if (finale) return;
    const taken = new Set<number>();
    let next: [Enemy, Plan] | null = null;
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team) continue;
      if (p.seat !== undefined) taken.add(p.seat);
      if (p.post && !p.station && (p.spare || (p.reserve && !next?.[1].spare))) next = [e, p];
    }
    const seat = GARRISON.findIndex((p, i) => onBalcony(p) && !taken.has(i));
    if (seat < 0 || !next) return;
    const [, plan] = next, to = GARRISON[seat], mirror = team === 0 ? 1 : -1, x = to.x * mirror, k = x < 0 ? -1 : 1;
    const at = (px: number, y: number, l: number): [number, number, number] => [px, y, sideZ(team, HQ_U + l)];
    plan.spare = false; plan.reserve = false; plan.seat = seat; plan.sniper = to.sniper;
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
    if (!plan.climb!.length) plan.climb = undefined;
  }

  /** the turns of the battle, once a second */
  function report(playerAlive: boolean) {
    while (cues.length && cues[0].at <= clock) say(cues.shift()!.text);
    crescent(0);
    crescent(1);
    refill(0);
    refill(1);
    const attackers = [[0, 0, 0], [0, 0, 0]], snipers = [0, 0], inside = [false, false];
    for (const e of list) {
      const p = e.alive ? plans.get(e) : null;
      if (!p) continue;
      if (p.lane !== undefined) attackers[e.team][p.lane]++;
      if (p.sniper) snipers[e.team]++;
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
      if (!snipers[team]) once(`snipers${team}`, `${whose(team)} snipers are down`, good);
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
    muzzle.copy(MUZZLE).applyAxisAngle(yAxis, e.root.rotation.y).add(e.root.position);
    const dist = Math.hypot(tx - e.x, tz - e.z);
    // one chance for everyone, whoever fires and whoever is aimed at (you included): a few percent far off, climbing as it closes
    // (low far off and rising as it closes: a firefight of a couple of minutes, not seconds)
    // (a low wall just in front of a soldier covers half of it)
    const ty = e.tp ? 0 : e.tgt?.y ?? 0;
    const hidden = e.tp ? null : wallBetween(muzzle.x, muzzle.y, muzzle.z, tx, ty + 0.5, tz);
    const sniper = !!plans.get(e)?.sniper;
    const chance = sniper ? (e.tp ? SNIPER_HIT_YOU : SNIPER_HIT) : Math.min(0.6, (0.004 + 0.12 * Math.exp(-dist / 12)) * HIT);
    const p = chance * (hidden !== null && hidden < 3 ? COVERED : 1);
    if (e.tp) { aimAt.copy(eye); aimAt.y -= 0.18; } else aimAt.set(tx, ty + (ty ? 1.55 : 1.15), tz);
    const hit = Math.random() < p;
    const dmg = (sniper ? SNIPER_DAMAGE : WAR_DAMAGE) * (Math.random() < HEADS ? 2 : 1);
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
    // (like your own rifle, not every round is a tracer: about one in two, a sniper's always)
    if (sniper || Math.random() < 0.55) tracers.fire(muzzle, dir, len, COLORS[e.team], end, sniper ? 1.7 : 1);
    if (e.tp) { if (hit || close) pending.push({ sniper, team: e.team, at: now + travel / TRACER_SPEED, hit, dmg, you: true, from: e.root.position.clone(), dir: dir.clone(), tgt: null }); }
    else if (hit && e.tgt) pending.push({ sniper, team: e.team, at: now + travel / TRACER_SPEED, hit, dmg, you: false, from: e.root.position.clone(), dir: dir.clone(), tgt: e.tgt });
    const far = Math.hypot(e.x - eye.x, e.z - eye.z);
    e.flash.position.copy(muzzle);
    e.flash.visible = far < FLASHED; e.flashT = 0.06; e.kick = 1;
    e.flash.scale.setScalar(0.45 + far * 0.012);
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
    let moving = false;
    const wasX = e.x, wasZ = e.z;
    if (plan.climb) { climb(e, plan, dt); moving = true; }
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
      } else if (has && dist < NEAR && !plan.blind && !plan.station && !plan.retreat && plan.flag === undefined && !finale && !e.y && (plan.cover || clock >= (plan.coverIn ?? 0)) && (plan.cover ??= findCover(e, plan, tx, tz, dist) ?? (plan.coverIn = clock + 1.5, null))) {
        // to a low wall, a few rounds from behind it, then on: never settled there for long
        const c = plan.cover, gx = c.x - e.x, gz = c.z - e.z, g = Math.hypot(gx, gz);
        if (!c.there && g < 0.8) { c.there = true; c.until = clock + 2 + Math.random() * 2.5; }
        if (!c.there) { const k = Math.min(g, e.speed * 0.85 * dt); e.x += (gx / g) * k; e.z += (gz / g) * k; moving = true; }
        if (clock >= c.until) { plan.lastCover = c.box; plan.cover = null; plan.coverIn = clock + 3 + Math.random() * 4; }
      } else if (has && dist < NEAR && !plan.blind && !plan.station && !plan.guard && !plan.retreat && !finale) {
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
        if (way && (plan.station || plan.guard || plan.retreat || !(plan.blind && dist < NEAR))) {
          const gx = way[0] - e.x, gz = way[1] - e.z, g = Math.hypot(gx, gz);
          if (g < 2.5) plan.way.shift();
          else { ax = gx / g; az = gz / g; }
        } else if (!(finale && has && dist < HUNT_CLOSE && !plan.blind) && flows[e.team].step(e.x, e.z, heading)) { ax = heading.x; az = heading.z; }
        // nowhere left to walk to: keep shifting about rather than stand
        if (!ax && !az && !way) {
          e.mvT -= dt;
          if (e.mvT <= 0) { e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = 1 + Math.random() * 2; }
          const [rho, tau] = MOVES[e.mv], ux = dx / dist, uz = dz / dist;
          ax = (ux * rho - uz * tau) * 0.7; az = (uz * rho + ux * tau) * 0.7;
        }
        if (ax || az) { const k = e.speed * 0.8 * (finale ? HUNT_PACE : 1) * dt; e.x += ax * k; e.z += az * k; moving = true; }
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
    const reach = plan.sniper ? SNIPER_REACH : REACH;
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

    const rate = RATE;
    e.fireIn -= dt;
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { e.reload = 0; e.mag = FOE_MAG; e.fireIn = 0.25 + Math.random() * 0.5; } }
    else if (e.fireIn <= 0 && has && dist < reach && !clearTo(e, tx, e.tp ? eye.y - 0.18 : chest(e.tgt!), tz)) {
      // a wall in the way: hold fire, look for someone else and move on
      plan.blind = true;
      e.fireIn = 0.35 + Math.random() * 0.3; e.reT = Math.min(e.reT, 0.6);
      e.mv = Math.random() < 0.5 ? 2 : 3; e.mvT = 1.2;
    } else if (e.fireIn <= 0 && has && dist < reach) {
      plan.blind = false;
      fire(e, now, eye, hooks, tx, tz);
      e.burstLeft -= 1;
      if (limited && --e.mag <= 0) { e.reload = (FOE_RELOAD + Math.random() * 0.9) / rate; e.burstLeft = 0; }
      else if (plan.sniper) { e.burstLeft = 0; e.fireIn = 2.6 + Math.random() * 1.6; } // one aimed round at a time
      else if (e.burstLeft > 0) e.fireIn = (0.08 + Math.random() * 0.05) / rate;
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
    plans.clear(); grid.clear(); held[0] = held[1] = 0; winner = null; finale = false; lastShot = 0; lastDeath = 0;
    called[0] = called[1] = false;
    newsIn = 0; feed = []; cues = []; said.clear();
    for (const a of [brought, sniperKills, ...fallen]) a.fill(0);
    for (const [i, f] of flags.entries()) { f.holder = null; f.sway = 0; f.gain = 0; f.held = [0, 0]; poles[i].mat.color.setHex(0xe8e6e1); }
    for (const e of list) { e.alive = false; e.root.visible = false; e.flash.visible = false; e.tgt = null; }
    tracers.clear();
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
      for (const p of poles) p.group.visible = true;
      const chosen = FORMATIONS.find((f) => f.id === s.formation) ?? FORMATIONS[0];
      deploy(0, chosen, !s.watch);
      deploy(1, FORMATIONS[Math.floor(Math.random() * FORMATIONS.length)], false);
      cues.sort((a, b) => a.at - b.at);
      for (const e of list) if (e.alive) e.root.updateMatrixWorld(true);
      crowd.draw(list);
    },
    blockRay,
    clear() { walls.group.visible = false; for (const p of poles) p.group.visible = false; reset(); crowd.draw(list); },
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
    update(dt, now, eye, hooks, _moving: number | undefined, playerAlive = true) {
      clock += dt;
      frame++;
      grid.clear();
      for (const e of list) if (e.alive) { const k = cellOf(e.x, e.z); const c = grid.get(k); if (c) c.push(e); else grid.set(k, [e]); }
      if ((flowIn -= dt) <= 0) { flowIn = 1.5; chart(eye, playerAlive); }
      for (const e of list) if (e.alive) step(e, dt, now, eye, hooks, playerAlive);
      if (!finale) holding(dt, eye, playerAlive);
      release();
      lastStand();
      banners(dt, eye, playerAlive);
      if ((newsIn -= dt) <= 0) { newsIn = 1; report(playerAlive); }
      if (clock > TIME_LIMIT && winner === null) winner = alive[0] + (playerAlive ? 1 : 0) >= alive[1] ? 0 : 1;
      crowd.draw(list);
      tracers.update(dt, eye);
      for (let i = pending.length - 1; i >= 0; i--) {
        if (!pending[i] || pending[i].at > now) continue;
        const [p] = pending.splice(i, 1);
        if (p.you) { if (p.hit) hooks.hurt(p.dmg, p.from); else hooks.whiz(); }
        else if (p.tgt && p.tgt.alive) { p.tgt.hp -= p.dmg; if (p.tgt.hp <= 0) { if (p.sniper) sniperKills[p.team]++; die(p.tgt, "body", p.dir, now); } }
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
    total: () => SIDE + brought[1],
    mates: () => alive[0],
    matesOf: () => SIDE + brought[0] - (cfg.watch ? 0 : 1),
    news() { const out = feed; feed = []; return out; },
    report: () => ({ formation: [...names], held: flags.map((f) => [Math.round(f.held[0]), Math.round(f.held[1])]), reinforcements: [brought[0], brought[1]], snipers: [sniperKills[0], sniperKills[1]], fallen: [[...fallen[0]], [...fallen[1]]] }),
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
      for (const p of poles) { scene.remove(p.group); p.mat.dispose(); }
      flagGeos.forEach((g) => g.dispose());
      tracers.dispose();
      kit.dispose();
    },
  };
}
