import * as THREE from "three";
import { createKit, DAMAGE, WAR_HP, type BattleSetup, type Burst, type Enemy, type Fight, type Hooks, type March, type Sector } from "./battle";

/**
 * Team battle, in the open: your side (bone, you one of them) against theirs (red). Nobody takes cover. Every soldier
 * picks the nearest soldier of the other side, runs until it is in range, sways, and fires in bursts. Everyone is alike:
 * WAR_HP of health, DAMAGE a round (twice that to the head), one aim. `mine` is your side's size (you one of it),
 * `total` theirs.
 */

const TRACER_SPEED = 230, TRACER_TAIL = 7;
const FOE_MAG = 30, FOE_RELOAD = 2.6;
/** the open arena's half-width (m): no side walls, just a floor and the fog */
export const ARENA_X = 40;
/** where you stand at the start (z), level with your side's front rank */
export const WAR_START_Z = -8;
const KEEP_OFF_YOU = 1.6; // no soldier of either side stands closer than this to you (m)
const HIT = 6; // scales every soldier's chance to hit, both sides alike: higher makes a shorter battle
const HEADS = 0.15; // the share of landed rounds that find the head
const HEAR = 45; // they hear your rifle this far off (m)
const LAST = 5; // with this few left on a side, everyone sees all round
const CAPACITY = 100; // the largest side
const SECTOR_HALF = 0.18; // the centre sector is this far either side of where you looked (rad); left and right are the rest
const URGENT = 12; // whatever the order, an enemy this close (m) is dealt with first
const SHIFT = 14; // "go left" and "go right" move your side this far (m), each time ordered
/**
 * What an order does to your side's aim, set from simulated battles so that at even numbers a good order helps and none
 * wins by itself (a side standing its ground already has the better of one walking into it).
 */
export const TUNE = {
  aim: { free: 1, attack: 0.92, hold: 0.97, follow: 0.78, back: 0.78, left: 0.97, right: 0.97 } as Record<March, number>,
  focusAim: 1.14, // firing into the ordered sector
  focusBias: 1.4, // how much farther an enemy outside it seems: a near one is still taken first
};
/** the ways a soldier moves, as [toward the target, across it (+ to its right)]; the sideways ones come up twice */
const MOVES: [number, number][] = [[1, 0], [-0.8, 0], [0, -1], [0, 1], [0, -1], [0, 1], [0.7, -0.7], [0.7, 0.7], [-0.6, -0.7], [-0.6, 0.7], [0, 0]];
const VIEW_COS = Math.cos(1.22); // half of a ~140° field of view
const SENSE = 5; // closer than this (m), it notices you whichever way it faces
const RATE = 1.1; // how soon everyone fires again: one rate for both sides
const APART = 4.5; // soldiers keep this far from each other (m)
const REACH = 200; // fires at targets no farther than this (m): the whole arena
const MUZZLE = new THREE.Vector3(0.06, 1.2, 1.0);

type Shot = { at: number; hit: boolean; dmg: number; you: boolean; from: THREE.Vector3; dir: THREE.Vector3; tgt: Enemy | null };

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
        p.mesh.count = p.lineGeo.instanceCount = p.n;
        p.mesh.visible = p.lines.visible = p.n > 0;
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
  // the soldiers are built as a round needs them, and kept
  const list: Enemy[] = [], mine: Enemy[] = [], theirs: Enemy[] = [];
  const ensure = (perSide: number) => {
    while (mine.length < perSide) { const e = kit.makeSoldier(0, true); scene.add(e.flash); mine.push(e); list.push(e); }
    while (theirs.length < perSide) { const e = kit.makeSoldier(1, true); scene.add(e.flash); theirs.push(e); list.push(e); }
  };

  // tracers: red for them, pale blue for your side
  const tracerGeo = (() => {
    const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.fill(p.getY(i) > 0 ? 2.2 : 0, i * 3, i * 3 + 3);
    return g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  })();
  const mats = [0x8fd0ff, 0xff3a2a].map((color) => new THREE.MeshBasicMaterial({ color, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  type Tracer = { l: THREE.Mesh; o: THREE.Vector3; d: THREE.Vector3; len: number; t: number; on: boolean };
  const pools = [0, 1].map((team) => ({
    next: 0,
    items: Array.from({ length: touch ? 60 : 130 }, (): Tracer => {
      const l = new THREE.Mesh(tracerGeo, mats[team]);
      l.frustumCulled = false; l.visible = false;
      scene.add(l);
      return { l, o: new THREE.Vector3(), d: new THREE.Vector3(), len: 0, t: 0, on: false };
    }),
  }));
  const pending: Shot[] = [];
  // your orders to your side (you still give them after you fall, from the free camera)
  let march: March = "free", sector: Sector | null = null;
  const from0 = { x: 0, z: 0, yaw: 0 };
  let followYaw = 0; // where you looked as you called them to you
  const goals = new Map<Enemy, { x: number; z: number }>(); // where "go left / right" takes each of yours
  const sectorOf = (x: number, z: number): Sector => {
    const dx = x - from0.x, dz = z - from0.z, sin = Math.sin(from0.yaw), cos = Math.cos(from0.yaw);
    const a = Math.atan2(dx * cos - dz * sin, -dx * sin - dz * cos);
    return a < -SECTOR_HALF ? "left" : a > SECTOR_HALF ? "right" : "center";
  };

  let limited = false;
  let cfg: BattleSetup = { total: 25, alive: 12, aim: "veteran", war: true };
  const spawned = [0, 0], alive = [0, 0];
  let kills = 0;
  let clock = 0; // seconds into the round: the standoff closes as it goes
  const yAxis = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), aimAt = new THREE.Vector3(), muzzle = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  /** each side's soldiers (yours without you): `mine` is your side's size, you one of it, `total` is theirs */
  const sizeOf = (team: number) => (team === 0 ? Math.max(0, (cfg.mine ?? cfg.total) - (cfg.watch ? 0 : 1)) : cfg.total);

  /** soldier `i` of `n` on a side: a spread-out block of ranks (4 m across, 4 m deep), your front rank level with you, theirs far off */
  function spawnOne(team: number, i: number, n: number) {
    const pool = team === 0 ? mine : theirs;
    const e = pool.find((x) => !x.alive);
    if (!e) return;
    const frontZ = team === 0 ? WAR_START_Z - 3 : -88;
    const cols = Math.min(16, Math.max(4, Math.ceil(Math.sqrt(n * 2))));
    const col = i % cols, rank = Math.floor(i / cols);
    const z = frontZ + (team === 0 ? 1 : -1) * rank * 4 + (Math.random() - 0.5) * 1.6;
    e.x = (col - (cols - 1) / 2) * 4 + (Math.random() - 0.5) * 1.6; e.z = z;
    e.alive = true; e.hp = WAR_HP; e.t = Math.random() * 6; e.kick = 0;
    // (everyone is made exactly alike: one health, one aim, one rate of fire, one pace)
    e.stop = 30 + Math.random() * 14;
    e.speed = 4.2 + Math.random() * 1.8;
    e.amp = 1.2 + Math.random() * 2; e.w = 1 + Math.random() * 1.5; e.ph = Math.random() * Math.PI * 2;
    e.fireIn = 1.2 + Math.random() * 1.8; e.burstLeft = 0; e.flashT = 0;
    e.mag = Math.round(FOE_MAG * (0.6 + Math.random() * 0.4)); e.reload = 0;
    e.tgt = null; e.tp = false; e.reT = 0;
    e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = Math.random() * 2;
    e.flash.visible = false;
    e.heard = 0;
    e.root.visible = true;
    e.root.position.set(e.x, 0, e.z);
    e.root.rotation.y = team === 0 ? Math.PI : 0; // (a soldier faces +z at rest: your side looks down the range, theirs at you)
    spawned[team]++; alive[team]++;
  }

  /** a soldier goes down: its pieces fly along the round */
  function die(e: Enemy, zone: "head" | "body", dirIn: THREE.Vector3, now: number) {
    e.alive = false; e.root.visible = false; e.flash.visible = false;
    alive[e.team]--;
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

  function pick(e: Enemy, eye: THREE.Vector3, playerAlive: boolean) {
    let best: Enemy | null = null, bd = Infinity, you = false;
    const ordered = e.team === 0 ? sector : null;
    for (const u of list) {
      if (!u.alive || u.team === e.team) continue;
      const near = Math.hypot(u.x - e.x, u.z - e.z);
      let d = near * (0.65 + Math.random() * 0.7); // loosely the nearest: they do not all pick the same one
      // under a fire order: lean toward the ordered sector, but never pass up a much nearer threat
      if (ordered && near >= URGENT && sectorOf(u.x, u.z) !== ordered) d *= TUNE.focusBias;
      if (d < bd) { bd = d; best = u; }
    }
    if (e.team === 1 && playerAlive && sees(e, eye)) {
      const d = Math.hypot(eye.x - e.x, eye.z - e.z) * (0.85 + Math.random() * 0.3); // you are one soldier of your side like any other
      if (d < bd) { bd = d; best = null; you = true; }
    }
    // nobody else left to shoot at: go and find you
    if (!best && playerAlive && e.team === 1) you = true;
    e.tgt = best; e.tp = you; e.reT = 1 + Math.random() * 1.6;
  }

  function fire(e: Enemy, now: number, eye: THREE.Vector3, hooks: Hooks, tx: number, tz: number, aimed = 1) {
    e.root.updateMatrixWorld(true);
    muzzle.copy(MUZZLE);
    e.root.localToWorld(muzzle);
    const dist = Math.hypot(tx - e.x, tz - e.z);
    // one chance for everyone, whoever fires and whoever is aimed at (you included): a few percent far off, climbing as it closes
    // (low far off and rising as it closes: a firefight of a couple of minutes, not seconds)
    const p = Math.min(0.6, (0.004 + 0.12 * Math.exp(-dist / 12)) * HIT * aimed);
    if (e.tp) { aimAt.copy(eye); aimAt.y -= 0.18; } else aimAt.set(tx, 1.15, tz);
    const hit = Math.random() < p;
    const dmg = Math.random() < HEADS ? DAMAGE * 2 : DAMAGE;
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
    if (!hit) len += 30;
    const pool = pools[e.team];
    const tr = pool.items[pool.next];
    pool.next = (pool.next + 1) % pool.items.length;
    tr.o.copy(muzzle); tr.d.copy(dir); tr.len = len; tr.t = 0; tr.on = true;
    tr.l.quaternion.setFromUnitVectors(yAxis, dir);
    tr.l.position.copy(muzzle); tr.l.scale.setScalar(0.0001);
    tr.l.visible = true;
    if (e.tp) { if (hit || close) pending.push({ at: now + travel / TRACER_SPEED, hit, dmg, you: true, from: e.root.position.clone(), dir: dir.clone(), tgt: null }); }
    else if (hit && e.tgt) pending.push({ at: now + travel / TRACER_SPEED, hit, dmg, you: false, from: e.root.position.clone(), dir: dir.clone(), tgt: e.tgt });
    e.flash.position.copy(muzzle);
    e.flash.visible = true; e.flashT = 0.06; e.kick = 1;
    const far = Math.hypot(e.x - eye.x, e.z - eye.z);
    e.flash.scale.setScalar(0.45 + far * 0.012);
    hooks.shot(far, e.team === 0);
  }

  function step(e: Enemy, dt: number, now: number, eye: THREE.Vector3, hooks: Hooks, playerAlive: boolean) {
    e.t += dt;
    e.reT -= dt;
    if (e.reT <= 0 || (!e.tp && (!e.tgt || !e.tgt.alive)) || (e.tp && (!playerAlive || (!sees(e, eye) && alive[0] > 0)))) pick(e, eye, playerAlive);
    const has = e.tp || !!e.tgt;
    const tx = e.tp ? eye.x : e.tgt ? e.tgt.x : e.x;
    const tz = e.tp ? eye.z : e.tgt ? e.tgt.z : e.z - (e.team === 0 ? 1 : -1);
    let dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz) || 1;
    // the standoff tightens with time, so a long fight comes to a head instead of stalling
    const hold = Math.max(14, e.stop - clock * 0.3);
    let moving = false;
    const order: March = e.team === 0 ? march : "free";
    if (order === "hold") {
      // stand fast
    } else if (order === "follow") {
      // each to its own place beside and behind you (the front is left clear for your rifle)
      const i = mine.indexOf(e), a = followYaw + Math.PI + (((i * 0.618) % 1) - 0.5) * 3.8, r = 4 + 2.6 * Math.sqrt(i);
      const gx = eye.x - Math.sin(a) * r - e.x, gz = eye.z - Math.cos(a) * r - e.z, g = Math.hypot(gx, gz);
      if (g > 1.5) { const k = Math.min(g, e.speed * dt) / g; e.x += gx * k; e.z += gz * k; moving = true; }
    } else if (order === "left" || order === "right") {
      // shift across, then stand there and fire
      const to = goals.get(e);
      if (to) {
        const gx = to.x - e.x, gz = to.z - e.z, g = Math.hypot(gx, gz);
        if (g > 1) { const k = Math.min(g, e.speed * dt) / g; e.x += gx * k; e.z += gz * k; moving = true; } else goals.delete(e);
      }
    } else if (order === "back") {
      // back toward your own end, still facing what they shoot at
      if (e.z < 14) { e.z += e.speed * 0.8 * dt; moving = true; }
    } else if (!has) {
      // nothing to shoot at: march on the other end
      e.z += (e.team === 0 ? -1 : 1) * e.speed * 0.8 * dt;
      moving = true;
    } else {
      // free movement: every few seconds a soldier picks its own way: on, back, to either side, or on a diagonal, or stands
      e.mvT -= dt;
      if (e.mvT <= 0) { e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = 1 + Math.random() * 2.5; }
      let [rho, tau] = MOVES[e.mv];
      if (order === "attack") { rho = 1; tau *= 0.35; }
      // a pull toward the standoff band: far off it presses on, too close it gives ground, and never walks into them
      const off = Math.max(-1, Math.min(1, (dist - (order === "attack" ? 12 : hold)) / 18));
      rho = order === "attack" ? off : rho * 0.6 + off * 0.9;
      if (dist < 10) rho = Math.min(rho, -0.6);
      const m = Math.hypot(rho, tau);
      if (m > 1) { rho /= m; tau /= m; }
      const ux = dx / dist, uz = dz / dist, sp = e.speed * 0.85;
      e.x += (ux * rho - uz * tau) * sp * dt;
      e.z += (uz * rho + ux * tau) * sp * dt;
      moving = Math.hypot(rho, tau) > 0.15;
    }
    dx = tx - e.x; dz = tz - e.z; dist = Math.hypot(dx, dz) || 1;
    // keep apart from each other and from you
    for (const u of list) {
      if (u === e || !u.alive) continue;
      const ax = e.x - u.x, az = e.z - u.z, d2 = ax * ax + az * az;
      if (d2 < APART * APART && d2 > 1e-6) { const d = Math.sqrt(d2), k = ((APART - d) / d) * Math.min(1, dt * 5); e.x += ax * k * 0.5; e.z += az * k * 0.5; }
    }
    const ex = e.x - eye.x, ez = e.z - eye.z, ed = Math.hypot(ex, ez) || 1;
    if (playerAlive && ed < KEEP_OFF_YOU) { e.x = eye.x + (ex / ed) * KEEP_OFF_YOU; e.z = eye.z + (ez / ed) * KEEP_OFF_YOU; }
    e.x = Math.max(-ARENA_X, Math.min(ARENA_X, e.x));
    e.z = Math.max(-112, Math.min(16, e.z));
    e.dist = Math.hypot(e.x - eye.x, e.z - eye.z);

    const stride = e.t * e.speed * 1.9;
    const swing = moving ? Math.sin(stride) * 0.8 : Math.sin(e.t * 1.7) * 0.06;
    e.legL.rotation.x = swing; e.legR.rotation.x = -swing;
    e.root.position.set(e.x, moving ? Math.abs(Math.cos(stride)) * 0.06 : 0, e.z);
    e.root.rotation.y = Math.atan2(tx - e.x, tz - e.z);
    e.torso.rotation.z = moving ? Math.sin(stride) * 0.05 : 0;
    e.kick *= Math.exp(-dt * 16);
    e.aimG.rotation.x = -e.kick * 0.1 + 0.9 * Math.min(1, e.reload * 6);
    e.aimG.position.z = 0.12 - e.kick * 0.05;
    e.root.updateMatrixWorld(true);

    const rate = RATE;
    e.fireIn -= dt;
    if (e.reload > 0) { e.reload -= dt; if (e.reload <= 0) { e.reload = 0; e.mag = FOE_MAG; e.fireIn = 0.25 + Math.random() * 0.5; } }
    else if (e.fireIn <= 0 && has && dist < REACH) {
      const focus = e.team === 0 && sector && e.tgt && sectorOf(e.tgt.x, e.tgt.z) === sector ? TUNE.focusAim : 1;
      fire(e, now, eye, hooks, tx, tz, TUNE.aim[order] * focus);
      e.burstLeft -= 1;
      if (limited && --e.mag <= 0) { e.reload = (FOE_RELOAD + Math.random() * 0.9) / rate; e.burstLeft = 0; }
      else if (e.burstLeft > 0) e.fireIn = (0.08 + Math.random() * 0.05) / rate;
      else { e.burstLeft = 2 + Math.floor(Math.random() * 3); e.fireIn = (0.55 + Math.random() * 1.2) / rate; }
    }
    if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) e.flash.visible = false; }
  }

  const reset = () => {
    pending.length = 0;
    for (const e of list) { e.alive = false; e.root.visible = false; e.flash.visible = false; e.tgt = null; }
    for (const p of pools) for (const t of p.items) { t.on = false; t.l.visible = false; }
  };

  return {
    begin(s, limitedAmmo = false) {
      cfg = s; limited = limitedAmmo;
      march = "free"; sector = null;
      goals.clear();
      spawned[0] = spawned[1] = alive[0] = alive[1] = 0; kills = 0;
      ensure(Math.max(sizeOf(0), sizeOf(1)));
      reset();
      // everyone appears at once, both sides together
      clock = 0;
      for (const team of [0, 1]) for (let i = 0; i < sizeOf(team); i++) spawnOne(team, i, sizeOf(team));
      for (const e of list) if (e.alive) e.root.updateMatrixWorld(true);
      crowd.draw(list);
    },
    blockRay: () => null,
    clear() { reset(); crowd.draw(list); },
    take(eye) {
      let best: Enemy | null = null, bd = Infinity;
      for (const e of mine) { const d = e.alive ? Math.hypot(e.x - eye.x, e.z - eye.z) : Infinity; if (d < bd) { bd = d; best = e; } }
      if (!best) return null;
      best.alive = false; best.root.visible = false; best.flash.visible = false;
      alive[0]--;
      return { x: best.x, z: best.z, hp: best.hp };
    },
    leave(x, z, hp) {
      const e = mine.find((u) => !u.alive);
      if (!e) return;
      spawnOne(0, 0, 1);
      e.x = x; e.z = z; e.hp = hp; e.root.position.set(x, 0, z);
    },
    command(m, sec, eye, yaw, moved) {
      if (moved) {
        goals.clear();
        if (m === "left" || m === "right") {
          // left and right as you look now
          const k = m === "right" ? SHIFT : -SHIFT, dx = Math.cos(yaw) * k, dz = -Math.sin(yaw) * k;
          for (const e of mine) if (e.alive) goals.set(e, { x: Math.max(-ARENA_X, Math.min(ARENA_X, e.x + dx)), z: Math.max(-112, Math.min(16, e.z + dz)) });
        }
      }
      if (sec && sec !== sector) { from0.x = eye.x; from0.z = eye.z; from0.yaw = yaw; }
      if (m === "follow" && march !== "follow") followYaw = yaw;
      march = m; sector = sec;
      for (const e of mine) if (e.alive) e.reT = Math.min(e.reT, Math.random() * 0.5); // word gets round in half a second
    },
    alert(eye) {
      for (const e of theirs) {
        if (!e.alive || Math.hypot(eye.x - e.x, eye.z - e.z) > HEAR) continue;
        if (e.heard <= clock) e.reT = Math.min(e.reT, 0.2 + Math.random() * 0.6); // it takes a moment to turn on you
        e.heard = clock + 4;
      }
    },
    update(dt, now, eye, hooks, _moving: number | undefined, playerAlive = true) {
      clock += dt;
      for (const e of list) if (e.alive) step(e, dt, now, eye, hooks, playerAlive);
      crowd.draw(list);
      for (const pool of pools) for (const t of pool.items) {
        if (!t.on) continue;
        t.t += dt;
        const travel = TRACER_SPEED * t.t, head = Math.min(travel, t.len), tail = Math.max(0, travel - TRACER_TAIL);
        if (tail >= t.len) { t.on = false; t.l.visible = false; continue; }
        tv.copy(t.o).addScaledVector(t.d, (head + tail) / 2);
        const r = 0.006 + eye.distanceTo(tv) * 0.0009;
        t.l.position.copy(tv);
        t.l.scale.set(r, Math.max(head - tail, 0.01), r);
      }
      for (let i = pending.length - 1; i >= 0; i--) {
        if (!pending[i] || pending[i].at > now) continue;
        const [p] = pending.splice(i, 1);
        if (p.you) { if (p.hit) hooks.hurt(p.dmg, p.from); else hooks.whiz(); }
        else if (p.tgt && p.tgt.alive) { p.tgt.hp -= p.dmg; if (p.tgt.hp <= 0) die(p.tgt, "body", p.dir, now); }
      }
    },
    live: () => theirs.filter((e) => e.alive).flatMap((e) => e.hits),
    damage(e, zone, dirIn, now) {
      // your round does what anyone's does: DAMAGE, twice that to the head
      e.hp -= zone === "head" ? DAMAGE * 2 : DAMAGE;
      if (e.hp > 0) return false;
      die(e, zone, dirIn, now);
      return true;
    },
    left: () => cfg.total - kills,
    onField: () => alive[0] + alive[1],
    kills: () => kills,
    total: () => cfg.total,
    mates: () => alive[0],
    matesOf: () => sizeOf(0),
    dispose() {
      for (const e of list) scene.remove(e.flash);
      crowd.dispose();
      for (const p of pools) for (const t of p.items) scene.remove(t.l);
      kit.dispose();
      [tracerGeo, ...mats].forEach((d) => d.dispose());
    },
  };
}
