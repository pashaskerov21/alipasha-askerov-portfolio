import * as THREE from "three";
import { createKit, DAMAGE, ENEMY_HP, type BattleSetup, type Burst, type Enemy, type Fight, type Hooks } from "./battle";

/**
 * Team battle, in the open: your side (bone, you one of them) against theirs (red). Nobody takes cover. Every soldier
 * picks the nearest soldier of the other side, runs until it is in range, sways, and fires in bursts; a round that lands
 * takes DAMAGE off a soldier's 10 health, so one drops it. Their side also sees you, but they weigh you as farther than you
 * are, so only the nearest few pick you out of the crowd. `total` is each side's size, you one of yours.
 */

const TRACER_SPEED = 230, TRACER_TAIL = 7;
const FOE_MAG = 30, FOE_RELOAD = 2.6;
/** the open arena's half-width (m): no side walls, just a floor and the fog */
export const ARENA_X = 40;
/** where you stand at the start (z), level with your side's front rank */
export const WAR_START_Z = -8;
const KEEP_OFF_YOU = 1.6; // no soldier of either side stands closer than this to you (m)
const FOE_HP = 20; // their soldiers take two rounds to drop (yours one): you alone cannot empty their side in seconds
const FOE_EDGE = 1.5; // their hit chance against yours: 1 is equal; raise it if they still lose, lower it if you start to lose
/** the ways a soldier moves, as [toward the target, across it (+ to its right)]; the sideways ones come up twice */
const MOVES: [number, number][] = [[1, 0], [-0.8, 0], [0, -1], [0, 1], [0, -1], [0, 1], [0.7, -0.7], [0.7, 0.7], [-0.6, -0.7], [-0.6, 0.7], [0, 0]];
const VIEW_COS = Math.cos(1.22); // half of a ~140° field of view
const SENSE = 5; // closer than this (m), it notices you whichever way it faces
const RATE = 1.1; // how soon everyone fires again: one rate for both sides
const APART = 4.5; // soldiers keep this far from each other (m)
const REACH = 90; // fires at targets no farther than this (m)
const MUZZLE = new THREE.Vector3(0.06, 1.2, 1.0);

type Shot = { at: number; hit: boolean; you: boolean; from: THREE.Vector3; dir: THREE.Vector3; tgt: Enemy | null };

export function createWar(scene: THREE.Scene, touch: boolean, burst: Burst, burstSeg: number): Fight {
  const kit = createKit(scene);
  // the soldiers are built as a round needs them, and kept
  const list: Enemy[] = [], mine: Enemy[] = [], theirs: Enemy[] = [];
  const ensure = (perSide: number) => {
    while (mine.length < perSide) { const e = kit.makeSoldier(0); mine.push(e); list.push(e); }
    while (theirs.length < perSide) { const e = kit.makeSoldier(1); theirs.push(e); list.push(e); }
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
    items: Array.from({ length: touch ? 40 : 70 }, (): Tracer => {
      const l = new THREE.Mesh(tracerGeo, mats[team]);
      l.frustumCulled = false; l.visible = false;
      scene.add(l);
      return { l, o: new THREE.Vector3(), d: new THREE.Vector3(), len: 0, t: 0, on: false };
    }),
  }));
  const pending: Shot[] = [];

  let limited = false;
  let cfg: BattleSetup = { total: 25, alive: 12, aim: "veteran", war: true };
  const spawned = [0, 0], alive = [0, 0];
  let kills = 0, alliesDown = 0;
  let clock = 0; // seconds into the round: the standoff closes as it goes
  const yAxis = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), aimAt = new THREE.Vector3(), muzzle = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3();
  /** each side's soldiers (yours without you): `mine` is your side's size, you one of it, `total` is theirs */
  const sizeOf = (team: number) => (team === 0 ? Math.max(0, (cfg.mine ?? cfg.total) - 1) : cfg.total);

  /** soldier `i` of `n` on a side: a spread-out block of ranks (4 m across, 4 m deep), your front rank level with you, theirs far off */
  function spawnOne(team: number, i: number, n: number) {
    const pool = team === 0 ? mine : theirs;
    const e = pool.find((x) => !x.alive);
    if (!e) return;
    const frontZ = team === 0 ? WAR_START_Z - 3 : -88;
    const cols = Math.min(13, Math.max(4, Math.ceil(Math.sqrt(n * 2))));
    const col = i % cols, rank = Math.floor(i / cols);
    const z = frontZ + (team === 0 ? 1 : -1) * rank * 4 + (Math.random() - 0.5) * 1.6;
    e.x = (col - (cols - 1) / 2) * 4 + (Math.random() - 0.5) * 1.6; e.z = z;
    e.alive = true; e.hp = team === 1 ? FOE_HP : ENEMY_HP; e.t = Math.random() * 6; e.kick = 0;
    // (everyone is made exactly alike: one health, one aim, one rate of fire, one pace)
    e.stop = 30 + Math.random() * 14;
    e.speed = 4.2 + Math.random() * 1.8;
    e.amp = 1.2 + Math.random() * 2; e.w = 1 + Math.random() * 1.5; e.ph = Math.random() * Math.PI * 2;
    e.fireIn = 1.2 + Math.random() * 1.8; e.burstLeft = 0; e.flashT = 0;
    e.mag = Math.round(FOE_MAG * (0.6 + Math.random() * 0.4)); e.reload = 0;
    e.tgt = null; e.tp = false; e.reT = 0;
    e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = Math.random() * 2;
    e.flash.visible = false;
    e.root.visible = true;
    e.root.position.set(e.x, 0, e.z);
    e.root.rotation.y = team === 0 ? Math.PI : 0; // (a soldier faces +z at rest: your side looks down the range, theirs at you)
    spawned[team]++; alive[team]++;
  }

  /** a soldier goes down: its pieces fly along the round */
  function die(e: Enemy, zone: "head" | "body", dirIn: THREE.Vector3, now: number) {
    e.alive = false; e.root.visible = false; e.flash.visible = false;
    alive[e.team]--;
    if (e.team === 1) kills++; else alliesDown++;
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

  /** a soldier sees you only in front of it (about 140° across), or if you are right on top of it; come at it from the side or behind and it does not know you are there */
  function sees(e: Enemy, eye: THREE.Vector3) {
    const dx = eye.x - e.x, dz = eye.z - e.z, d = Math.hypot(dx, dz) || 1;
    if (d < SENSE) return true;
    const a = e.root.rotation.y;
    return (dx * Math.sin(a) + dz * Math.cos(a)) / d > VIEW_COS;
  }

  function pick(e: Enemy, eye: THREE.Vector3, playerAlive: boolean) {
    let best: Enemy | null = null, bd = Infinity, you = false;
    for (const u of list) {
      if (!u.alive || u.team === e.team) continue;
      const d = Math.hypot(u.x - e.x, u.z - e.z) * (0.65 + Math.random() * 0.7); // loosely the nearest: they do not all pick the same one
      if (d < bd) { bd = d; best = u; }
    }
    if (e.team === 1 && playerAlive && sees(e, eye)) {
      const d = Math.hypot(eye.x - e.x, eye.z - e.z) * (0.85 + Math.random() * 0.3); // you are one soldier of your side like any other
      if (d < bd) { bd = d; best = null; you = true; }
    }
    e.tgt = best; e.tp = you; e.reT = 1 + Math.random() * 1.6;
  }

  function fire(e: Enemy, now: number, eye: THREE.Vector3, hooks: Hooks, tx: number, tz: number) {
    e.root.updateMatrixWorld(true);
    muzzle.copy(MUZZLE);
    e.root.localToWorld(muzzle);
    const dist = Math.hypot(tx - e.x, tz - e.z);
    // one chance for everyone, whoever fires and whoever is aimed at (you included): a few percent far off, climbing as it closes
    // (low far off and rising as it closes: a firefight of a couple of minutes, not seconds)
    // (their side shoots a little better than yours, to make up for you: one shooter who never misses on his own side)
    const p = Math.min(0.4, (0.004 + 0.12 * Math.exp(-dist / 12)) * (e.team === 1 ? FOE_EDGE : 1));
    if (e.tp) { aimAt.copy(eye); aimAt.y -= 0.18; } else aimAt.set(tx, 1.15, tz);
    const hit = Math.random() < p;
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
    if (e.tp) { if (hit || close) pending.push({ at: now + travel / TRACER_SPEED, hit, you: true, from: e.root.position.clone(), dir: dir.clone(), tgt: null }); }
    else if (hit && e.tgt) pending.push({ at: now + travel / TRACER_SPEED, hit, you: false, from: e.root.position.clone(), dir: dir.clone(), tgt: e.tgt });
    e.flash.visible = true; e.flashT = 0.06; e.kick = 1;
    const far = Math.hypot(e.x - eye.x, e.z - eye.z);
    e.flash.scale.setScalar(0.45 + far * 0.012);
    hooks.shot(far, e.team === 0);
  }

  function step(e: Enemy, dt: number, now: number, eye: THREE.Vector3, hooks: Hooks, playerAlive: boolean) {
    e.t += dt;
    e.reT -= dt;
    if (e.reT <= 0 || (!e.tp && (!e.tgt || !e.tgt.alive)) || (e.tp && (!playerAlive || !sees(e, eye)))) pick(e, eye, playerAlive);
    const has = e.tp || !!e.tgt;
    const tx = e.tp ? eye.x : e.tgt ? e.tgt.x : e.x;
    const tz = e.tp ? eye.z : e.tgt ? e.tgt.z : e.z - (e.team === 0 ? 1 : -1);
    let dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz) || 1;
    // the standoff tightens with time, so a long fight comes to a head instead of stalling
    const hold = Math.max(14, e.stop - clock * 0.12);
    let moving = false;
    if (!has) {
      // nothing to shoot at: march on the other end
      e.z += (e.team === 0 ? -1 : 1) * e.speed * 0.8 * dt;
      moving = true;
    } else {
      // free movement: every few seconds a soldier picks its own way: on, back, to either side, or on a diagonal, or stands
      e.mvT -= dt;
      if (e.mvT <= 0) { e.mv = Math.floor(Math.random() * MOVES.length); e.mvT = 1 + Math.random() * 2.5; }
      let [rho, tau] = MOVES[e.mv];
      // a pull toward the standoff band: far off it presses on, too close it gives ground, and never walks into them
      const off = Math.max(-1, Math.min(1, (dist - hold) / 18));
      rho = rho * 0.6 + off * 0.9;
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
      fire(e, now, eye, hooks, tx, tz);
      e.burstLeft -= 1;
      if (limited && --e.mag <= 0) { e.reload = (FOE_RELOAD + Math.random() * 0.9) / rate; e.burstLeft = 0; }
      else if (e.burstLeft > 0) e.fireIn = (0.08 + Math.random() * 0.05) / rate;
      else { e.burstLeft = 2 + Math.floor(Math.random() * 3); e.fireIn = (1 + Math.random() * 2) / rate; }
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
      spawned[0] = spawned[1] = alive[0] = alive[1] = 0; kills = alliesDown = 0;
      ensure(Math.max(sizeOf(0), sizeOf(1)));
      reset();
      // everyone appears at once, both sides together
      clock = 0;
      for (const team of [0, 1]) for (let i = 0; i < sizeOf(team); i++) spawnOne(team, i, sizeOf(team));
    },
    blockRay: () => null,
    clear: reset,
    update(dt, now, eye, hooks, _moving: number | undefined, playerAlive = true) {
      clock += dt;
      for (const e of list) if (e.alive) step(e, dt, now, eye, hooks, playerAlive);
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
        if (p.you) { if (p.hit) hooks.hurt(DAMAGE, p.from); else hooks.whiz(); }
        else if (p.tgt && p.tgt.alive) { p.tgt.hp -= DAMAGE; if (p.tgt.hp <= 0) die(p.tgt, "body", p.dir, now); }
      }
    },
    live: () => theirs.filter((e) => e.alive).flatMap((e) => e.hits),
    damage(e, zone, dirIn, now) {
      // your round: a body shot takes one hit, a head shot two (a foe has two hits of health, a soldier of your side one)
      e.hp -= zone === "head" ? DAMAGE * 2 : DAMAGE;
      if (e.hp > 0) return false;
      die(e, zone, dirIn, now);
      return true;
    },
    left: () => cfg.total - kills,
    onField: () => alive[0] + alive[1],
    kills: () => kills,
    total: () => cfg.total,
    mates: () => sizeOf(0) - alliesDown,
    matesOf: () => sizeOf(0),
    dispose() {
      for (const e of list) scene.remove(e.root);
      for (const p of pools) for (const t of p.items) scene.remove(t.l);
      kit.dispose();
      [tracerGeo, ...mats].forEach((d) => d.dispose());
    },
  };
}
