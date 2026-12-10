import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createKit, WAR_HP, type BattleSetup, type Burst, type Enemy, type Fight, type Hooks, type News, type Report, type Mount } from "./battle";
import { COVER, type Box, HALF_X, HQ_FLOOR, HQ_TOP, HQ_U, MID_Z, REAR_U, REAR_X, createCover, floorAt, inHQ, layField, pushOut, rayBoxes, sideZ, BACK_U, SNIPE_L, SNIPE_X } from "./cover";
import { createSiege, type SiegeOrder } from "./siege";
import { createGrenades, type Grenade } from "./grenades";
import { createFlow, layNav } from "./nav";
import { AIR, createTracers, FLESH, SOLID } from "./fx";
import { COVER_DEF, FILLERS, GARRISON, REAR, SPARES, SIDE, SNIPERS, SQUAD, SQUADS, onBalcony, patternAt, rollEnemyLayout, slotAt } from "./formations";

/**
 * Headquarters battle: a side has a garrison in its headquarters (fourteen machine guns on the balconies, guards on both
 * floors), a rear line behind low walls, and an army of ten squads of twenty, each in a plain box in the middle of the
 * field. There are two orders: attack (everyone out on the field goes for them) and retreat (back to the house). When a
 * side has nobody left out on the field, the house comes out. Win by clearing their headquarters and holding it, or by
 * dropping them all. Everyone is alike: WAR_HP of health, WAR_DAMAGE a round (twice that to the head), one aim.
 */

const TRACER_SPEED = 520;
const COLORS = [0x8fd0ff, 0xff3a2a]; // your side's rounds, and theirs
/** a machine gun: long bursts that hardly let up. A headquarters' own defenders, guns and all, hold their fire until the
 * enemy is up to the front before it (this far, m) */
const HQ_REACH = 48, MG_REACH = 80, SNIPE_REACH = 135, SNIPE_POWER = 50, SNIPE_ACC = 0.93, MG_MAG = 100, MG_AIM = 0.7, MG_DAMAGE = 2.6, MG_SOAK = 0.7, MG_HP = 160;
/** the headquarters is a fortress: what is left of the chance to hit one at its post there, how much faster they fire
 * with them at the walls, and how often its defenders lob grenades down (s) */
const FORTIFIED = 0.55, ALARM = 1.4, DEF_NADE_EVERY = 0.55;
const WAITING = 0.35; // one gathering for an assault keeps low
const FOE_MAG = 30, FOE_RELOAD = 2.6;
/** how far you may walk or fly either way (m) */
export const ARENA_X = HALF_X;
/** where you stand at the start (z), in front of your house */
export const WAR_START_Z = sideZ(0, HQ_U - 22);
/** you start as the soldier in the middle of your army: the squad nearest the centre line, and the middle of its box */
export function youSpot(): { n: number; j: number; x: number; z: number } {
  let n = 0;
  for (let i = 1; i < SQUADS; i++) {
    const [a, ua] = slotAt(2, i), [b, ub] = slotAt(2, n);
    if (Math.abs(a) < Math.abs(b) - 0.01 || (Math.abs(Math.abs(a) - Math.abs(b)) < 0.01 && ua > ub)) n = i;
  }
  const j = 7, [cx, cu] = slotAt(2, n), [dx, du] = patternAt(0, j);
  return { n, j, x: cx + dx, z: sideZ(0, cu + du) };
}
/** seconds your side (or theirs) must hold an emptied headquarters */
const HOLD = 10;
/** until the reserves go in, the first fight stays in the middle: nobody advances more than this far (m) past the centre line */
const MIDDLE = 14;
const DEFENDERS = 50; // a side's defenders, who come up when the reserve goes in
const NEAR = 38; // an attacker this close to its target (m) fights it where it is; farther, it keeps advancing
const TIME_LIMIT = 900; // a battle still going after this (s) goes to the side with more left
/** how often a soldier's pieces are re-posed, by how far it is from you: every frame near, every few far off */
const NEAR_POSE = 35, FAR_POSE = 80;
const FLASHED = 90; // and muzzle flashes this close
const KEEP_OFF_YOU = 1.6; // no soldier of either side stands closer than this to you (m)
/** a round here takes more than in the 1 vs N (head: twice it), so a soldier falls to a few */
const WAR_DAMAGE = 20;
/** grenades: reach of the blast (m) and what it does at its heart (less farther out); how often a side throws one (s) */
const BLAST_R = 7, BLAST = 150, NADE_EVERY = 1.1, NADE_NEAR = 9, NADE_FAR = 32;
/** a headquarters with this many of them round it is besieged: its defenders fire faster and lob grenades down */
const BESIEGED = 8;
const RUSH_PACE = 1.4; // running in at a door
/** support comes up behind a side's house from this moment, this often (s): the side with more standing gets MORE of them, the other (or both, level) FEWER; WAVES of them in all */
const SUPPORT_AT = 40, SUPPORT_EVERY = 8, MORE = 50, FEWER = 25, WAVES = 5, CROWD = SIDE + 300;
/** the final hunt: with a side this thin, or nobody falling this long (s), everyone drops its post and goes for them */
const HUNT_LULL = 40, HUNT_PACE = 1.3, HUNT_CLOSE = 6;
const HIT = 6; // scales every soldier's chance to hit, both sides alike: higher makes a shorter battle
const RUNNING = 0.3; // and of one running at them (drive, or round the ring), unless it is close
const COVERED = 0.5; // what is left of the chance to hit a soldier standing just behind a low wall
const BODY = 0.4; // a soldier's own radius against the walls (m)
const HEADS = 0.15; // the share of landed rounds that find the head
const HEAR = 45; // they hear your rifle this far off (m)
const LAST = 5; // with this few left on a side, everyone sees all round
const CAPACITY = CROWD;
/** the ways a soldier moves, as [toward the target, across it (+ to its right)]; the sideways ones come up twice */
const MOVES: [number, number][] = [[1, 0], [-0.8, 0], [0, -1], [0, 1], [0, -1], [0, 1], [0.7, -0.7], [0.7, 0.7], [-0.6, -0.7], [-0.6, 0.7], [0, 0]];
const VIEW_COS = Math.cos(1.22); // half of a ~140° field of view
const SENSE = 5; // closer than this (m), it notices you whichever way it faces
const RATE = 1.1; // how soon everyone fires again: one rate for both sides
const APART = 2.6; // soldiers keep this far from each other (m)
const BODIES = 1.3; // and never closer than this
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
        if (!e.alive || (e.y ?? 0) < -1.6) continue;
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

type Gun = { auto: boolean; power: number; rpm: number };

export function createWar(scene: THREE.Scene, touch: boolean, burst: Burst, burstSeg: number): Fight {
  let gun: Gun = { auto: true, power: 1, rpm: 600 }; // what every soldier carries: the weapon you chose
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
  type Spot = { x: number; z: number; box: object; until: number; there: boolean; /** when it got there */ at?: number; /** behind it: when it next ducks or looks up, and whether it is ducked */ peekAt?: number; hid?: boolean };
type Plan = SiegeOrder & { /** 0 the army, 1 the reserve and rear, 2 the house */ grp?: number; /** its squad and its place in it */ sq?: Squad; j?: number; /** a place it keeps in the house: what it is and where (x, l, floor), to return to */ home?: { kind: "post" | "spare" | "filler"; x: number; l: number; up: boolean; seat?: number; top?: boolean }; /** when it next checks it is where it should be */ chk?: number; /** walking out of the building to strike back */ sortie?: boolean; /** pushing for their headquarters: it fires on the run, with no standing off */ drive?: boolean; /** its place in GARRISON */ seat?: number; /** waiting indoors to replace a balcony */ spare?: boolean; /** on the way up to that place: the points left (x, height, z) */ climb?: [number, number, number][]; /** an attacker of the front rank */ front?: boolean; /** falling back: it walks its way and does not stop to skirmish */ retreat?: boolean; mg?: boolean; cover?: Spot | null; coverIn?: number; lastCover?: object; /** getting itself unstuck */ dodge?: { x: number; z: number; t: number }; mark?: { x: number; z: number; walked: number }; post: boolean; go: number; way: [number, number][]; rear?: boolean; reserve?: boolean; /** on its way to the rear walls */ station?: boolean; /** pushed back with its side: holding a line behind the front */ guarding?: boolean; /** its target is behind a wall */ blind?: boolean; /** how long it has been walking into something */ stuck?: number; /** its own lane across the field, when it goes for their house */ lane?: number; /** until then, it finds its way round walls by the field paths */ flowUntil?: number; /** when an upper-floor guard next looks for a better place to shoot from */ relocIn?: number; snipe?: boolean; nest?: number; bound?: boolean; lag?: number; pauseUntil?: number; viewIn?: number; loneUntil?: number; /** temperament, 0 careful to 1 bold; the health it last had, and when it was last hit */ nerve?: number; hpSeen?: number; hurtAt?: number; /** which turn it keeps with its partner, the partner, when to look for another, and an order to go round the flank (side, from, until) */ beat?: number; buddy?: Enemy; buddyAt?: number; flank?: { s: number; from: number; until: number }; /** walking to the door to go in and take a gun */ entry?: boolean; /** fire coming at it (rises with each round aimed its way, fades in a couple of seconds), and when */ under?: number; underAt?: number; hopT?: number; hopCd?: number; /** held back by an order of the field: it stands where it was sent */ keep?: boolean; /** a rear-wall man out to meet an attack on the house: where its wall is, to go back to */ rest?: [number, number]; back?: boolean; /** where a guard that has moved to a lookout is, or is going */ dest?: [number, number]; /** a house defender that keeps on the move round the front and sides of its house */ patrol?: boolean };
  type Squad = { team: number; group: number; stage: number; slot: number; pat: number; members: Enemy[]; /** seconds it has been in a stand-off, and when it may next send some round the flank */ fightT?: number; flankCd?: number };
  const flows = [createFlow(), createFlow()]; // each side's way to the other
  let siegeIn = 0, supportIn = SUPPORT_AT, wave = 0;
  const besieged = [false, false];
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
      // (one up on the balconies and the upper floor cannot be got at from below: only a grenade that lands up there reaches them)
      if ((e.y ?? 0) > 1.5 && y < 2) continue;
      const ey = (e.y ?? 0) + 1, d = Math.hypot(e.x - x, ey - y, e.z - z);
      if (d >= BLAST_R || wallBetween(x, y + 0.7, z, e.x, ey, e.z) !== null) continue;
      e.hp -= Math.ceil(soak(e) * BLAST * (1 - d / BLAST_R));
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
  /** in the final hunt: a side that stays to hold its house keeps its guns manned */
  const holds = [false, false];
  /** what each side knows of the other: an enemy seen by any of its soldiers (or that fired) is known to all of them for a few seconds; the time it was last seen */
  const spotted = [new Map<Enemy, number>(), new Map<Enemy, number>()];
  const heading = { x: 0, z: 0 };
  const plans = new Map<Enemy, Plan>();
  const grid = new Map<number, Enemy[]>();
  const cellOf = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  const held = [0, 0]; // how long each side has held the other's emptied headquarters
  let winner: 0 | 1 | null = null;
  let newsIn = 0;
  const brought = [0, 0], mgKills = [0, 0];
  const fallen: Report["fallen"] = [[0, 0, 0], [0, 0, 0]];
  const said = new Set<string>();
  /** whether each side's support has gone in, and whether its house has come out */
  const attacking = [false, false], out = [false, false];
  /** a side with the field to itself holds a line behind the middle while it waits; a side with half or less of the other's numbers stays by its house */
  const waiting = [false, false], turtle = [false, false];
  /** the rear line is out to meet an attack on its house, and since when the house has been clear */
  const counter = [false, false], calm = [0, 0], rearNew = [false, false];
  /** where each side's field soldiers are, in cells of twenty metres: how many, and the sum of their places (redone once a second) */
  const dens = [new Map<number, [number, number, number]>(), new Map<number, [number, number, number]>()], fieldNow = [0, 0], squadLeft = [0, 0];
  const cellD = (x: number, z: number) => Math.floor(x / 20) * 1000 + Math.floor(z / 20);
  /** how many of its own side are within thirty metres of (x, z), and the middle of the biggest bunch within sixty, if there is one that is any size */
  function groupAround(team: number, x: number, z: number): { n: number; at: [number, number] | null } {
    let n = 0, bn = 0, at: [number, number] | null = null;
    const cx = Math.floor(x / 20), cz = Math.floor(z / 20);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const c = dens[team].get((cx + i) * 1000 + cz + j);
      if (!c) continue;
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) n += c[0];
      if (c[0] > bn && c[0] >= 6) { bn = c[0]; at = [c[1] / c[0], c[2] / c[0]]; }
    }
    return { n, at };
  }
  let feed: News[] = [];
  const say = (text: string, tone: News["tone"] = "info") => { feed.push({ text, tone }); };
  const once = (key: string, text: string, tone: News["tone"] = "info") => { if (!said.has(key)) { said.add(key); say(text, tone); } };
  const toneFor = (team: number): News["tone"] => (team === 0 ? "us" : "them"); // good news for `team`
  const whose = (team: number) => (team === 0 ? "Your" : "Their");
  const mirrorOf = (team: number) => (team === 0 ? 1 : -1);
  /** a gunner on a balcony gun is dug in: it takes this much of any hit */
  const soak = (e: Enemy) => (plans.get(e)?.mg ? MG_SOAK : 1);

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
  let youNest = -1; // the window you stand at when you take a sniper's place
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

  /** the finale: everyone comes out to the middle and the last side standing wins */
  let finale = false, lastDeath = 0;
  let limited = false;
  let cfg: BattleSetup = { total: SIDE, alive: 12, aim: "veteran", war: true };
  const squads: Squad[] = [];
  let warp = 1; // how many times faster than real time it runs (watching at double speed)
  const spawned = [0, 0], alive = [0, 0];
  let kills = 0;
  let clock = 0, frame = 0; // seconds into the round: the standoff closes as it goes
  const yAxis = new THREE.Vector3(0, 1, 0), aimAt = new THREE.Vector3(), muzzle = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  function spawnOne(team: number, x: number, z: number, y: number, plan: Plan) {
    const pool = team === 0 ? mine : theirs;
    const e = pool.find((u) => !u.alive);
    if (!e) return null;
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
    // (posed where it stands at once: until then it would be drawn where it last was, or in the middle)
    e.root.updateMatrixWorld(true);
    plan.nerve ??= 0.15 + Math.random() * 0.8;
    plan.beat ??= Math.random() < 0.5 ? 0 : 1;
    plans.set(e, plan);
    alive[team]++; spawned[team]++;
    return e;
  }

  // ───── squads ─────
  /** a free place at a stage for one more squad of a side */
  function freeSlot(team: number, stage: number, except?: Squad) {
    const used = new Set(squads.filter((q) => q.team === team && q.stage === stage && q !== except).map((q) => q.slot));
    let k = 0;
    while (used.has(k)) k++;
    return k;
  }
  const live = (q: Squad) => (q.members = q.members.filter((e) => e.alive && plans.get(e)?.sq === q));
  /** where the j-th of a squad stands, in the world */
  function spotOf(q: Squad, j: number): [number, number] {
    const [cx, cu] = slotAt(q.stage, q.slot, q.team), [dx, du] = patternAt(q.pat, j), m = mirrorOf(q.team);
    return [Math.max(-ARENA_X + 2, Math.min(ARENA_X - 2, (cx + dx) * m)), sideZ(q.team, cu + du)];
  }
  function newSquad(team: number, group: number, stage: number) {
    const q: Squad = { team, group, stage, slot: freeSlot(team, stage), pat: 0, members: [] };
    squads.push(q);
    return q;
  }
  function join(q: Squad, e: Enemy, p: Plan) {
    p.sq = q; p.grp = q.group; p.j = q.members.length; q.members.push(e);
  }

  /** places behind the low covers in the row in front of a side's three rear walls, one to a soldier */
  function coverSpots(team: number, n: number): [number, number][] {
    const sgn = team === 0 ? 1 : -1, boxes = COVER.filter((b) => {
      const depth = (team === 0 ? b.z - MID_Z : MID_Z - b.z);
      return !b.slab && !b.y && b.h <= 1.3 && depth > 58 && depth < 88 && Math.abs(b.x) < ARENA_X - 6;
    });
    const out: [number, number][] = [];
    for (let i = 0, tries = 0; out.length < n && tries < n * 12; tries++, i++) {
      if (!boxes.length) { out.push([(Math.random() - 0.5) * 150, sideZ(team, 80 + Math.random() * 6)]); continue; }
      const b = boxes[Math.floor(Math.random() * boxes.length)];
      // (behind it, as seen from the middle, so the cover is between it and them)
      const x = b.x + (Math.random() - 0.5) * Math.max(0, b.w - 1), z = b.z + sgn * (b.d / 2 + 0.9);
      if (roomAt(x, z) && !out.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 1.8)) out.push([x, z]);
    }
    return out;
  }

  /** the reserves go in and no house was attacked: the thirty on the rear walls join them, and the eighty come up to take their places */
  function joinReserve(team: number) {
    let q: Squad | null = null;
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || !p.rear || !p.post) continue;
      if (!q || live(q).length >= SQUAD) q = newSquad(team, 1, 1);
      p.post = false; p.rear = false;
      join(q, e, p);
    }
    reinforceRear(team);
  }

  /** the first time the rear line goes out, eighty more come up at the sides of the house: thirty for its walls, fifty to scatter on the covers in front of them and guard */
  function reinforceRear(team: number, between = false) {
    if (rearNew[team] || finale) return;
    rearNew[team] = true;
    const n = Math.min(REAR + COVER_DEF, CROWD - alive[team]);
    if (n <= 0) return;
    const spots = coverSpots(team, COVER_DEF);
    let came = 0;
    for (let i = 0; i < n; i++) {
      const x = (i % 2 ? 1 : -1) * (34 + Math.random() * 12), z = sideZ(team, HQ_U + 2 + Math.random() * 16);
      let e: Enemy | null;
      if (i < REAR) {
        // (when the first thirty still stand on the walls, these stand between them)
        const wx = REAR_X[Math.floor(i / 10) % REAR_X.length] - 9 + (i % 10) * 2 + (between ? 1 : 0), wz = sideZ(team, REAR_U + 1.4);
        e = spawnOne(team, x, z, 0, { post: false, go: 0, way: [[wx, wz]], station: true, grp: 1, rest: [wx, wz] });
      } else {
        const spot = spots[(i - REAR) % Math.max(1, spots.length)];
        e = spot ? spawnOne(team, x, z, 0, { post: false, go: 0, way: [[spot[0], spot[1]]], hold: true, grp: 3 }) : null;
      }
      if (e) came++;
    }
    brought[team] += came;
    if (came) say(team === 0 ? `${came} more of yours come up at the sides of the house` : `${came} more of theirs come up at their house`, toneFor(team));
  }

  /** a side as it stands at the start. Its left is its own left: yours is -x, theirs +x */
  function deploy(team: number, skipOne: boolean) {
    const mirror = mirrorOf(team);
    if (team === 1) rollEnemyLayout();
    const stay =(): Plan => ({ post: true, go: 0, way: [], grp: 2 });
    for (const [i, p] of GARRISON.entries()) {
      const e = spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), p.up ? HQ_FLOOR : 0, { ...stay(), mg: p.mg, seat: i, home: { kind: "post", x: p.x, l: p.l, up: !!p.up, seat: i } });
      if (e && p.mg) e.hp = MG_HP;
    }
    // the snipers: one at each window of the third floor, who hold it to the end
    for (let i = 0; i < SNIPERS; i++) spawnOne(team, SNIPE_X[i] * mirror, sideZ(team, HQ_U + SNIPE_L), HQ_TOP, { post: true, go: 0, way: [], grp: 4, snipe: true, nest: i, home: { kind: "post", x: SNIPE_X[i], l: SNIPE_L, up: true, top: true } });
    for (const p of SPARES) spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), 0, { ...stay(), spare: true, home: { kind: "spare", x: p.x, l: p.l, up: false } });
    for (const p of FILLERS) spawnOne(team, p.x * mirror, sideZ(team, HQ_U + p.l), 0, { ...stay(), reserve: true, home: { kind: "filler", x: p.x, l: p.l, up: false } });
    for (const cx of REAR_X) for (let i = 0; i < 10; i++) spawnOne(team, cx - 9 + i * 2, sideZ(team, REAR_U + 1.4), 0, { ...stay(), grp: 1, rear: true, rest: [cx - 9 + i * 2, sideZ(team, REAR_U + 1.4)] });
    // the army: ten squads of twenty, each in a box, in the middle of the field
    const you = youSpot();
    for (let n = 0; n < SQUADS; n++) {
      const q = newSquad(team, 0, 2);
      for (let j = 0; j < SQUAD; j++) {
        // (you take the place of the last of the last squad)
        if (skipOne && team === 0 && n === you.n && j === you.j) continue;
        const [x, z] = spotOf(q, j), plan: Plan = { post: false, go: 0, way: [], grp: 0 };
        const e = spawnOne(team, x, z, 0, plan);
        if (e) join(q, e, plan);
      }
    }
    // (each squad steps up a little as its own box, and fights from there)
    for (const q of squads) if (q.team === team && q.group === 0) for (const [j, e] of q.members.entries()) {
      q.stage = 4;
      const [cx, cu] = slotAt(2, q.slot, team), [dx, du] = patternAt(q.pat, j), m = mirrorOf(team);
      plans.get(e)!.way = [[Math.max(-ARENA_X + 2, Math.min(ARENA_X - 2, (cx + dx) * m)), sideZ(team, cu - 12 + du)]];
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

  /** down to this few, a side cannot hold anything: they come out, and are simply hunted down */
  const LAST_FEW = 12;
  let allOut = false; // the final hunt came with the field empty on both sides
  /** a machine gun or a sniper's window */
  const postManned = (p: Plan) => !!p.snipe || !!p.mg || (p.seat !== undefined && !!GARRISON[p.seat]?.mg);
  function flushOut() {
    for (const e of list) {
      const p = e.alive && alive[e.team] <= LAST_FEW ? plans.get(e) : null;
      if (!p || !p.post || (!allOut && postManned(p))) continue;
      if (e.y) { e.y = 0; e.x = Math.max(-5, Math.min(5, e.x * 0.35)); e.z = sideZ(e.team, HQ_U + 2.5); }
      p.post = false; p.station = false; p.go = 0; p.way = []; p.climb = undefined;
      if (p.mg) { p.mg = false; p.seat = undefined; }
    }
  }

  /** the final hunt: the field has emptied, gone quiet or grown thin, so everyone leaves its post and closes in */
  function lastStand() {
    if (finale && allOut) return;
    // nobody left out in the field on either side, with both houses still standing: the houses come out and fight it out in the middle
    const gone = [squadLeft[0] < 6, squadLeft[1] < 6];
    // (or nothing has fallen for half a minute and only stragglers are out: the same, or the houses would sit shut until the clock runs out)
    const quiet = clock > 60 && clock - lastDeath > 30 && squadLeft[0] < 20 && squadLeft[1] < 20;
    const emptied = clock > 20 && ((gone[0] && gone[1]) || quiet);
    const lull = clock > 240 || (clock > 120 && clock - lastDeath > HUNT_LULL);
    if (finale ? !emptied : !emptied && !lull) return;
    // (a hunt begun by the clock, with the guns and windows still manned, brings those out too the moment the field is empty)
    const first = !finale;
    finale = true; flowIn = 0; allOut = emptied;
    say(first ? "Final hunt: everyone goes for them" : "The field is empty: the houses come out");
    // (a side beaten in the field, while the other still has its army out, keeps its house shut and defends it)
    const shut = emptied ? [false, false] : [gone[0] && !gone[1], gone[1] && !gone[0]];
    // (the guns and the windows stay manned to the end, unless the field is empty on both sides)
    holds[0] = shut[0] || !emptied; holds[1] = shut[1] || !emptied;
    for (const e of list) {
      const p = e.alive ? plans.get(e) : null;
      if (!p || (shut[e.team] && p.post)) continue;
      if (!emptied && postManned(p)) continue;
      // (the machine gunners come out with rifles, the snipers with their sniper rifles)
      if (p.mg || p.seat !== undefined) { p.mg = false; p.seat = undefined; }
      // one up on a balcony comes down inside, and out by the door with the rest
      if (e.y) { e.y = 0; e.x = Math.max(-5, Math.min(5, e.x * 0.35)); e.z = sideZ(e.team, HQ_U + 2.5); }
      p.post = false; p.station = false; p.go = 0; p.blind = false; p.way = []; p.cover = null; p.retreat = false; p.guarding = false; p.climb = undefined; p.hold = false; p.rush = false; p.sq = undefined;
    }
    // (the survivors still gather and go in together)
    siege.clear(plans);
  }

  /** the ways out of a headquarters, in its own metres (x, l): front, left, right, back */
  const OUT: [number, number][][] = [
    [[4, 8], [3.2, 3], [1.4, 1], [1.4, -3], [5, -11]],
    [[-6, 9], [-12, 9.4], [-17, 10], [-26, 10]],
    [[6, 9], [12, 9.4], [17, 10], [26, 10]],
    [[1, 10], [1, 13], [1, 18], [1.4, 22.5], [8, 26]],
  ];

  /** a headquarters with enough of them round it is besieged */
  function watchHouse(team: number) {
    let count = 0;
    for (const e of list) {
      if (!e.alive || e.team === team) continue;
      const l = (team === 0 ? e.z - MID_Z : MID_Z - e.z) - HQ_U;
      if (l >= -28 && Math.abs(e.x) <= 42) count++;
    }
    besieged[team] = count >= BESIEGED;
  }

  // ───── the commander ─────
  /** the way between a house post and the front door, scripted (x, height, z): out from inside, or back in */
  function housePath(team: number, x: number, l: number, up: boolean, entering: boolean, top = false): [number, number, number][] {
    const m = mirrorOf(team), at = (px: number, y: number, pl: number): [number, number, number] => [px * m, y, sideZ(team, HQ_U + pl)];
    const k = x < 0 ? -1 : 1;
    const door = OUT[0].map(([px, pl]) => at(px, 0, pl));
    // (the stairs and the long way round the upper floor, to a balcony or a room)
    const stairs = [at(k * 7.5, 0, 5), at(k * 11.5, 0, 9.5), at(k * 11.5, HQ_FLOOR, 18), at(k * 14.3, HQ_FLOOR, 18.8), at(k * 14.3, HQ_FLOOR, 7.5)];
    // (to the third floor: up the first flight, along the landing at the back, and up the second flight beside it)
    const third = [at(k * 7.5, 0, 5), at(k * 11.5, 0, 9.5), at(k * 11.5, HQ_FLOOR, 18), at(k * 11.5, HQ_FLOOR, 19), at(k * 6, HQ_FLOOR, 19), at(k * 6, HQ_FLOOR, 18), at(k * 6, HQ_TOP, 10), at(x, HQ_TOP, l)];
    const there = top ? third : up ? [...stairs, ...(Math.abs(x) > 15 ? [at(k * 16.8, HQ_FLOOR, 7.5)] : l > 17 ? [] : [at(k * 9.5, HQ_FLOOR, 2), at(k * 9.5, HQ_FLOOR, -1)]), at(x, HQ_FLOOR, l)] : [at(x, 0, l)];
    return entering ? [...door.reverse(), ...there] : [...there.slice(0, -1).reverse(), ...door];
  }

  /** the house: out to the centre (all but the machine guns), or home again to its places */
  function houseOrder(team: number, goOut: boolean) {
    const mirror = mirrorOf(team);
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || p.grp !== 2) continue;
      if (goOut) {
        if (p.climb && !p.post) continue;
        // (those off to man a gun or a window stay on that errand)
        if (p.entry || (p.seat !== undefined && GARRISON[p.seat]?.mg)) continue;
        const h = p.home;
        // (the balcony guns stay manned)
        if (h?.kind === "post" && GARRISON[h.seat!].mg) continue;
        p.post = false; p.seat = undefined; p.mg = false; p.spare = false; p.reserve = false; p.hold = false; p.defender = false;
        p.sq = undefined; p.drive = true; p.retreat = false; p.rush = false; p.cover = null; p.go = 0;
        p.way = [];
        const path = (e.y ?? 0) > 0.5 && h ? housePath(team, h.x, h.l, true, false) : [[e.x, 0, e.z] as [number, number, number], ...OUT[0].map(([x, l]): [number, number, number] => [x * mirror, 0, sideZ(team, HQ_U + l)])];
        p.climb = [[e.x, e.y ?? 0, e.z], ...path];
      } else if (p.home && !p.post && !p.climb) {
        const h = p.home;
        p.post = true; p.drive = false; p.hold = false; p.way = []; p.cover = null;
        if (h.kind === "post") { p.seat = h.seat; p.mg = false; }
        else if (h.kind === "spare") p.spare = true; else p.reserve = true;
        // (through the door and in; scripted, so walls and stairs do not stop it)
        p.climb = [[e.x, 0, e.z], ...housePath(team, h.x, h.l, h.up, true)];
      }
    }
  }

  /** a squad member is let go to fight: no holding, no set way */
  function unleash(p: Plan) {
    siege.free(p);
    p.way = []; p.hold = false; p.drive = false; p.retreat = false; p.rush = false; p.cover = null; p.blind = false; p.stormed = undefined; p.defender = false; p.go = 0;
  }

  /** a soldier is sent across the field by its own way: scattered along the whole width, in short legs, so nobody trails in a file. It fights whoever it meets on the way */
  function scatter(e: Enemy, lane: number, legs: number[]) {
    const p = plans.get(e)!;
    unleash(p);
    p.lane = lane;
    p.way = legs.map((u) => [Math.max(-ARENA_X + 3, Math.min(ARENA_X - 3, lane + (Math.random() - 0.5) * 22)), sideZ(e.team, u + (Math.random() - 0.5) * 14)]);
  }
  /** each soldier's lane across the field: all of the width, in a shuffled order */
  function lanes(n: number) {
    const idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [idx[i], idx[k]] = [idx[k], idx[i]]; }
    return idx.map((i) => (-0.5 + (i + Math.random() * 0.8) / n) * (ARENA_X * 2 - 14));
  }

  /** the squads set off together: out across the whole field toward their house */
  function march(team: number, only?: Squad[]) {
    const mine = (only ?? squads.filter((q) => q.team === team)).filter((q) => live(q).length);
    const men = mine.flatMap((q) => { q.stage = 4; return q.members; });
    const lane = lanes(men.length);
    men.forEach((e, i) => scatter(e, lane[i], [55, 15, -25, -(HQ_U - 32)]));
  }

  /** out on the field: not in a post, not a house defender, not support still waiting beside the house */
  const inField = (e: Enemy, p: Plan) => !p.post && !p.station && p.grp !== 3 && !(p.sq?.group === 1 && p.sq.stage === 1 && !attacking[e.team]);
  /** the field soldiers of a side stand down where they are sent: a line 20 m behind the middle, or round the front of their own house */
  function holdBack(team: number, line: boolean) {
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || !inField(e, p) || p.climb || p.keep || (!line && p.grp === 2)) continue;
      siege.free(p);
      p.keep = true; p.hold = true; p.retreat = true; p.drive = false; p.cover = null; p.rush = false; p.blind = false;
      p.way = [line ? [Math.max(-ARENA_X + 2, Math.min(ARENA_X - 2, e.x)), sideZ(team, 20 + (Math.random() - 0.5) * 10)] : [(Math.random() - 0.5) * 90, sideZ(team, HQ_U - 18 + Math.random() * 12)]];
    }
  }
  /** and they are let go again */
  function letGo(team: number) {
    for (const [e, p] of plans) if (e.alive && e.team === team && p.keep) { p.keep = false; p.hold = false; p.retreat = false; p.way = []; }
  }

  /** the house comes out to fight where the rest fell (the thirty at the rear walls stay by the house) */
  function sortie(team: number) {
    out[team] = true;
    // (the guns and the windows are manned first, from those in the house; only then do the rest go out)
    for (let i = 0; i < 28; i++) { takeGun(team); takeNest(team); }
    houseOrder(team, true);
    march(team, squads.filter((q) => q.team === team && q.group === 1 && q.stage === 1));
    say(team === 0 ? "Nobody left out in the field: your house comes out!" : "Their house is coming out!", toneFor(team));
  }

  /** support comes up behind a side's own house, a squad's worth at a time, and goes to wait round it */
  function support(team: number, count: number) {
    const n = Math.min(count, CROWD - alive[team]);
    if (n <= 0 || finale) return;
    let q: Squad | null = null, came = 0;
    const fresh: Squad[] = [];
    for (let i = 0; i < n; i++) {
      if (!q || live(q).length >= SQUAD) {
        q = squads.find((s) => s.team === team && s.group === 1 && s.stage === 1 && live(s).length < SQUAD && live(s).length > 0) ?? newSquad(team, 1, 1);
        if (!fresh.includes(q)) fresh.push(q);
      }
      // (a squad comes up as a box beside the house and stays there, waiting)
      const plan: Plan = { post: false, go: 0, way: [], hold: true, grp: 1 };
      const [x, z] = spotOf(q, live(q).length), e = spawnOne(team, x, z, 0, plan);
      if (!e) break;
      join(q, e, plan);
      came++;
    }
    brought[team] += came;
    if (came) say(team === 0 ? `${came} more of yours arrive beside the house` : `${came} more of theirs arrive`, toneFor(team));
    // (a house already out sends them straight in; else they wait until the last of the support is up)
    if (attacking[team]) march(team, fresh);
  }

  /** the last of the support goes in: fifty more come up beside each house and stay there, to defend it */
  function defend(team: number) {
    const m = mirrorOf(team);
    let n = 0;
    for (let b = 0; b < 3 && n < DEFENDERS; b++) for (let j = 0; j < SQUAD && n < DEFENDERS; j++) {
      const [cx, cu] = slotAt(1, b), [dx, du] = patternAt(0, j);
      const e = spawnOne(team, Math.max(-ARENA_X + 2, Math.min(ARENA_X - 2, (cx + dx) * m)), sideZ(team, cu + du), 0, { post: false, go: 0, way: [], hold: true, grp: 3, patrol: true });
      if (!e) return;
      n++;
    }
    brought[team] += n;
    if (n) say(team === 0 ? `${n} more of yours take up the defence of the house` : `${n} more of theirs hold their house`, toneFor(team));
  }

  /** support, once a second at the due time: the side with more standing gets more */
  function reinforce(playerAlive: boolean) {
    if (wave >= WAVES) return;
    wave++;
    const a = alive[0] + (playerAlive ? 1 : 0), b = alive[1];
    support(0, a > b ? MORE : FEWER);
    support(1, b > a ? MORE : FEWER);
  }

  const worth = (p?: Plan) => (!p ? 0 : p.spare ? 3 : p.seat !== undefined && inside(GARRISON[p.seat]) ? 1 : 0);
  const inside = (g: (typeof GARRISON)[number]) => Math.abs(g.x) < 15 && g.l > 0 && g.l < 20;

  /** once a second: one waiting indoors sets off for a balcony place that has nobody (a spare first, then the reserve) */
  function refill(team: number) {
    // three at a time: the guns do not stand idle long
    for (let i = 0; i < 3; i++) { takeGun(team); takeNest(team); }
  }
  function takeGun(team: number) {
    if (finale && !holds[team]) return;
    const taken = new Set<number>();
    let next: [Enemy, Plan] | null = null, upper: [Enemy, Plan] | null = null, yard: [Enemy, Plan] | null = null, yd = 45;
    const mir = team === 0 ? 1 : -1, doorZ = sideZ(team, HQ_U + 8);
    const seat = (() => {
      for (const [e, p] of plans) {
        if (!e.alive || e.team !== team) continue;
        if (p.seat !== undefined) taken.add(p.seat);
      }
      if (yours?.team === team) taken.add(yours.seat);
      return GARRISON.findIndex((p, i) => onBalcony(p) && !taken.has(i));
    })();
    if (seat < 0) return;
    const to = GARRISON[seat], x = to.x * mir, k = x < 0 ? -1 : 1;
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || p.climb || p.mg) continue;
      // the first to fill an empty gun: one upstairs; failing that, a spare, the reserve or anyone on the ground floor; failing that, one from the yard
      if (p.post && !p.station && p.grp === 2 && (e.y ?? 0) > 1) { if (!upper || Math.abs(e.x - x) < Math.abs(upper[0].x - x)) upper = [e, p]; }
      else if (p.post && !p.station && !e.y && p.grp === 2) { if (worth(p) > worth(next?.[1])) next = [e, p]; }
      else if (!e.y && p.grp !== 2 && (p.grp === 3 || p.rear || p.back || p.patrol || p.station)) {
        const d = Math.hypot(e.x, e.z - doorZ);
        if (d < yd && !inHQ(1 - team, e.x, e.z)) { yd = d; yard = [e, p]; }
      }
    }
    const at = (px: number, y: number, l: number): [number, number, number] => [px, y, sideZ(team, HQ_U + l)];
    const finish: [number, number, number][] = [
      ...(Math.abs(to.x) > 15 ? [at(k * 16.8, HQ_FLOOR, 7.5)] : [at(k * 9.5, HQ_FLOOR, 2), at(k * 9.5, HQ_FLOOR, -1)]),
      at(x, HQ_FLOOR, to.l),
    ];
    if (upper) {
      const [e, plan] = upper;
      plan.spare = false; plan.reserve = false; plan.seat = seat; plan.mg = false; plan.relocIn = clock + 5;
      plan.climb = [[e.x, e.y ?? HQ_FLOOR, e.z], at(k * 14.3, HQ_FLOOR, 7.5), ...finish];
    } else if (next) {
      const [, plan] = next;
      plan.spare = false; plan.reserve = false; plan.seat = seat; plan.mg = false;
      plan.climb = [
        at(k * 7.5, 0, 5), at(k * 11.5, 0, 9.5), at(k * 11.5, HQ_FLOOR, 18), // to the stairs and up
        at(k * 14.3, HQ_FLOOR, 18.8), at(k * 14.3, HQ_FLOOR, 7.5), // back along the side of the upper floor
        ...finish,
      ];
    } else if (yard) {
      // (one of the men out in the yard runs in at the door and up the stairs to the gun)
      const [e, plan] = yard;
      plan.sq = undefined; plan.grp = 2; plan.post = true; plan.rear = false; plan.back = false; plan.patrol = false; plan.defender = false; plan.station = false;
      plan.hold = false; plan.drive = false; plan.cover = null; plan.way = []; plan.seat = seat; plan.mg = false;
      plan.home = { kind: "post", x: to.x, l: to.l, up: true, seat };
      // (round the rear walls through a gap, to the front of the door on foot; then in, up the stairs and to the gun)
      const cu = team === 0 ? e.z - MID_Z : MID_Z - e.z, gx = (e.x < 0 ? -1 : 1) * 25, way: [number, number][] = [];
      if (cu < 90.5) way.push([gx, sideZ(team, 90)], [gx, sideZ(team, 99)]);
      way.push([5 * mir, sideZ(team, HQ_U - 11)]);
      plan.entry = true; plan.post = false; plan.drive = true; plan.way = way; plan.climb = undefined;
    }
  }

  /** a window of the third floor with no sniper at it is taken by one upstairs, failing that one on the ground floor, failing that one from the yard */
  function takeNest(team: number) {
    if (finale && !holds[team]) return;
    const used = new Set<number>();
    for (const [e, p] of plans) if (e.alive && e.team === team && p.nest !== undefined) used.add(p.nest);
    if (team === 0 && youNest >= 0) used.add(youNest);
    let nest = -1;
    for (let i = 0; i < SNIPERS; i++) if (!used.has(i)) { nest = i; break; }
    if (nest < 0) return;
    const mir = mirrorOf(team), x = SNIPE_X[nest] * mir, doorZ = sideZ(team, HQ_U + 8);
    let next: [Enemy, Plan] | null = null, upper: [Enemy, Plan] | null = null, yard: [Enemy, Plan] | null = null, yd = 45;
    for (const [e, p] of plans) {
      if (!e.alive || e.team !== team || p.climb || p.mg || p.snipe || p.entry) continue;
      if (p.post && !p.station && p.grp === 2 && (e.y ?? 0) > 1) { if (!upper || Math.abs(e.x - x) < Math.abs(upper[0].x - x)) upper = [e, p]; }
      else if (p.post && !p.station && !e.y && p.grp === 2) { if (worth(p) > worth(next?.[1])) next = [e, p]; }
      else if (!e.y && p.grp !== 2 && (p.grp === 3 || p.rear || p.back || p.patrol || p.station)) {
        const d = Math.hypot(e.x, e.z - doorZ);
        if (d < yd && !inHQ(1 - team, e.x, e.z)) { yd = d; yard = [e, p]; }
      }
    }
    const pick = upper ?? next ?? yard;
    if (!pick) return;
    const [e, plan] = pick;
    plan.sq = undefined; plan.grp = 4; plan.snipe = true; plan.nest = nest; plan.seat = undefined; plan.mg = false;
    plan.spare = false; plan.reserve = false; plan.rear = false; plan.back = false; plan.patrol = false; plan.defender = false; plan.station = false;
    plan.hold = false; plan.drive = false; plan.cover = null; plan.way = [];
    plan.home = { kind: "post", x: SNIPE_X[nest], l: SNIPE_L, up: true, top: true };
    const k = x < 0 ? -1 : 1;
    const at = (px: number, y: number, l: number): [number, number, number] => [px * mir, y, sideZ(team, HQ_U + l)];
    if (pick === yard) {
      // (round the rear walls through a gap to the front of the door; then in, up both flights and to the window)
      plan.post = false;
      const cu = team === 0 ? e.z - MID_Z : MID_Z - e.z, gx = (e.x < 0 ? -1 : 1) * 25, way: [number, number][] = [];
      if (cu < 90.5) way.push([gx, sideZ(team, 90)], [gx, sideZ(team, 99)]);
      way.push([5 * mir, sideZ(team, HQ_U - 11)]);
      plan.entry = true; plan.drive = true; plan.way = way; plan.climb = undefined;
    } else {
      plan.post = true;
      const kk = k * mir; // (own metres: the stairs on the side of the window)
      const path: [number, number, number][] = (e.y ?? 0) > 1
        ? [[e.x, e.y ?? HQ_FLOOR, e.z], at(kk * 6, HQ_FLOOR, 18), at(kk * 6, HQ_TOP, 10)]
        : [[e.x, 0, e.z], at(kk * 7.5, 0, 5), at(kk * 11.5, 0, 9.5), at(kk * 11.5, HQ_FLOOR, 18), at(kk * 11.5, HQ_FLOOR, 19), at(kk * 6, HQ_FLOOR, 19), at(kk * 6, HQ_FLOOR, 18), at(kk * 6, HQ_TOP, 10)];
      plan.climb = [...path, at(SNIPE_X[nest], HQ_TOP, SNIPE_L)];
    }
  }

  /** the places on each floor with a way out to shoot through, beside the doors (own metres: x, l): upstairs the two in front and the two at the sides, down below the main door, the side doors and the back door */
  const LOOK_UP: [number, number][] = [[-9.5, 1.4], [9.5, 1.4], [-13.7, 7.5], [13.7, 7.5]];
  const LOOK_DOWN: [number, number][] = [[-2.5, 2.5], [2.5, 2.5], [-13.5, 10], [13.5, 10], [-2, 18], [2, 18]];
  const foes: Enemy[] = [];
  /** a guard who has nothing to shoot at from where it stands goes to the lookout (on its floor) that sees the most of them */
  function relocate(e: Enemy, plan: Plan) {
    const m = mirrorOf(e.team), up = (e.y ?? 0) > 1, F = up ? HQ_FLOOR : 0, spots = up ? LOOK_UP : LOOK_DOWN;
    foes.length = 0;
    for (const u of list) if (u.alive && u.team !== e.team && Math.abs(u.z - e.z) < 70 && Math.abs(u.x - e.x) < 70 && (u.y ?? 0) > -0.3) foes.push(u);
    foes.sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
    let best = -1, bestN = 0;
    for (const [i, [lx, ll]] of spots.entries()) {
      const x = lx * m, z = sideZ(e.team, HQ_U + ll);
      if (Math.hypot(x - e.x, z - e.z) < 1.5) continue;
      // (it walks straight there: no wall in the way)
      if (!(up && (e.team === 0 ? e.z - MID_Z : MID_Z - e.z) - HQ_U > 9) && wallBetween(e.x, F + 1, e.z, x, F + 1, z) !== null) continue;
      let n = Math.random() * 0.9;
      for (const u of foes.slice(0, 8)) if (wallBetween(x, F + 1.4, z, u.x, chest(u), u.z) === null) n++;
      if (n > bestN) { bestN = n; best = i; }
    }
    if (best < 0) return;
    const [lx, ll] = spots[best], depth = (e.team === 0 ? e.z - MID_Z : MID_Z - e.z) - HQ_U, k = e.x * m < 0 ? -1 : 1;
    const at = (px: number, l: number): [number, number, number] => [px * m, F, sideZ(e.team, HQ_U + l)];
    // (a lookout has room for a few, and nobody stands inside another: a free place near it, that no wall cuts off, that nobody is on or on the way to)
    const [bx, , bz] = at(lx, ll);
    let px = 0, pz = 0, found = false;
    for (let t = 0; t < 10 && !found; t++) {
      px = bx + (t ? (Math.random() - 0.5) * 3.6 : 0); pz = bz + (t ? (Math.random() - 0.5) * 3.6 : 0);
      if (t && wallBetween(bx, F + 1, bz, px, F + 1, pz) !== null) continue;
      found = !list.some((u) => {
        if (u === e || !u.alive || Math.abs((u.y ?? 0) - F) > 1.5) return false;
        const d = plans.get(u)?.dest;
        return Math.hypot(u.x - px, u.z - pz) < 1.6 || (!!d && Math.hypot(d[0] - px, d[1] - pz) < 1.6);
      });
    }
    if (!found) return;
    plan.dest = [px, pz];
    // (from the back or the strips beside the stairwell: up the strip first, never across the gap)
    plan.climb = [...(up && depth > 9 ? [at(k * 14.4, depth), at(k * 14.4, 8.5)] : []), [px, F, pz]];
  }

  /** walking the set way to a balcony: straight from point to point, up the stairs and through the doors */
  function climb(e: Enemy, plan: Plan, dt: number) {
    const [x, y, z] = plan.climb![0], dx = x - e.x, dy = y - (e.y ?? 0), dz = z - e.z, d = Math.hypot(dx, dy, dz);
    // (already on the point: on to the next, or a path that starts where it stands would never begin)
    const k = d < 0.02 ? 1 : Math.min(1, (e.speed * 0.8 * dt) / d);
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
    refill(0);
    refill(1);
    watchHouse(0);
    watchHouse(1);
    // nobody left out on the field: the house comes out
    const field = [0, 0];
    const open = [0, 0], afield = [0, 0];
    dens[0].clear(); dens[1].clear();
    for (const [e, p] of plans) if (e.alive) {
      if (p.sq) field[e.team]++;
      if (!p.post) afield[e.team]++;
      if (!inField(e, p)) continue;
      open[e.team]++;
      const k = cellD(e.x, e.z), c = dens[e.team].get(k);
      if (c) { c[0]++; c[1] += e.x; c[2] += e.z; } else dens[e.team].set(k, [1, e.x, e.z]);
    }
    fieldNow[0] = open[0]; fieldNow[1] = open[1];
    squadLeft[0] = afield[0]; squadLeft[1] = afield[1];
    // what each side sees: every soldier watches the ground about it, and what one sees all of its side know
    const watchers: [Enemy, number][][] = [[], []];
    for (const e of list) {
      if (!e.alive || (e.y ?? 0) < -0.3) continue;
      const p = plans.get(e);
      watchers[e.team].push([e, p?.snipe ? 135 : p?.mg ? 85 : p?.post ? 60 : 55]);
    }
    for (const team of [0, 1]) {
      const sp = spotted[team];
      for (const u of list) {
        if (!u.alive || u.team === team) continue;
        for (const [w, r] of watchers[team]) if (Math.abs(w.x - u.x) < r && Math.abs(w.z - u.z) < r && Math.hypot(w.x - u.x, w.z - u.z) < r) { sp.set(u, clock); break; }
      }
      for (const [u, at] of sp) if (!u.alive || clock - at > 12) sp.delete(u);
    }
    // the squads: one stuck in a stand-off for long sends part of itself wide round a flank
    for (const q of squads) {
      const m = live(q);
      if (m.length < 6 || finale) { q.fightT = 0; continue; }
      let eng = 0;
      for (const e of m) if (e.tgt && Math.hypot(e.tgt.x - e.x, e.tgt.z - e.z) < NEAR + 8) eng++;
      q.fightT = eng >= m.length * 0.5 ? (q.fightT ?? 0) + 1 : 0;
      if (q.fightT >= 7 && clock >= (q.flankCd ?? 0)) {
        q.flankCd = clock + 28; q.fightT = 0;
        // (it swings round the side where fewer of them are known to be)
        let cx = 0, cz = 0;
        for (const e of m) { cx += e.x; cz += e.z; }
        cx /= m.length; cz /= m.length;
        let left = 0, right = 0;
        for (const [u] of spotted[q.team]) if (u.alive && Math.abs(u.z - cz) < 50) { if (u.x < cx) left++; else right++; }
        const toward = left === right ? (Math.random() < 0.5 ? -1 : 1) : right < left ? 1 : -1;
        const s = toward * (q.team === 0 ? 1 : -1);
        let n = 0;
        for (const e of m) {
          const p = plans.get(e)!;
          if (n >= m.length * 0.45 || p.post || p.hold || p.climb || (p.nerve ?? 0.5) < 0.35) continue;
          p.flank = { s, from: clock, until: clock + 10 }; n++;
        }
      }
    }
    const total = [alive[0] + (playerAlive ? 1 : 0), alive[1]];
    // (enemies within seventy metres of a house)
    const threat = [0, 0];
    for (const u of list) if (u.alive && (u.y ?? 0) > -0.3 && (u.team === 0 ? MID_Z - u.z : u.z - MID_Z) > 45 && Math.abs(u.x) < 70) threat[1 - u.team]++;
    // (both sides' support up, and only then: both go in at the same moment)
    const bothUp = wave >= WAVES;
    for (const team of [0, 1]) {
      if (!attacking[team] && bothUp && !finale) {
        attacking[team] = true;
        waiting[team] = false;
        letGo(team);
        defend(team);
        // (no house attacked so far: the thirty in front join the reserves, and the eighty come up in their place)
        if (!counter[team]) joinReserve(team);
        march(team, squads.filter((q) => q.team === team && q.group === 1 && q.stage === 1));
        say(team === 0 ? "Your reserves go in together!" : "Their reserves are coming!", toneFor(team));
      }
      // before the reserves go in: with the middle to itself and fewer than twenty left, a side falls back a line and waits for them
      const foe = 1 - team;
      if (!attacking[0] && !attacking[1] && !finale) {
        if (!waiting[team] && open[foe] === 0 && open[team] > 0 && open[team] < 20) { waiting[team] = true; holdBack(team, true); say(team === 0 ? "Your few fall back a line and wait for the reserves" : "Their few fall back and wait", "info"); }
        else if (waiting[team] && open[foe] > 0) { waiting[team] = false; letGo(team); }
      }
      // after: a side with half or less of the other's numbers stays by its house to defend it, the stronger one goes on
      if (attacking[0] && attacking[1] && !finale) {
        if (!turtle[team] && total[team] > 0 && total[foe] >= 2 * total[team]) {
          turtle[team] = true;
          if (out[team]) { out[team] = false; houseOrder(team, false); }
          holdBack(team, false);
          say(team === 0 ? "Outnumbered: your side falls back to defend the house" : "They are outnumbered and fall back to their house", toneFor(1 - team));
        } else if (turtle[team] && total[foe] < 1.5 * total[team]) { turtle[team] = false; letGo(team); }
      }
      // the thirty at the rear walls go out to meet an attack on their house, and go back to their walls when it is beaten off
      if (!finale) {
        if (!counter[team] && threat[team] >= 4) {
          counter[team] = true; calm[team] = 0;
          // (the eighty who come up in their place take the walls; these, when they come back, stand between them)
          const first = !rearNew[team];
          for (const [e, p] of plans) if (e.alive && e.team === team && p.rear && p.post && p.rest) { p.post = false; p.rear = false; p.back = true; p.hold = false; p.way = []; if (first) p.rest = [p.rest[0] + 1, p.rest[1]]; }
          reinforceRear(team);
        } else if (counter[team]) {
          calm[team] = threat[team] <= 1 ? calm[team] + 1 : 0;
          if (calm[team] >= 3) {
            counter[team] = false;
            for (const [e, p] of plans) if (e.alive && e.team === team && p.back) { p.back = false; p.station = true; p.way = [p.rest!]; p.hold = false; p.cover = null; }
          }
        }
      }
      if (!out[team] && !turtle[team] && !finale && clock > 20 && field[team] < 6 && squadLeft[1 - team] < 6) sortie(team); // (a side beaten in the field keeps its house shut while the other still has an army out)
    }
    if (clock >= supportIn) { supportIn = clock + SUPPORT_EVERY; reinforce(playerAlive); }
    // (those who have got in at the door go up the stairs after the guards, and come down again when nobody is left up there)
    const guards = [0, 0];
    for (const [e, p] of plans) if (e.alive && p.post && e.y && !p.mg) guards[e.team]++;
    for (const [e, p] of plans) {
      if (!e.alive || p.post || p.climb || !inHQ(1 - e.team, e.x, e.z)) continue;
      if (!e.y && guards[1 - e.team] > 0 && !p.way.length && Math.random() < 0.3) {
        const k = e.x < 0 ? -1 : 1, up = (px: number, l: number): [number, number] => [px * k, sideZ(1 - e.team, HQ_U + l)];
        p.way = [up(6.5, 4), up(6.5, 8), up(11.5, 9), up(11.5, 10), up(11.5, 18), up(11.5, 19.2)];
        p.hold = true;
      } else if ((e.y ?? 0) > 2 && !p.way.length && guards[1 - e.team] === 0) p.hold = false;
      else if ((e.y ?? 0) > 2 && !p.way.length) {
        // (up the stairs, with guards still up there: at the nearest of them, not shuffling against the wall at the head of the stairs)
        let g: Enemy | null = null, gd = Infinity;
        for (const u of list) {
          const q = u.alive && u.team !== e.team && (u.y ?? 0) > 2 ? plans.get(u) : null;
          if (!q || !q.post || q.mg) continue;
          const d = Math.hypot(u.x - e.x, u.z - e.z);
          if (d < gd) { gd = d; g = u; }
        }
        if (g && gd > 4) { p.way = [[g.x, g.z]]; p.hold = true; p.retreat = false; }
      }
    }
    const inside = [false, false];
    const guns = [0, 0];
    for (const e of list) {
      const p = e.alive ? plans.get(e) : null;
      if (!p) continue;
      if (p.mg) guns[e.team]++;
      if (inHQ(1 - e.team, e.x, e.z)) inside[e.team] = true;
    }
    for (const team of [0, 1]) {
      const good = toneFor(1 - team); // bad for `team`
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
      if (!u.alive || u.team === e.team || (u.y ?? 0) < -0.3) continue;
      // (it shoots at what its side knows of: seen by someone, or that has just fired)
      const sn = spotted[e.team].get(u);
      if (sn === undefined || clock - sn > 6) continue;
      const d = Math.hypot(u.x - e.x, u.z - e.z) * (0.65 + Math.random() * 0.7) * (u.hp > WAR_HP ? 0.7 : 1) * (0.7 + 0.3 * Math.min(1, u.hp / WAR_HP)); // loosely the nearest, the wounded and the gunners first: they do not all pick the same one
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
    const mounting = plans.get(e);
    muzzle.copy(mounting?.mg ? GUN_MUZZLE : MUZZLE).applyAxisAngle(yAxis, e.root.rotation.y).add(e.root.position);
    const dist = Math.hypot(tx - e.x, tz - e.z);
    // one chance for everyone, whoever fires and whoever is aimed at (you included): a few percent far off, climbing as it closes
    // (low far off and rising as it closes: a firefight of a couple of minutes, not seconds)
    // (a low wall just in front of a soldier covers half of it)
    const ty = e.tp ? 0 : e.tgt?.y ?? 0;
    const hidden = e.tp ? null : wallBetween(muzzle.x, muzzle.y, muzzle.z, tx, ty + 0.5, tz);
    const mg = !!plans.get(e)?.mg;
    const sp = plans.get(e), snipe = !!sp?.snipe;
    const chance = snipe ? (sp!.post ? SNIPE_ACC : 0.7) : Math.min(0.6, (0.004 + 0.12 * Math.exp(-dist / 12)) * HIT) * (mg ? MG_AIM : 1);
    const aimed = e.tp || !e.tgt ? undefined : plans.get(e.tgt);
    const running = !!aimed && dist > 10 && !!(aimed.drive || aimed.squad || aimed.retreat) && aimed.way.length > 0;
    // (one at its post in its own headquarters is behind sills and sandbags; one waiting to attack keeps its head down)
    const fort = !!aimed?.post && !!e.tgt && inHQ(e.tgt.team, e.tgt.x, e.tgt.z);
    const low = !!aimed?.squad && aimed.squad.state === "rally" && !aimed.way.length;
    const p = snipe ? chance : chance * (hidden !== null && hidden < 3 ? COVERED : 1) * (running ? RUNNING : fort ? FORTIFIED : low ? WAITING : 1);
    if (e.tp) { aimAt.copy(eye); aimAt.y -= 0.18; } else aimAt.set(tx, ty + (ty ? 1.55 : 1.15), tz);
    const hit = Math.random() < p;
    const dmg = WAR_DAMAGE * (Math.random() < HEADS ? 2 : 1) * (mg ? MG_DAMAGE : snipe ? SNIPE_POWER : gun.power);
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
    spotted[1 - e.team].set(e, clock); // a shot gives it away
    if (!e.tp && e.tgt) { const tp = plans.get(e.tgt); if (tp) { tp.under = Math.min(8, pressure(tp) + (hit ? 1.3 : 0.8) * (mg ? 2.2 : 1)); tp.underAt = clock; } }
    if (e.tp) { if (hit || close) pending.push({ mg, team: e.team, at: now + travel / TRACER_SPEED / warp, hit, dmg, you: true, from: e.root.position.clone(), dir: dir.clone(), tgt: null }); }
    else if (hit && e.tgt) pending.push({ mg, team: e.team, at: now + travel / TRACER_SPEED / warp, hit, dmg, you: false, from: e.root.position.clone(), dir: dir.clone(), tgt: e.tgt });
    const far = Math.hypot(e.x - eye.x, e.z - eye.z);
    e.flash.position.copy(muzzle);
    e.flash.visible = far < FLASHED; e.flashT = 0.06; e.kick = 1;
    e.flash.scale.setScalar((0.45 + far * 0.012) * (mg ? 2.2 : 1));
    if (mg) e.flash.visible = far < FLASHED * 2.5;
    hooks.shot(far, e.team === 0, e.x, e.z, !!mounting?.mg);
  }

  /** room to stand at (x, z) on the ground */
  const roomAt = (x: number, z: number) => Math.abs(x) < ARENA_X && !COVER.some((b) => !b.slab && !b.y && Math.abs(x - b.x) < b.w / 2 + BODY && Math.abs(z - b.z) < b.d / 2 + BODY);

  /** a low wall nearby to fight from: a spot behind it, as seen from the target, that nobody else is on */
  /** how heavy the fire on it is just now: each round aimed its way adds, and it fades in about two seconds */
  const pressure = (p: Plan) => (p.under ?? 0) * Math.exp(-(clock - (p.underAt ?? clock)) / 2);

  /** how hurt and how rattled it is, from what it lost since it last looked */
  function mood(e: Enemy, plan: Plan) {
    const hpF = Math.max(0, Math.min(1, e.hp / WAR_HP));
    const justHit = plan.hpSeen !== undefined && e.hp < plan.hpSeen;
    if (justHit) plan.hurtAt = clock;
    plan.hpSeen = e.hp;
    return { hpF, justHit, hurt: plan.hurtAt !== undefined && clock - plan.hurtAt < 3 ? 1 : 0 };
  }

  /** its partner: the nearest of its own in the field on the other beat; the two take turns, one moves while the other covers */
  function buddyOf(e: Enemy, plan: Plan): Enemy | null {
    if (plan.buddy && plan.buddy.alive && clock < (plan.buddyAt ?? 0) && Math.hypot(plan.buddy.x - e.x, plan.buddy.z - e.z) < 18) return plan.buddy;
    plan.buddyAt = clock + 4 + Math.random() * 3;
    let best: Enemy | null = null, bd = 14;
    for (const u of list) {
      if (!u.alive || u === e || u.team !== e.team || (u.y ?? 0) > 0.5) continue;
      const up = plans.get(u);
      if (!up || up.post || up.beat === plan.beat) continue;
      const d = Math.hypot(u.x - e.x, u.z - e.z);
      if (d < bd) { bd = d; best = u; }
    }
    plan.buddy = best ?? undefined;
    return best;
  }
  /** 1: its turn to move up; -1: its turn to cover its partner (it holds and fires hard); 0: no partner */
  function turn(e: Enemy, plan: Plan): number {
    if (!buddyOf(e, plan)) return 0;
    return (Math.floor(clock / 3.2) + (plan.beat ?? 0)) % 2 === 0 ? 1 : -1;
  }

  /** a careful one, a hurt one or one reloading goes for cover; a bold one in good health fights on in the open */
  function wantsCover(e: Enemy, plan: Plan) {
    if (plan.flank && clock < plan.flank.until) return false;
    const { hpF, hurt } = mood(e, plan), nerve = plan.nerve ?? 0.5;
    return Math.random() < (turn(e, plan) === -1 ? 0.2 : 0) + Math.min(0.5, pressure(plan) * 0.25) + 0.25 + 0.55 * (1 - nerve) + 0.35 * (1 - hpF) + 0.25 * hurt + (e.reload > 0 ? 0.3 : 0);
  }

  /** utility choice of its next move in a fight: each way scores from its nerve, health, how it was just hit, how far it is from where it likes to stand and how many friends are about; one is drawn by score */
  function pickMove(e: Enemy, plan: Plan, dist: number): number {
    // (ordered round the flank: wide to the side first, then in on a slant)
    const fl = plan.flank;
    if (fl) {
      if (clock >= fl.until) plan.flank = undefined;
      else if (clock < fl.from + 5 && Math.abs(e.x) < ARENA_X - 8) return fl.s > 0 ? 3 : 2;
      else return Math.random() < 0.7 ? (fl.s > 0 ? 7 : 6) : 0;
    }
    const { hpF, hurt } = mood(e, plan), nerve = plan.nerve ?? 0.5;
    const pref = 24 - nerve * 14, far = Math.max(-1, Math.min(1, (dist - pref) / 14));
    const friends = Math.min(1, groupAround(e.team, e.x, e.z).n / 12);
    let push = 0.35 + 0.8 * nerve + 0.7 * Math.max(0, far) + 0.4 * friends - 0.9 * (1 - hpF) - 0.6 * hurt * (1 - nerve);
    let back = 0.15 + 0.8 * (1 - nerve) + 0.9 * (1 - hpF) + 0.6 * hurt * (1 - nerve) + 0.8 * Math.max(0, -far) + (e.reload > 0 ? 0.4 : 0) - 0.3 * friends;
    let side = 0.7 + 0.4 * hurt + 0.2 * (1 - Math.abs(far));
    let stand = 0.1 + 0.5 * (1 - nerve) * (1 - Math.abs(far)) * (1 - hurt);
    // (the pair take turns: on its turn it moves up, on the other it holds and covers)
    const tn = turn(e, plan);
    if (tn === 1) { push *= 1.35; side *= 1.1; stand *= 0.4; }
    else if (tn === -1) { push *= 0.2; back *= 0.5; side *= 0.5; stand = stand * 1.5 + 0.9; }
    // (the first fight stays in the middle)
    const cu = e.team === 0 ? e.z - MID_Z : MID_Z - e.z;
    if (!attacking[e.team] && !out[e.team] && !finale && cu < -MIDDLE + 4) push *= 0.1;
    // (heavy fire in the open, no cover: it goes down and stays small, and sidesteps the worst of it)
    const pr = pressure(plan);
    if (pr >= 2.2) { push *= 0.1; stand = stand * 2.5 + 1.2; side += 0.5; }
    const w = [push, back, side, stand].map((v) => Math.max(0.02, v));
    let r = Math.random() * (w[0] + w[1] + w[2] + w[3]);
    const kind = (r -= w[0]) < 0 ? 0 : (r -= w[1]) < 0 ? 1 : (r -= w[2]) < 0 ? 2 : 3;
    const pool = [[0, 6, 7], [1, 8, 9], [2, 3, 4, 5], [10]][kind];
    return pool[Math.floor(Math.random() * pool.length)];
  }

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
    // (the final hunt: down behind a cover a few seconds, longer while the foe is near and in sight, then on to the next)
    if (finale && plan.hold && plan.bound === false && clock >= (plan.pauseUntil ?? 0) && (clock >= (plan.pauseUntil ?? 0) + 9 || !(has && dist < 26 && !plan.blind))) plan.hold = false;
    if (!plan.way.length && plan.entry && !plan.climb && plan.home) {
      plan.entry = false; plan.post = true;
      plan.climb = [[e.x, 0, e.z], ...housePath(e.team, plan.home.x, plan.home.l, true, true, !!plan.home.top)];
    }
    if (!plan.way.length) {
      plan.retreat = false; plan.drive = false;
      // got to the rear walls: it holds them
      if (plan.station && !plan.post) { plan.post = true; plan.station = false; plan.rear = true; }
      // in a squad, and not where it ought to be (a wall, a crowd, a door in the way): it goes there again
      else if (plan.sq && !plan.post && !plan.climb && !plan.squad && plan.sq.stage < 4 && !finale && clock >= (plan.chk ?? 0)) {
        plan.chk = clock + 2.5;
        const [sx, sz] = spotOf(plan.sq, plan.j ?? 0);
        if (Math.hypot(sx - e.x, sz - e.z) > 5) { plan.way = [[sx, sz]]; plan.hold = true; }
      }
    }
    // a free way that a wall cuts straight across is dropped: the field's own paths lead it round for a few seconds, and it takes up a lane again
    if (plan.way.length && !plan.hold && !plan.station && !plan.climb && !plan.post && !plan.dodge && !plan.entry && (e.y ?? 0) < 0.5 && clock >= (plan.viewIn ?? 0)) {
      plan.viewIn = clock + 0.4 + Math.random() * 0.3;
      const [wx, wz] = plan.way[0];
      if (Math.hypot(wx - e.x, wz - e.z) > 3 && wallBetween(e.x, 0.8, e.z, wx, 0.8, wz) !== null) { plan.way = []; plan.flowUntil = clock + 3.5; }
    }
    // nobody goes on alone: one with fewer than six of its own about it joins the nearest bunch, or waits where it is
    if (!plan.way.length && !plan.hold && !plan.post && !plan.climb && !plan.back && !plan.station && !finale && !indoors && !(has && dist < NEAR) && fieldNow[e.team] >= 10 && clock >= (plan.flowUntil ?? 0)) {
      const g = groupAround(e.team, e.x, e.z);
      if (g.n < 6) {
        plan.loneUntil = clock + 2.5;
        if (g.at && Math.hypot(g.at[0] - e.x, g.at[1] - e.z) > 4) plan.way = [g.at]; else plan.flowUntil = clock + 2;
      }
    }
    // going for them with nobody near to fight: no shared shortest way. Each keeps to a lane of its own in short legs, and in the final hunt each closes on its target on a line of its own, from the side it likes
    if (!plan.way.length && !plan.hold && !plan.post && !plan.climb && !plan.dodge && !indoors && !plan.station && clock >= (plan.flowUntil ?? 0)) {
      if (finale) {
        // the final hunt: spread over the whole width, each in a lane of its own, from cover to cover toward their side; the fighting starts wherever they meet
        if (plan.bound) { plan.bound = false; plan.hold = true; plan.pauseUntil = clock + 2 + Math.random() * 3.5; }
        else {
          plan.lane ??= (Math.random() - 0.5) * (ARENA_X * 2 - 16);
          const dir = e.team === 0 ? -1 : 1, cu = e.team === 0 ? e.z - MID_Z : MID_Z - e.z;
          let best: Box | null = null, bs = Infinity;
          for (const b of COVER) {
            if (b.slab || b.y || b.h > 2.5 || b.w < 2) continue;
            const bu = e.team === 0 ? b.z - MID_Z : MID_Z - b.z;
            if (bu > cu - 6 || bu < cu - 30 || Math.abs(b.x) > ARENA_X - 4) continue;
            const sc = Math.abs(b.x - plan.lane) + Math.random() * 10;
            if (sc < bs) { bs = sc; best = b; }
          }
          let px: number, pz: number;
          if (best) { px = best.x + (Math.random() - 0.5) * Math.max(0, best.w - 1); pz = best.z - dir * (best.d / 2 + 0.9); }
          else { px = plan.lane + (Math.random() - 0.5) * 6; pz = e.z + dir * 14; }
          px = Math.max(-ARENA_X + 3, Math.min(ARENA_X - 3, px));
          if (roomAt(px, pz)) { plan.way = [[px, pz]]; plan.bound = true; } else plan.flowUntil = clock + 1.5;
        }
      } else {
        const cu = e.team === 0 ? e.z - MID_Z : MID_Z - e.z;
        const held = (!attacking[e.team] && !out[e.team] && cu < -MIDDLE) || plan.back;
        if (!held && cu > -(HQ_U - 40)) {
          plan.lane ??= (Math.random() - 0.5) * (ARENA_X * 2 - 16);
          const lane = Math.max(-ARENA_X + 3, Math.min(ARENA_X - 3, plan.lane + (Math.random() - 0.5) * 14));
          const z = e.z + (e.team === 0 ? -1 : 1) * (20 + Math.random() * 12);
          if (roomAt(lane, z) && wallBetween(e.x, 0.8, e.z, lane, 0.8, z) === null) plan.way = [[lane, z]]; else plan.flowUntil = clock + 2.5;
        }
      }
    }
    // the rear line out to meet an attack: with nobody near enough to fight it stands at a place a little ahead of its wall, not out on the field
    if (plan.back && !plan.way.length && !finale && !(has && dist < NEAR)) {
      plan.way = [[Math.max(-ARENA_X + 2, Math.min(ARENA_X - 2, e.x)), sideZ(e.team, 80 + Math.random() * 5)]];
    }
    // the rear line out to meet an attack is on a leash: past seventy metres from the middle (fifty from the house) it is turned back, however it came to be there
    if (plan.back && !plan.way.length && !finale && (e.team === 0 ? e.z - MID_Z : MID_Z - e.z) < 70) {
      plan.way = [[Math.max(-ARENA_X + 2, Math.min(ARENA_X - 2, e.x)), sideZ(e.team, 84 + Math.random() * 8)]];
      plan.retreat = true;
    }
    // the defenders of the house keep on the move in front of it and at its sides, never round the back
    if (plan.patrol && !plan.way.length && !finale && clock >= (plan.relocIn ?? 0)) {
      plan.relocIn = clock + 2 + Math.random() * 4;
      const front = Math.random() < 0.55, ax = front ? (Math.random() - 0.5) * 90 : (Math.random() < 0.5 ? -1 : 1) * (19 + Math.random() * 26), au = front ? HQ_U - 20 + Math.random() * 14 : HQ_U + 1 + Math.random() * 19;
      const px = Math.max(-ARENA_X + 3, Math.min(ARENA_X - 3, ax)), pz = sideZ(e.team, au);
      if (roomAt(px, pz)) plan.way = [[px, pz]];
    }
    if (!plan.post && !plan.climb && clock >= plan.go) {
      if (plan.dodge) {
        const k = e.speed * 0.8 * dt;
        e.x += plan.dodge.x * k; e.z += plan.dodge.z * k; moving = true;
        if ((plan.dodge.t -= dt) <= 0) plan.dodge = undefined;
      } else if (has && dist < NEAR && !plan.blind && !plan.station && !plan.retreat && !plan.hold && !indoors && !plan.drive && !finale && !e.y && (plan.cover || (clock >= (plan.coverIn ?? 0) && wantsCover(e, plan))) && (plan.cover ??= findCover(e, plan, tx, tz, dist) ?? (plan.coverIn = clock + 1.5, null))) {
        // to a low wall, a few rounds from behind it, then on: never settled there for long
        const c = plan.cover, gx = c.x - e.x, gz = c.z - e.z, g = Math.hypot(gx, gz);
        if (!c.there && g < 0.8) { c.there = true; c.at = clock; c.until = clock + 2 + Math.random() * 2.5; }
        if (!c.there) { const k = Math.min(g, e.speed * 0.85 * dt); e.x += (gx / g) * k; e.z += (gz / g) * k; moving = true; }
        if (c.there) {
          // behind it: down for a moment, then up to fire, down again
          const pr = pressure(plan);
          if (pr >= 1.5) {
            // heavy fire on it: it stays down and waits it out (up to nine seconds), then looks up when the rounds thin
            c.hid = true; c.peekAt = clock + 0.5;
            if (clock - (c.at ?? clock) < 9) c.until = Math.max(c.until, clock + 0.8);
          } else if (clock >= (c.peekAt ?? 0)) { c.hid = pr >= 0.8 ? true : !c.hid; c.peekAt = clock + (c.hid ? 0.6 + Math.random() * 0.8 : 1 + Math.random() * 1.3); }
          if (c.hid) e.fireIn = Math.max(e.fireIn, 0.25);
        }
        if (clock >= c.until) { plan.lastCover = c.box; plan.cover = null; plan.coverIn = clock + 3 + Math.random() * 4; }
      } else if (has && dist < NEAR && !plan.blind && !plan.station && !plan.retreat && !plan.hold && !indoors && !plan.drive && !finale) {
        // in a fight: every few seconds a soldier picks its own way: on, back, to either side, or on a diagonal, or stands
        e.mvT -= dt;
        if (mood(e, plan).justHit) e.mvT = 0; // hit: it moves at once
        // under very heavy fire with no cover: a quick hop sideways
        if (!plan.cover && !plan.dodge && clock >= (plan.hopCd ?? 0) && pressure(plan) >= 3.2) {
          const s = Math.random() < 0.5 ? -1 : 1;
          plan.dodge = { x: (-dz / dist) * s, z: (dx / dist) * s, t: 0.5 };
          plan.hopCd = clock + 2.5; plan.hopT = 0.55;
        }
        if (e.mvT <= 0) { e.mv = pickMove(e, plan, dist); e.mvT = 0.8 + Math.random() * 1.8; }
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
        if (way && (plan.station || plan.retreat || plan.drive || !(plan.blind && dist < NEAR))) {
          const gx = way[0] - e.x, gz = way[1] - e.z, g = Math.hypot(gx, gz);
          if (g < 2.5) plan.way.shift();
          else { ax = gx / g; az = gz / g; }
        } else if (!plan.hold && !((finale || indoors) && has && dist < HUNT_CLOSE && !plan.blind) && !(!attacking[e.team] && !finale && !out[e.team] && (e.team === 0 ? e.z - MID_Z : MID_Z - e.z) < -MIDDLE) && !plan.back && !(plan.loneUntil && plan.loneUntil > clock) && flows[e.team].step(e.x, e.z, heading)) { ax = heading.x; az = heading.z; }
        // nowhere left to walk to: keep shifting about rather than stand
        if (!ax && !az && !way && !plan.hold && !plan.back) {
          e.mvT -= dt;
          if (e.mvT <= 0) { e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = 1 + Math.random() * 2; }
          const [rho, tau] = MOVES[e.mv], ux = dx / dist, uz = dz / dist;
          ax = (ux * rho - uz * tau) * 0.7; az = (uz * rho + ux * tau) * 0.7;
        }
        if (ax || az) { const k = e.speed * 0.8 * (finale ? HUNT_PACE : plan.rush ? RUSH_PACE : 1) * dt; e.x += ax * k; e.z += az * k; moving = true; }
      }
    }
    // keep apart from each other and from you
    if (!plan.post && !plan.climb) {
      const cx = Math.floor(e.x / CELL), cz = Math.floor(e.z / CELL);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const cell = grid.get((cx + i) * 4096 + cz + j);
        if (!cell) continue;
        for (const u of cell) {
          if (u === e || !u.alive) continue;
          // (one up on a floor above is no neighbour of one below)
          if (Math.abs((e.y ?? 0) - (u.y ?? 0)) > 1.5) continue;
          const ax = e.x - u.x, az = e.z - u.z, d2 = ax * ax + az * az;
          if (d2 <= 1e-6) { e.x += (Math.random() - 0.5) * 0.4; e.z += (Math.random() - 0.5) * 0.4; }
          else if (d2 < APART * APART) {
            // a soft push out of the personal space, and a hard one so that two are never inside each other
            const d = Math.sqrt(d2), k = (((APART - d) / d) * Math.min(1, dt * 10) + (d < BODIES ? (BODIES - d) / d : 0)) * 0.5;
            e.x += ax * k; e.z += az * k;
          }
        }
      }
    }
    const ex = e.x - eye.x, ez = e.z - eye.z, ed = Math.hypot(ex, ez) || 1;
    if (playerAlive && ed < KEEP_OFF_YOU && !plan.post) { e.x = eye.x + (ex / ed) * KEEP_OFF_YOU; e.z = eye.z + (ez / ed) * KEEP_OFF_YOU; }
    if (!plan.post && !plan.climb) {
      const wantX = e.x - wasX, wantZ = e.z - wasZ;
      pushOut(e, wasX, wasZ, BODY, e.speed * 0.8 * dt, e.y);
      // walking into something and getting nowhere: step off to one side
      if (moving && (e.x - wasX) * wantX + (e.z - wasZ) * wantZ < (wantX * wantX + wantZ * wantZ) * 0.2) {
        plan.stuck = (plan.stuck ?? 0) + dt;
        if (plan.stuck > (plan.station ? 3 : 0.8)) {
          plan.stuck = 0;
          // (caught on a wall: drop the straight way and let the field's own paths lead round it for a few seconds)
          if (plan.station) plan.way.shift(); else { plan.way = []; plan.flowUntil = clock + 4; }
        }
      } else plan.stuck = 0;
      e.x = Math.max(-ARENA_X, Math.min(ARENA_X, e.x));
      const ny = floorAt(e.x, e.z, e.y ?? 0);
      // (up on the stairs and the upper floor: no stepping into the stairwell, which would drop it to the ground at once)
      if ((e.y ?? 0) - ny > 1) { e.x = wasX; e.z = wasZ; } else e.y = ny;
      // meant to walk several metres yet is still about where it was: caught, so step off another way
      const mark = (plan.mark ??= { x: e.x, z: e.z, walked: 0 });
      if (moving) mark.walked += e.speed * 0.7 * dt;
      if (mark.walked > 7) {
        if (Math.hypot(e.x - mark.x, e.z - mark.z) < 1.5) { plan.dodge = wayOut(e); plan.cover = null; plan.coverIn = clock + 3; }
        mark.x = e.x; mark.z = e.z; mark.walked = 0;
      }
    }
    dx = tx - e.x; dz = tz - e.z; dist = Math.hypot(dx, dz) || 1;
    const reach = plan.snipe ? SNIPE_REACH : plan.mg ? MG_REACH : plan.post && !plan.rear ? HQ_REACH : REACH;
    if (plan.mg && plan.seat !== undefined) { const g = mounted[e.team].get(plan.seat); if (g) g.gun.rotation.y = e.root.rotation.y; }
    e.dist = Math.hypot(e.x - eye.x, e.z - eye.z);

    const stride = e.t * e.speed * 1.9;
    const swing = moving ? Math.sin(stride) * 0.8 : Math.sin(e.t * 1.7) * 0.06;
    e.legL.rotation.x = swing; e.legR.rotation.x = -swing;
    // (ducked behind a wall, or down in the open under heavy fire; and the hop)
    e.root.scale.y = plan.cover?.hid || (finale && plan.hold && clock < (plan.pauseUntil ?? 0)) || (!plan.cover && has && dist < NEAR && !moving && pressure(plan) >= 2.2) ? 0.72 : 1;
    let hop = 0;
    if (plan.hopT) { plan.hopT -= dt; hop = plan.hopT > 0 ? Math.sin(Math.PI * (1 - plan.hopT / 0.55)) * 0.55 : 0; if (plan.hopT <= 0) plan.hopT = 0; }
    e.root.position.set(e.x, hop + (e.y ?? 0) + (moving ? Math.abs(Math.cos(stride)) * 0.06 : 0), e.z);
    // faces what it shoots at when that is near enough to matter, else the way it walks
    if (has && dist < reach) e.root.rotation.y = Math.atan2(tx - e.x, tz - e.z);
    else if (moving) e.root.rotation.y = Math.atan2(e.x - wasX, e.z - wasZ);
    e.torso.rotation.z = moving ? Math.sin(stride) * 0.05 : 0;
    e.kick *= Math.exp(-dt * 16);
    e.aimG.rotation.x = -e.kick * 0.1 + 0.9 * Math.min(1, e.reload * 6);
    e.aimG.position.z = 0.12 - e.kick * 0.05;
    // (posing is the heaviest work: far soldiers are posed every second or fourth frame)
    const every = e.dist < NEAR_POSE ? 1 : e.dist < FAR_POSE ? (touch ? 3 : 2) : touch ? 6 : 4;
    if ((frame + e.root.id) % every === 0) e.root.updateMatrixWorld(true);

    // (the guards on both floors do not stand idle: with nothing in view they go to a lookout, and turn on whoever comes in)
    if (plan.post && !plan.mg && !plan.climb && plan.seat !== undefined && !onBalcony(GARRISON[plan.seat]) && !finale && clock >= (plan.relocIn ?? 0)) {
      plan.relocIn = clock + 2.5 + Math.random() * 2.5;
      if (plan.blind || !e.tgt) relocate(e, plan);
    }
    const rate = RATE * (plan.post && besieged[e.team] ? ALARM : 1);
    e.fireIn -= dt;
    if ((e.y ?? 0) < -0.3) return; // still down the hatch
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { e.reload = 0; e.mag = plan.mg ? MG_MAG : FOE_MAG; e.fireIn = 0.25 + Math.random() * 0.5; } }
    else if (e.fireIn <= 0 && has && dist < reach && !clearTo(e, tx, e.tp ? eye.y - 0.18 : chest(e.tgt!), tz)) {
      // a wall in the way: hold fire, look for someone else and move on
      plan.blind = true;
      e.fireIn = 0.35 + Math.random() * 0.3; e.reT = Math.min(e.reT, 0.6);
      e.mv = Math.random() < 0.5 ? 2 : 3; e.mvT = 1.2;
    } else if (e.fireIn <= 0 && has && dist < reach) {
      plan.blind = false;
      // (from the headquarters they rain them down far oftener)
      const holding = plan.post && !plan.rear && (besieged[e.team] || !e.y), next = holding ? defNadeIn : nadeIn;
      if (clock >= next[e.team] && dist > NADE_NEAR && dist < NADE_FAR && !plan.mg && !plan.snipe && !(e.tgt && (e.tgt.y ?? 0) > 1.5 && (e.y ?? 0) < 2) && Math.random() < (holding || (!e.tp && e.tgt && plans.get(e.tgt)?.cover?.there) ? 0.3 : 0.12)) {
        next[e.team] = clock + (holding ? DEF_NADE_EVERY : NADE_EVERY) * (0.6 + Math.random() * 0.8);
        lobAt(e, tx + (Math.random() - 0.5) * 4, e.tp ? Math.max(0, eye.y - 1.6) : e.tgt?.y ?? 0, tz + (Math.random() - 0.5) * 4);
        e.kick = 1;
      }
      fire(e, now, eye, hooks, tx, tz);
      e.burstLeft -= 1;
      if ((limited || plan.mg) && --e.mag <= 0) { e.reload = (FOE_RELOAD + Math.random() * 0.9) / rate; e.burstLeft = 0; }
      else if (plan.snipe) { e.burstLeft = 0; e.fireIn = 7 + Math.random() * 6; } // aimed, one at a time
      else if (!gun.auto && !plan.mg) { e.burstLeft = 0; e.fireIn = (60 / gun.rpm) * (1 + Math.random() * 0.7) / rate; } // a bolt-action or single-shot gun: one round at a time
      else if (e.burstLeft > 0) e.fireIn = plan.mg ? 0.07 : (0.08 + Math.random() * 0.05) / rate;
      else if (plan.mg) { e.burstLeft = 14 + Math.floor(Math.random() * 14); e.fireIn = (0.25 + Math.random() * 0.5) / rate; }
      else if (turn(e, plan) === -1) { e.burstLeft = 4 + Math.floor(Math.random() * 4); e.fireIn = (0.3 + Math.random() * 0.5) / rate; } // covering fire: longer, quicker bursts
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
    warp = 1;
    pending.length = 0;
    siege.clear(); siegeIn = 0; supportIn = SUPPORT_AT; wave = 0; besieged[0] = besieged[1] = false; squads.length = 0;
    for (const t of [0, 1]) { counter[t] = false; calm[t] = 0; rearNew[t] = false; attacking[t] = false; out[t] = false; waiting[t] = false; turtle[t] = false; holds[t] = false; }
    plans.clear(); grid.clear(); held[0] = held[1] = 0; winner = null; finale = false; allOut = false; lastDeath = 0;
    newsIn = 0; feed = []; said.clear();
    for (const a of [brought, mgKills, ...fallen]) a.fill(0);
    for (const e of list) { e.alive = false; e.root.visible = false; e.flash.visible = false; e.tgt = null; }
    tracers.clear();
    yours = null; youNest = -1;
    for (const side of mounted) for (const g of side.values()) g.gun.rotation.set(0, g.rest, 0);
    nades.clear(); nadeIn[0] = nadeIn[1] = defNadeIn[0] = defNadeIn[1] = 0; spotted[0].clear(); spotted[1].clear();
  };

  return {
    arm(g) { gun = g; },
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
      deploy(0, !s.watch);
      deploy(1, false);
      
      for (const e of list) if (e.alive) e.root.updateMatrixWorld(true);
      crowd.draw(list);
    },
    blockRay,
    clear() { walls.group.visible = false; guns.visible = false; reset(); crowd.draw(list); },
    take(eye) {
      let best: Enemy | null = null, bd = Infinity;
      // (at a window of the third floor, you take a sniper's place)
      for (const e of mine) {
        if (!e.alive || !plans.get(e)?.snipe) continue;
        const d = Math.hypot(e.x - eye.x, e.z - eye.z);
        if (d < 6 && d < bd && Math.abs(eye.y - ((e.y ?? 0) + 1.6)) < 7) { bd = d; best = e; }
      }
      // the living soldier of yours nearest to where you look from, whatever its post
      if (!best) for (const e of mine) { const d = e.alive ? Math.hypot(e.x - eye.x, e.z - eye.z) : Infinity; if (d < bd) { bd = d; best = e; } }
      if (!best) return null;
      const sniper = !!plans.get(best)?.snipe;
      youNest = sniper ? plans.get(best)!.nest ?? -1 : -1;
      best.alive = false; best.root.visible = false; best.flash.visible = false;
      alive[0]--;
      return { x: best.x, z: best.z, y: best.y ?? 0, hp: best.hp, sniper };
    },
    leave(x, z, hp, y = 0) {
      // (left up on an upper floor, it stays there)
      // (left at a third-floor window, it is a sniper again)
      let nest = 0;
      if (y > 6) for (let i = 1; i < SNIPERS; i++) if (Math.abs(SNIPE_X[i] - x) < Math.abs(SNIPE_X[nest] - x)) nest = i;
      youNest = -1;
      spawnOne(0, x, z, y, y > 6 ? { post: true, go: 0, way: [], grp: 4, snipe: true, nest, home: { kind: "post", x: SNIPE_X[nest], l: SNIPE_L, up: true, top: true } } : { post: y > 0.5, go: 0, way: [], grp: 0 });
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
    warp(k) { warp = k; },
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
      for (const e of list) {
        if (!e.alive) continue;
        // (on a phone the far field is thought through less often, with the time it missed: the men at the posts and near you keep every frame)
        if (touch && e.dist > 60) {
          const p = plans.get(e);
          if (p && !p.post && !p.climb && !p.entry) {
            p.lag = (p.lag ?? 0) + dt;
            if ((frame + e.root.id) % (e.dist > 120 ? 3 : 2)) continue;
            const d = p.lag; p.lag = 0;
            step(e, d, now, eye, hooks, playerAlive);
            continue;
          }
        }
        step(e, dt, now, eye, hooks, playerAlive);
      }
      if (!finale) holding(dt, eye, playerAlive);
      lastStand();
      if (finale) flushOut();
      if ((siegeIn -= dt) <= 0) { siegeIn = 0.4; siege.update(plans, clock); }
      if ((newsIn -= dt) <= 0) { newsIn = 1; report(playerAlive); }
      if (clock > TIME_LIMIT && winner === null) winner = alive[0] + (playerAlive ? 1 : 0) >= alive[1] ? 0 : 1;
      crowd.draw(list);
      tracers.update(dt, eye);
      nades.update(dt);
      for (let i = pending.length - 1; i >= 0; i--) {
        if (!pending[i] || pending[i].at > now) continue;
        const [p] = pending.splice(i, 1);
        if (p.you) { if (p.hit) hooks.hurt(p.dmg, p.from); else hooks.whiz(); }
        else if (p.tgt && p.tgt.alive) { p.tgt.hp -= p.dmg * soak(p.tgt); if (p.tgt.hp <= 0) { if (p.mg) mgKills[p.team]++; die(p.tgt, "body", p.dir, now); } }
      }
    },
    live: () => theirs.filter((e) => e.alive).flatMap((e) => e.hits),
    damage(e, zone, dirIn, now, power = 1) {
      // your round does what anyone's does: DAMAGE, twice that to the head (a heavy rifle's, `power` times that)
      e.hp -= (zone === "head" ? WAR_DAMAGE * 2 : WAR_DAMAGE) * soak(e) * power;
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
    report: () => ({ reinforcements: [brought[0], brought[1]], guns: [mgKills[0], mgKills[1]], fallen: [[...fallen[0]], [...fallen[1]]] }),
    minimap(ctx, w, h, x, z, dx, dz) {
      // your side at the bottom
      const px = (v: number) => ((v + HALF_X) / (HALF_X * 2)) * w, py = (v: number) => ((v - (MID_Z - BACK_U)) / (BACK_U * 2)) * h, unit = w / (HALF_X * 2);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(232,230,225,0.45)";
      ctx.lineWidth = 1;
      for (const t of [0, 1]) ctx.strokeRect(px(-15), py(sideZ(t, t === 0 ? HQ_U : HQ_U + 20)), 30 * unit, 20 * unit);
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
      tracers.dispose();
      nades.dispose();
      kit.dispose();
    },
  };
}
