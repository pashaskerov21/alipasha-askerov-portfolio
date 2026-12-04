import * as THREE from "three";

/** Canvas sized to the viewport at device pixel ratio (max 2), drawing in CSS pixels. */
function fitCanvas(c: HTMLCanvasElement) {
  const g = c.getContext("2d")!;
  const dpr = Math.min(devicePixelRatio, 2);
  const W = innerWidth, H = innerHeight;
  c.width = W * dpr;
  c.height = H * dpr;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, W, H };
}

/* ------------------------------------------------------------------ */
/* Sphere: WebGL point cloud that converges onto a Fibonacci sphere.   */
/* ------------------------------------------------------------------ */

const VERT = /* glsl */ `
attribute vec3 aCloud;
attribute float aSeed;
attribute float aSignal;
uniform float uTime, uProgress, uShrink, uBurst, uFade, uSize;
varying float vAlpha;
varying float vSig;
void main() {
  // a slight per-point offset keeps it organic, but the sphere forms in one movement
  float s0 = aSeed * 0.2;
  float k = smoothstep(s0, s0 + 0.8, uProgress);
  vec3 drift = vec3(sin(uTime * .31 + aSeed * 43.), cos(uTime * .27 + aSeed * 29.), sin(uTime * .23 + aSeed * 17.)) * .3;
  vec3 cloud = aCloud + drift;
  // a perfect sphere: no surface displacement; it can shrink under tension
  vec3 p = mix(cloud, position, k) * (1. - uShrink * .72);
  // burst: every point flies out along its own direction, at its own speed
  vec3 dir = normalize(position) + vec3(sin(aSeed * 91.), cos(aSeed * 57.), sin(aSeed * 33.)) * .45;
  p += dir * uBurst * (2.5 + aSeed * aSeed * 14.);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  float front = smoothstep(-8.6, -5.6, mv.z);
  vAlpha = mix(.16, .92, front) * mix(.45, 1., k) * (1. - uFade);
  vAlpha = max(vAlpha, step(.5, aSignal) * .9 * (1. - uFade));
  vSig = max(aSignal, uShrink * .55 * (1. - uBurst));
  // points that fly past the camera are culled; near ones are capped in size
  gl_PointSize = mv.z < -.3 ? min(uSize * (1. + aSignal * .8) / -mv.z, uSize * .9) : 0.;
}`;

const FRAG = /* glsl */ `
varying float vAlpha;
varying float vSig;
void main() {
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  vec3 col = mix(vec3(.91, .902, .882), vec3(1., .302, 0.), vSig);
  gl_FragColor = vec4(col, smoothstep(.5, .15, d) * vAlpha);
}`;

export function sphereEngine(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  const dpr = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.z = 7;

  const N = innerWidth < 768 ? 4500 : 11000;
  const target = new Float32Array(N * 3), cloud = new Float32Array(N * 3);
  const seed = new Float32Array(N), sig = new Float32Array(N);
  const golden = Math.PI * (3 - Math.sqrt(5)), R = 1.35;
  for (let i = 0; i < N; i++) {
    // Fibonacci sphere: evenly spaced points on the surface
    const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = golden * i;
    target.set([Math.cos(th) * r * R, y * R, Math.sin(th) * r * R], i * 3);
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
    const d = 1.6 + Math.pow(Math.random(), 0.6) * 3.2;
    cloud.set([Math.cos(a) * rr * d * 1.6, u * d, Math.sin(a) * rr * d], i * 3);
    seed[i] = Math.random();
    sig[i] = Math.random() < 0.035 ? 1 : 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(target, 3));
  geo.setAttribute("aCloud", new THREE.BufferAttribute(cloud, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute("aSignal", new THREE.BufferAttribute(sig, 1));
  const u = {
    uTime: { value: 0 }, uProgress: { value: 0 }, uShrink: { value: 0 }, uBurst: { value: 0 }, uFade: { value: 0 }, uSize: { value: 1 },
  };
  /** extra rotation speed (rad/s) on top of the idle spin */
  const motion = { spin: 0, angle: 0 };
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);

  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // portrait screens: shrink the sphere so it always fits the width with a margin
    pts.scale.setScalar(Math.min(1, (w / h) * 1.15));
    u.uSize.value = Math.max(0.8, h / 900) * 15 * dpr;
  };
  resize();
  addEventListener("resize", resize);

  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  const move = (e: PointerEvent) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; };
  addEventListener("pointermove", move);

  let raf = 0, prev = performance.now();
  const t0 = prev;
  const loop = (now: number) => {
    const t = (now - t0) / 1000;
    motion.angle += motion.spin * Math.min(0.05, (now - prev) / 1000);
    prev = now;
    mouse.sx += (mouse.x - mouse.sx) * 0.05;
    mouse.sy += (mouse.y - mouse.sy) * 0.05;
    u.uTime.value = t;
    pts.rotation.y = t * 0.14 + motion.angle + mouse.sx * 0.6;
    pts.rotation.x = 0.3 + mouse.sy * 0.4;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    /** uProgress converges the cloud; uShrink tightens the sphere; uBurst scatters it; uFade hides it. */
    u,
    motion,
    dispose() {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      removeEventListener("pointermove", move);
      geo.dispose();
      mat.dispose();
      renderer.dispose();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Traverse: 2D-projected flight through points and project labels.    */
/* ------------------------------------------------------------------ */

const DEPTH = 70;
type Star = { x: number; y: number; z: number };
type Label = Star & { text: string; i: number };

export function traverseEngine(canvas: HTMLCanvasElement, titles: string[], onPass: (i: number) => void) {
  let { g, W, H } = fitCanvas(canvas);
  const resize = () => ({ g, W, H } = fitCanvas(canvas));
  addEventListener("resize", resize);
  const mono = getComputedStyle(canvas).getPropertyValue("--font-mono") || "monospace";

  const stars: Star[] = Array.from({ length: W < 768 ? 500 : 1100 }, () => ({
    x: (Math.random() - 0.5) * 18, y: (Math.random() - 0.5) * 11, z: Math.random() * DEPTH,
  }));
  // narrow screens: pull labels towards the centre horizontally so they stay readable
  const spreadX = Math.min(1, (W / H) * 1.3);
  const labels: Label[] = titles.map((text, i) => {
    // keep labels off the centre line so they sweep past the reticle
    const a = Math.random() * Math.PI * 2, r = 1.3 + Math.random() * 3.2;
    return { text, i, x: Math.cos(a) * r * 1.5 * spreadX, y: Math.sin(a) * r * 0.8, z: 6 + (i / titles.length) * (DEPTH - 6) };
  });

  /** v: forward speed (units/s). */
  const cam = { z: 0, v: 3 };
  let passed = -1, raf = 0, last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    cam.z += cam.v * dt;
    const cx = W / 2, cy = H / 2, f = Math.min(H, W * 1.25) * 0.85, trail = Math.min(4, cam.v * 0.03);
    g.clearRect(0, 0, W, H);

    g.strokeStyle = "#E8E6E1";
    g.lineCap = "round";
    for (const p of stars) {
      let dz = p.z - cam.z;
      while (dz < 0.3) { p.z += DEPTH; dz += DEPTH; }
      const sx = cx + (p.x / dz) * f, sy = cy + (p.y / dz) * f;
      const bz = dz + trail, bx = cx + (p.x / bz) * f, by = cy + (p.y / bz) * f;
      g.globalAlpha = Math.pow(1 - dz / DEPTH, 1.6) * 0.9;
      g.lineWidth = Math.min(2.2, 6 / dz + 0.4);
      g.beginPath(); g.moveTo(bx, by); g.lineTo(sx + 0.01, sy); g.stroke();
    }

    for (const l of labels) {
      const dz = l.z - cam.z;
      if (dz < 4 && l.i > passed && dz > -1) { passed = l.i; onPass(passed); }
      if (dz < 0.6 || dz > 46) continue;
      const sx = cx + (l.x / dz) * f, sy = cy + (l.y / dz) * f, sz = (f / dz) * 0.1;
      if (sz < 3) continue;
      g.globalAlpha = Math.min(1, (46 - dz) / 18) * Math.min(1, (dz - 0.6) / 2);
      g.fillStyle = l.i % 9 === 4 ? "#FF4D00" : "#E8E6E1";
      g.fillRect(sx - 2, sy - 2, 4, 4);
      g.font = `500 ${Math.min(W < 768 ? 18 : 34, sz)}px ${mono}`;
      // labels on the right half read towards the centre, so they never run off-screen
      const right = sx > cx;
      g.textAlign = right ? "right" : "left";
      g.fillText(`U${String(l.i + 1).padStart(2, "0")} — ${l.text.toUpperCase()}`, right ? sx - 10 : sx + 10, sy + sz * 0.35);
    }
    g.globalAlpha = 1;
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    cam,
    dispose() { cancelAnimationFrame(raf); removeEventListener("resize", resize); },
  };
}
