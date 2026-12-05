import * as THREE from "three";

/** One ring of the tunnel: a station of the Pipeline (education, then each job). */
export type BootStation = { code: string; period: string; title: string; from: number; live: boolean };

const GAP = 9;
/** the camera reads the ring this far ahead of it as "the current station" */
const AHEAD = 6;
/** how far before the first ring the flight starts, in rings */
const LEAD = 0.8;
const BG = 0x0e0e0c;

const dustVert = /* glsl */ `
attribute float aEnd;
uniform float uStretch;
varying float vA;
void main() {
  vec3 p = position;
  // each speck is a short dash; at speed it stretches into a streak behind it
  p.z += aEnd * (0.06 + uStretch);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vA = (1.0 - smoothstep(8.0, 34.0, -mv.z)) * 0.6;
  gl_Position = projectionMatrix * mv;
}`;
const dustFrag = /* glsl */ `
varying float vA;
void main() { gl_FragColor = vec4(0.91, 0.90, 0.88, vA); }`;

/**
 * The boot flight: a tunnel with one ring per station, flown through while the page loads.
 * `state.p` (0–1, load progress) moves the camera ring to ring, easing at each one; `state.warp`
 * (0–1) is the exit, which accelerates through the last ring (the live job) with a widening view and
 * the dust drawn out into streaks. Returns null without WebGL, so the boot can run on its text alone.
 */
export function tunnelEngine(canvas: HTMLCanvasElement, stations: BootStation[], opts: { phone: boolean; still: boolean; onStation: (i: number) => void }) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.phone, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, opts.phone ? 1.25 : 2));
  renderer.setClearColor(0x000000, 0);

  const n = stations.length;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 6, 34);
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 140);
  const bone = new THREE.LineBasicMaterial({ color: 0xe8e6e1, transparent: true, opacity: 0.35 });
  const sig = new THREE.LineBasicMaterial({ color: 0xff4d00 });
  const geos: THREE.BufferGeometry[] = [];
  const geo = (pts: THREE.Vector3[] | THREE.Vector2[]) => { const g = new THREE.BufferGeometry().setFromPoints(pts); geos.push(g); return g; };

  // one ring per station, with a tick ring and an orange mark at the month it began
  const circle = geo(new THREE.EllipseCurve(0, 0, 2.4, 2.4).getPoints(opts.phone ? 64 : 96));
  const tickPts: THREE.Vector3[] = [];
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2, r2 = k % 4 ? 2.5 : 2.65;
    tickPts.push(new THREE.Vector3(Math.cos(a) * 2.4, Math.sin(a) * 2.4, 0), new THREE.Vector3(Math.cos(a) * r2, Math.sin(a) * r2, 0));
  }
  const ticks = geo(tickPts);
  const rings = stations.map((st, i) => {
    const g = new THREE.Group();
    const ring = new THREE.LineLoop(circle, bone);
    g.add(ring, new THREE.LineSegments(ticks, bone));
    const a = (st.from % 1) * Math.PI * 2 + Math.PI / 2;
    g.add(new THREE.Line(geo([new THREE.Vector3(Math.cos(a) * 2.2, Math.sin(a) * 2.2, 0), new THREE.Vector3(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 0)]), sig));
    g.position.z = -i * GAP;
    scene.add(g);
    return { g, ring };
  });

  // the walls: long faint lines, and dust along the whole flight (and past the last ring, for the exit)
  const len = (n - 1) * GAP + 60;
  const walls: THREE.Vector3[] = [];
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    walls.push(new THREE.Vector3(Math.cos(a) * 4, Math.sin(a) * 4, 20), new THREE.Vector3(Math.cos(a) * 4, Math.sin(a) * 4, -len));
  }
  const wallMat = new THREE.LineBasicMaterial({ color: 0xe8e6e1, transparent: true, opacity: 0.08 });
  scene.add(new THREE.LineSegments(geo(walls), wallMat));

  const dustN = opts.phone ? 600 : 1600;
  const dPos = new Float32Array(dustN * 6), dEnd = new Float32Array(dustN * 2);
  for (let i = 0; i < dustN; i++) {
    const a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 3.4;
    const x = Math.cos(a) * r, y = Math.sin(a) * r, z = 20 - Math.random() * (len + 20);
    dPos.set([x, y, z, x, y, z], i * 6);
    dEnd[i * 2 + 1] = 1;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
  dustGeo.setAttribute("aEnd", new THREE.BufferAttribute(dEnd, 1));
  geos.push(dustGeo);
  const dustU = { uStretch: { value: 0 } };
  const dustMat = new THREE.ShaderMaterial({ vertexShader: dustVert, fragmentShader: dustFrag, uniforms: dustU, transparent: true, depthWrite: false });
  scene.add(new THREE.LineSegments(dustGeo, dustMat));

  // where the camera stands for a load progress p: ring to ring, slowing a little at each
  const along = (p: number) => {
    const x = -LEAD + p * (n - 1 + LEAD);
    if (x <= 0) return x;
    const f = x - Math.floor(x);
    return Math.floor(x) + THREE.MathUtils.lerp(f, f * f * (3 - 2 * f), 0.6);
  };
  const camZ = (p: number) => AHEAD - along(p) * GAP;

  const state = { p: 0, warp: 0 };
  let baseFov = 60, z = camZ(0), speed = 0, shown = -2;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const move = (e: PointerEvent) => { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = -((e.clientY / innerHeight) * 2 - 1); };
  addEventListener("pointermove", move, { passive: true });

  const resize = () => {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // portrait screens: widen the view so the rings are not cut at the sides
    baseFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(Math.tan(Math.PI / 6), 0.45 / cam.aspect)));
    baseFov = Math.min(baseFov, 100);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  let raf = 0, last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const target = camZ(state.p) - state.warp * state.warp * 34;
    const prev = z;
    z = opts.still ? target : z + (target - z) * Math.min(1, dt * 4.5);
    speed += ((prev - z) / Math.max(dt, 1e-3) - speed) * 0.2;
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 4);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 4);

    cam.fov = baseFov + state.warp * 40;
    cam.updateProjectionMatrix();
    cam.position.set(pointer.sx * 0.5, pointer.sy * 0.35, z);
    cam.lookAt(pointer.sx * 0.25, pointer.sy * 0.18, z - 10);
    dustU.uStretch.value = opts.still ? 0 : Math.min(8, Math.max(0, speed) * 0.05);

    const t = now / 1000;
    rings.forEach(({ g, ring }, i) => {
      g.rotation.z = opts.still ? 0 : t * 0.06 * (i % 2 ? 1 : -1);
      const d = g.position.z - (z - AHEAD);
      // the ring being passed is orange; the live job stays lit once reached
      ring.material = Math.abs(d) < GAP / 2 || (stations[i].live && d > -GAP / 2 && state.p > 0.98) ? sig : bone;
    });

    const at = (AHEAD - z) / GAP;
    const cur = at < -0.45 ? -1 : THREE.MathUtils.clamp(Math.round(at), 0, n - 1);
    if (cur !== shown) { shown = cur; opts.onStation(cur); }

    renderer.render(scene, cam);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    state,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener("pointermove", move);
      geos.forEach((g) => g.dispose());
      [bone, sig, wallMat, dustMat].forEach((m) => m.dispose());
      renderer.dispose();
    },
  };
}
