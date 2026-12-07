import * as THREE from "three";
import { sideX } from "./world";

export type Zone = "head" | "body";
type State = "down" | "rising" | "up" | "falling" | "broken";
export type Target = {
  i: number;
  root: THREE.Group;
  pivot: THREE.Group;
  body: THREE.Mesh;
  head: THREE.Mesh;
  dist: number;
  state: State;
  t: number;
  hold: number;
  /** where it stands, and how far it can slide either way before the baffles */
  x: number;
  z: number;
  room: number;
  /** a moving plate slides side to side on its track: half the travel (m), speed (rad/s), phase */
  move: { amp: number; w: number; ph: number; t: number } | null;
};

// steel: a body plate on a post and a round head plate above it (metres)
const BODY_W = 0.6, BODY_H = 0.8, HEAD_R = 0.17, POST = 0.62, GAP = 0.07;
const DOWN = -Math.PI / 2 + 0.03;
const RISE = 0.2, FALL = 0.28;
/** Where the steel stands: near lanes hold fewer plates, far lanes more. */
// depth (m) and how many plates stand there. Easy reaches 35 m, medium 60 m, hard 75 m; counted up to each reach:
// desktop 30 / 50 / 70 plates, a phone 25 / 40 / 50
const LANES: [number, number][] = [[8, 4], [12, 4], [15, 4], [18, 5], [22, 5], [28, 4], [35, 4], [40, 5], [46, 5], [52, 5], [60, 5], [66, 6], [70, 7], [75, 7]];
const LANES_PHONE: [number, number][] = [[8, 3], [12, 3], [15, 3], [18, 4], [22, 4], [28, 4], [35, 4], [40, 4], [46, 4], [52, 4], [60, 3], [66, 3], [70, 3], [75, 4]];

function plateTexture(kind: Zone) {
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  if (kind === "body") {
    c.width = 192; c.height = 256;
    x.fillStyle = "#1e1e1b";
    x.beginPath(); x.roundRect(4, 4, 184, 248, 18); x.fill();
    x.lineWidth = 6; x.strokeStyle = "rgba(232,230,225,0.85)"; x.stroke();
    x.lineWidth = 2; x.strokeStyle = "rgba(232,230,225,0.2)";
    x.beginPath(); x.roundRect(30, 34, 132, 188, 12); x.stroke();
    x.beginPath(); x.roundRect(60, 78, 72, 100, 8); x.stroke();
    x.strokeStyle = "rgba(232,230,225,0.35)";
    x.beginPath(); x.moveTo(96, 116); x.lineTo(96, 140); x.moveTo(84, 128); x.lineTo(108, 128); x.stroke();
  } else {
    c.width = 128; c.height = 128;
    x.fillStyle = "#2a1508";
    x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
    x.lineWidth = 7; x.strokeStyle = "#ff4d00"; x.stroke();
    x.lineWidth = 2; x.strokeStyle = "rgba(255,77,0,0.55)";
    x.beginPath(); x.arc(64, 64, 34, 0, Math.PI * 2); x.stroke();
    x.fillStyle = "#ff4d00";
    x.beginPath(); x.arc(64, 64, 7, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Steel that breaks into particles: one pool of short-lived bursts, all in one draw. */
function bursts(scene: THREE.Scene, phone: boolean) {
  const SEG = phone ? 360 : 760, POOL = 12, N = SEG * POOL;
  const start = new Float32Array(N * 3), vel = new Float32Array(N * 3), t0 = new Float32Array(N).fill(-1e6), hot = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  const aStart = new THREE.BufferAttribute(start, 3), aVel = new THREE.BufferAttribute(vel, 3), aT0 = new THREE.BufferAttribute(t0, 1), aHot = new THREE.BufferAttribute(hot, 1);
  [aStart, aVel, aT0, aHot].forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("position", aStart);
  g.setAttribute("aVel", aVel);
  g.setAttribute("aT0", aT0);
  g.setAttribute("aHot", aHot);
  const u = { uTime: { value: 0 }, uScale: { value: 1 } };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uScale;
      attribute vec3 aVel; attribute float aT0, aHot;
      varying vec3 vCol; varying float vA;
      void main() {
        float t = uTime - aT0;
        if (t < 0. || t > 1.5) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
        vec3 p = position + aVel * t + vec3(0., -5.5, 0.) * t * t;
        p.y = max(p.y, .02);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        float life = 1. - t / 1.5;
        vA = life * life * (.55 + .45 * aHot);
        vCol = mix(vec3(.91, .9, .88) * .85, vec3(1., .3, 0.) * 1.7, aHot);
        gl_PointSize = uScale * .03 / -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vA;
      void main() { vec2 d = gl_PointCoord - .5; float r = dot(d, d); if (r > .25) discard; gl_FragColor = vec4(vCol * vA * smoothstep(.25, .02, r), 1.); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  scene.add(pts);
  let next = 0;
  const p = new THREE.Vector3(), d = new THREE.Vector3();

  /** Fill one segment of the pool: `place(i, out)` gives each point's start, `push(i, start, out)` its velocity. */
  const emit = (count: number, now: number, place: (i: number, out: THREE.Vector3) => number, push: (start: THREE.Vector3, out: THREE.Vector3) => void) => {
    const base = next * SEG;
    next = (next + 1) % POOL;
    for (let k = 0; k < SEG; k++) {
      const i = base + k;
      if (k >= count) { t0[i] = -1e6; continue; }
      hot[i] = place(k, p);
      push(p, d);
      start[i * 3] = p.x; start[i * 3 + 1] = p.y; start[i * 3 + 2] = p.z;
      vel[i * 3] = d.x; vel[i * 3 + 1] = d.y; vel[i * 3 + 2] = d.z;
      t0[i] = now - Math.random() * 0.03;
    }
    [aStart, aVel, aT0, aHot].forEach((a) => { a.clearUpdateRanges(); a.addUpdateRange(base * a.itemSize, SEG * a.itemSize); a.needsUpdate = true; });
  };
  return { u, emit, SEG, dispose: () => { g.dispose(); m.dispose(); } };
}

/**
 * The steel: pop-up plates at 8 to 75 m that rise, hold for a moment (longer when far), and lie
 * back down. A hit breaks the plate into particles: grey for the body, orange for the head.
 */
export function createTargets(scene: THREE.Scene, phone: boolean) {
  const tex = { body: plateTexture("body"), head: plateTexture("head") };
  const bodyGeo = new THREE.PlaneGeometry(BODY_W, BODY_H);
  const headGeo = new THREE.CircleGeometry(HEAD_R, 40);
  const postGeo = new THREE.BoxGeometry(0.05, POST, 0.05);
  const bodyMat = new THREE.MeshBasicMaterial({ map: tex.body, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const headMat = new THREE.MeshBasicMaterial({ map: tex.head, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const postMat = new THREE.MeshBasicMaterial({ color: 0x2c2c28 });
  const baseMat = new THREE.MeshBasicMaterial({ color: 0x1a1a17 });
  const baseGeo = new THREE.BoxGeometry(0.7, 0.12, 0.3);

  let poster = false; // a photo stands in for the plates
  const list: Target[] = [];
  for (const [dist, count] of phone ? LANES_PHONE : LANES) {
    const room = Math.min(Math.atan((sideX(-dist) - 2.2) / dist), 0.44);
    for (let k = 0; k < count; k++) {
      const a = count === 1 ? 0 : -room + (2 * room * k) / (count - 1) + (Math.random() - 0.5) * 0.06;
      const z = -dist + (Math.random() - 0.5) * 1.5;
      const x = Math.tan(a) * dist;
      const root = new THREE.Group();
      root.position.set(x, 0, z);
      root.rotation.y = Math.atan2(-x, -z);
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = 0.06;
      root.add(base);
      const pivot = new THREE.Group();
      pivot.position.y = 0.12;
      pivot.rotation.x = DOWN;
      root.add(pivot);
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.y = POST / 2;
      pivot.add(post);
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = POST + BODY_H / 2;
      pivot.add(body);
      const head = new THREE.Mesh(headGeo, headMat);
      head.position.set(0, POST + BODY_H + GAP + HEAD_R, 0.005);
      pivot.add(head);
      scene.add(root);
      const tg: Target = { i: list.length, root, pivot, body, head, dist: Math.hypot(x, z), state: "down", t: 0, hold: 0, x, z, room: Math.tan(room + 0.04) * dist - Math.abs(x), move: null };
      body.userData = { target: tg, zone: "body" as Zone };
      head.userData = { target: tg, zone: "head" as Zone };
      list.push(tg);
    }
  }

  const fx = bursts(scene, phone);
  /** slide a plate along its track (across the lane), still facing the shooter */
  const place = (t: Target, off: number) => {
    const x = t.x + off;
    t.root.position.x = x;
    t.root.rotation.y = Math.atan2(-x, -t.z);
    t.dist = Math.hypot(x, t.z);
  };
  const ease = (x: number) => 1 - Math.pow(1 - x, 3);
  const local = new THREE.Vector3(), out = new THREE.Vector3();

  return {
    list,
    fx: fx.u,
    /** the pool of particle bursts, for anything else that breaks up (the battleground's foes) */
    burst: fx.emit,
    burstSeg: fx.SEG,
    /** plates that can be hit right now */
    live: () => list.filter((t) => t.state === "rising" || t.state === "up").flatMap((t) => (poster ? [t.body] : [t.head, t.body])),
    up: () => list.filter((t) => t.state === "rising" || t.state === "up").length,
    free: () => list.filter((t) => t.state === "down"),
    /** bring a plate up for `hold` seconds; `speed` (m/s) sets it sliding along its track */
    raise(t: Target, hold: number, speed = 0) {
      t.state = "rising"; t.t = 0; t.hold = hold;
      t.body.visible = true; t.head.visible = !poster;
      // the track: as wide as the lane allows (at least a couple of metres), crossed at `speed`
      const amp = Math.max(0, Math.min(1.6 + t.dist * 0.035, t.room + 1.2));
      t.move = speed > 0 && amp > 0.6 ? { amp, w: speed / amp, ph: Math.random() * Math.PI * 2, t: 0 } : null;
    },
    /** a photo as a poster in place of the plates: shown whole, uncropped, in its own proportions (kept in the browser only); null brings the steel back */
    setFace(img: HTMLImageElement | null) {
      if (bodyMat.map !== tex.body) bodyMat.map?.dispose();
      poster = !!img;
      for (const t of list) {
        t.head.visible = !img;
        if (!img) { t.body.scale.set(1, 1, 1); t.body.position.y = POST + BODY_H / 2; }
      }
      if (!img) { bodyMat.map = tex.body; bodyMat.needsUpdate = true; return; }
      const sw = img.naturalWidth, sh = img.naturalHeight, M = 1.05;
      const pw = sw >= sh ? M : (M * sw) / sh, ph = sw >= sh ? (M * sh) / sw : M;
      const k = Math.min(1, 1024 / Math.max(sw, sh));
      const c = document.createElement("canvas");
      c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      bodyMat.map = t; bodyMat.needsUpdate = true;
      for (const tg of list) { tg.body.scale.set(pw / BODY_W, ph / BODY_H, 1); tg.body.position.y = POST + ph / 2; }
    },
    /** everything lies down (the round ended) */
    /** the plates' stands and plates: shown on the range, gone from an empty arena */
    show(on: boolean) { for (const t of list) t.root.visible = on; },
    drop() { for (const t of list) if (t.state === "rising" || t.state === "up") { t.state = "falling"; t.t = 0; } },
    reset() { for (const t of list) { t.state = "down"; t.t = 0; t.move = null; place(t, 0); t.pivot.rotation.x = DOWN; t.body.visible = true; t.head.visible = !poster; } },
    /** advance the plates; `onEscape` is told when one lies back down unhit */
    update(dt: number, onEscape: (t: Target) => void) {
      for (const t of list) {
        t.t += dt;
        if (t.move && t.state !== "down") { t.move.t += dt; place(t, Math.sin(t.move.ph + t.move.t * t.move.w) * t.move.amp); }
        if (t.state === "rising") {
          const k = Math.min(1, t.t / RISE);
          t.pivot.rotation.x = DOWN * (1 - ease(k)) + Math.sin(k * Math.PI) * 0.05;
          if (k >= 1) { t.state = "up"; t.t = 0; }
        } else if (t.state === "up") {
          // a small wobble as the steel settles
          t.pivot.rotation.x = Math.sin(t.t * 22) * 0.03 * Math.exp(-t.t * 6);
          if (t.t >= t.hold) { t.state = "falling"; t.t = 0; onEscape(t); }
        } else if (t.state === "falling") {
          const k = Math.min(1, t.t / FALL);
          t.pivot.rotation.x = DOWN * k * k;
          if (k >= 1) { t.state = "down"; t.t = 0; t.move = null; place(t, 0); }
        } else if (t.state === "broken") {
          // the bare post folds down after the plates have gone
          const k = Math.min(1, Math.max(0, t.t - 0.15) / FALL);
          t.pivot.rotation.x = DOWN * k * k;
          if (t.t > 0.9) { t.state = "down"; t.t = 0; t.move = null; place(t, 0); t.body.visible = true; t.head.visible = !poster; }
        }
      }
    },
    /** a hit: the plates burst away from the shot */
    shatter(t: Target, zone: Zone, at: THREE.Vector3, dir: THREE.Vector3, now: number) {
      t.state = "broken"; t.t = 0;
      t.root.updateMatrixWorld(true);
      const nHead = Math.round(fx.SEG * 0.3);
      fx.emit(fx.SEG, now, (k, o) => {
        const isHead = !poster && k < nHead;
        if (isHead) {
          const r = Math.sqrt(Math.random()) * HEAD_R, a = Math.random() * Math.PI * 2;
          local.set(Math.cos(a) * r, Math.sin(a) * r, 0);
          o.copy(local).applyMatrix4(t.head.matrixWorld);
          return 1;
        }
        local.set((Math.random() - 0.5) * BODY_W, (Math.random() - 0.5) * BODY_H, 0);
        o.copy(local).applyMatrix4(t.body.matrixWorld);
        return zone === "head" ? 0.4 : 0;
      }, (s, o) => {
        out.subVectors(s, at);
        const near = Math.max(0, 1 - out.length() / 0.6);
        out.normalize().multiplyScalar(0.6 + Math.random() * 1.6 + near * 2.5);
        o.copy(dir).multiplyScalar(1.5 + Math.random() * 3 + near * 3).add(out);
        o.y += 1 + Math.random() * 2.2;
      });
      t.body.visible = t.head.visible = false;
    },
    /** a miss: a puff of dust where the round landed */
    puff(at: THREE.Vector3, now: number) {
      fx.emit(70, now, (_k, o) => (o.copy(at), 0), (_s, o) => {
        o.set((Math.random() - 0.5) * 1.6, Math.random() * 2.4, (Math.random() - 0.5) * 1.6);
      });
    },
    dispose() {
      fx.dispose();
      if (bodyMat.map !== tex.body) bodyMat.map?.dispose();
      [bodyGeo, headGeo, postGeo, baseGeo, bodyMat, headMat, postMat, baseMat, tex.body, tex.head].forEach((d) => d.dispose());
    },
  };
}
