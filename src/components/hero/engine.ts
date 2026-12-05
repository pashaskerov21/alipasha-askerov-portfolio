import * as THREE from "three";

/**
 * One point field, two forms: the name (flat, at z = 0) and the archive
 * sphere with one brighter point per project. `uMorph` 0 → 1 carries every
 * point from its place in the name to its place on the sphere.
 *
 * World units: the camera sees VIS_H world units vertically at z = 0, so the
 * name is laid out in pixels and converted with `px2w`.
 */
const FOV = 32, Z = 7;
const VIS_H = 2 * Z * Math.tan(((FOV / 2) * Math.PI) / 180);

const fib = (i: number, n: number) => {
  const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(th) * r, y, Math.sin(th) * r] as const;
};

export type Placement = { x: number; y: number; r: number };

export function latentArchiveEngine(
  canvas: HTMLCanvasElement,
  opts: { lines: string[]; units: number; form: { value: number }; onPick: (i: number) => void },
) {
  const mobile = innerWidth < 768;
  const N = mobile ? 5200 : 14000, U = opts.units;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  const dpr = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = Z;

  const rot = new THREE.Matrix3();
  const u = {
    uForm: opts.form,
    uMorph: { value: 0 },
    uTime: { value: 0 },
    uRot: { value: rot },
    uCenter: { value: new THREE.Vector3() },
    uR: { value: 1.35 },
    uMouse: { value: new THREE.Vector2(99, 99) },
    uHover: { value: 0 },
    uRepel: { value: 0.5 },
    uSel: { value: -1 },
    uSize: { value: 30 * dpr },
  };

  /* ---------- the field ---------- */
  const text = new Float32Array(N * 3), sphere = new Float32Array(N * 3), cloud = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    sphere.set(fib(i, N), i * 3);
    const c = new THREE.Vector3().randomDirection().multiplyScalar(2.5 + Math.random() * 5);
    cloud.set([c.x, c.y, c.z * 0.4], i * 3);
    seed[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(text, 3));
  geo.setAttribute("aSphere", new THREE.BufferAttribute(sphere, 3));
  geo.setAttribute("aCloud", new THREE.BufferAttribute(cloud, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

  const common = /* glsl */ `
    uniform float uForm, uMorph, uTime, uR, uHover, uRepel, uSel, uSize;
    uniform mat3 uRot; uniform vec3 uCenter; uniform vec2 uMouse;
    varying float vA; varying float vSig;
  `;
  const frag = /* glsl */ `
    varying float vA; varying float vSig;
    void main() {
      vec2 c = gl_PointCoord - .5; float r = length(c);
      if (r > .5) discard;
      gl_FragColor = vec4(mix(vec3(.91, .9, .88), vec3(1., .3, 0.), vSig), smoothstep(.5, .15, r) * vA);
    }`;

  const fieldMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    fragmentShader: frag,
    vertexShader: /* glsl */ `
      attribute vec3 aSphere; attribute vec3 aCloud; attribute float aSeed;
      ${common}
      void main() {
        // name form, with the cursor parting it
        vec3 t = position;
        t.xy += vec2(sin(uTime * .8 + aSeed * 40.), cos(uTime * .7 + aSeed * 31.)) * .0025;
        vec2 d = t.xy - uMouse; float L = length(d);
        float f = (1. - smoothstep(0., uRepel, L)) * uHover * (1. - uMorph);
        t.xy += (L > .0001 ? d / L : vec2(0.)) * f * uRepel * .42;

        // sphere form
        vec3 n = uRot * aSphere;
        vec3 s = n * uR + uCenter;

        // each point leaves the name at its own moment and arcs over to the sphere
        float m = smoothstep(aSeed * .45, aSeed * .45 + .55, uMorph);
        vec3 p = mix(t, s, m);
        p += normalize(aCloud) * sin(m * 3.14159) * (.35 + aSeed * .5);

        // intro: condense out of the scattered field
        float k = smoothstep(aSeed * .35, aSeed * .35 + .65, uForm);
        p = mix(aCloud, p, k);

        float front = smoothstep(-.35, .6, n.z);
        vSig = max(step(.985, aSeed) * (1. - m), f * .9);
        vA = mix(.22, .95, k) * mix(1., mix(.07, .5, front), m);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        // ~2px in the name, ~1.8px on the sphere
        gl_PointSize = uSize * mix(.07, .06, m) * (1. + vSig * .5 + f * .6) * 7. / -mv.z;
      }`,
  });
  const field = new THREE.Points(geo, fieldMat);
  field.frustumCulled = false;
  scene.add(field);

  /* ---------- project units on the sphere ---------- */
  const unitPos = new Float32Array(U * 3), unitIdx = new Float32Array(U);
  for (let i = 0; i < U; i++) { unitPos.set(fib(i, U), i * 3); unitIdx[i] = i; }
  const ugeo = new THREE.BufferGeometry();
  ugeo.setAttribute("position", new THREE.BufferAttribute(unitPos, 3));
  ugeo.setAttribute("aIdx", new THREE.BufferAttribute(unitIdx, 1));
  const unitMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    fragmentShader: frag,
    vertexShader: /* glsl */ `
      attribute float aIdx;
      ${common}
      void main() {
        vec3 n = uRot * position;
        vec3 p = n * uR * 1.004 + uCenter;
        float on = smoothstep(.82, 1., uMorph);
        float sel = 1. - step(.5, abs(aIdx - uSel));
        vSig = sel;
        vA = mix(.18, 1., smoothstep(-.35, .6, n.z)) * on;
        vA = max(vA, sel * on);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (1.25 + sel * (.9 + sin(uTime * 6.) * .15)) / -mv.z * on;
      }`,
  });
  const units = new THREE.Points(ugeo, unitMat);
  units.frustumCulled = false;
  scene.add(units);

  /* ---------- layout ---------- */
  let W = 0, H = 0, visW = 0, px2w = 0;
  const layoutName = () => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif";
    const c = document.createElement("canvas");
    c.width = Math.ceil(W); c.height = Math.ceil(H);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.font = `800 100px ${family}`;
    g.letterSpacing = "-5px";
    const widest = Math.max(...opts.lines.map((l) => g.measureText(l).width));
    const size = Math.min((W * (mobile ? 0.92 : 0.86)) / (widest / 100), H * 0.3);
    g.font = `800 ${size}px ${family}`;
    g.letterSpacing = `${-size * 0.05}px`;
    g.fillStyle = "#fff";
    const lh = size * 0.84, cy = H * (mobile ? 0.4 : 0.44);
    opts.lines.forEach((l, k) => {
      const lw = g.measureText(l).width;
      g.fillText(l, (W - lw) / 2, cy + (k - (opts.lines.length - 1) / 2) * lh + size * 0.36);
    });
    const img = g.getImageData(0, 0, c.width, c.height).data;
    let filled = 0;
    for (let i = 3; i < img.length; i += 16) if (img[i] > 128) filled++;
    const step = Math.max(1, Math.sqrt((filled * 4) / N) * 0.92);
    const cand: number[] = [];
    for (let y = 0; y < c.height; y += step)
      for (let x = 0; x < c.width; x += step) {
        const xi = x | 0, yi = y | 0;
        if (img[(yi * c.width + xi) * 4 + 3] > 128) cand.push(xi, yi);
      }
    const n = cand.length / 2;
    for (let i = 0; i < N; i++) {
      // spread the picks evenly over all candidates (they are ordered top to bottom)
      const j = n >= N ? Math.floor((i * n) / N) : i < n ? i : (Math.random() * n) | 0;
      const jit = n >= N || i < n ? 0.4 : 1.2;
      text[i * 3] = ((cand[j * 2] ?? W / 2) - W / 2 + (Math.random() - 0.5) * jit) * px2w;
      text[i * 3 + 1] = (H / 2 - (cand[j * 2 + 1] ?? H / 2) + (Math.random() - 0.5) * jit) * px2w;
    }
    geo.attributes.position.needsUpdate = true;
  };
  /** Where the sphere sits, in world units; desktop: right of centre, phone: upper middle. */
  let place: Placement = { x: 0, y: 0, r: 1.35 };
  /** phone only: px at the top (header + label row) and bottom (the archive text) the sphere must keep clear of */
  let clear = { top: 0, bottom: 0 };
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    visW = VIS_H * camera.aspect;
    px2w = VIS_H / H;
    if (mobile || W < 900) {
      // fit the sphere into the band left between the top labels and the archive text
      const band = clear.bottom ? Math.max(160, H - clear.top - clear.bottom) : H * 0.62;
      const cy = clear.bottom ? clear.top + band / 2 : H * 0.34;
      const rpx = Math.min(band / 2 - 6, W * 0.42);
      place = { x: 0, y: (0.5 - cy / H) * VIS_H, r: Math.min(1.2, rpx * px2w) };
    } else {
      place = { x: visW * 0.2, y: 0, r: Math.min(1.35, VIS_H * 0.34) };
    }
    u.uCenter.value.set(place.x, place.y, 0);
    u.uR.value = place.r;
    u.uRepel.value = (mobile ? 70 : 120) * px2w;
    if (ready) layoutName();
  };

  /* ---------- interaction ---------- */
  const ptr = { x: 0, y: 0, in: false, down: false, lx: 0, moved: 0, touch: false };
  let ry = 0, rx = 0.35, vy = 0.14, vx = 0, idleT = 99, sel = -1, live = false;
  const toWorld = (cx: number, cy: number) => [((cx / W) - 0.5) * visW, (0.5 - cy / H) * VIS_H] as const;
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top;
    ptr.touch = e.pointerType !== "mouse";
    ptr.in = ptr.y >= 0 && ptr.y <= H && ptr.x >= 0 && ptr.x <= W;
    if (ptr.down) {
      const dx = e.clientX - ptr.lx;
      ptr.moved += Math.abs(dx);
      vy = dx * 0.25;
      ptr.lx = e.clientX;
    }
  };
  const onDown = (e: PointerEvent) => { if (u.uMorph.value > 0.9) { ptr.down = true; ptr.lx = e.clientX; ptr.moved = 0; } };
  const onUp = (e: PointerEvent) => {
    if (ptr.down && ptr.moved < 6 && live) {
      const r = canvas.getBoundingClientRect();
      const i = nearest(e.clientX - r.left, e.clientY - r.top);
      if (i >= 0) { choose(i); idleT = -4; }
    }
    ptr.down = false;
    if (e.pointerType !== "mouse") ptr.in = false;
  };
  const onLeave = () => (ptr.in = false);
  addEventListener("pointermove", onMove, { passive: true });
  canvas.addEventListener("pointerdown", onDown);
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onUp);
  document.addEventListener("pointerleave", onLeave);

  const v = new THREE.Vector3();
  const screenOf = (i: number) => {
    v.fromArray(unitPos, i * 3).applyMatrix3(rot);
    const facing = v.z;
    v.multiplyScalar(place.r).add(u.uCenter.value).project(camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, facing };
  };
  const nearest = (x: number, y: number) => {
    let best = -1, bd = 60 * 60;
    for (let i = 0; i < U; i++) {
      const p = screenOf(i);
      if (p.facing < 0.2) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const frontMost = () => {
    let best = 0, bz = -9;
    for (let i = 0; i < U; i++) {
      if (i === sel) continue;
      const p = screenOf(i);
      const cx = (place.x / visW + 0.5) * W, cy = (0.5 - place.y / VIS_H) * H;
      const z = p.facing - Math.abs(p.y - cy) / H * 1.2 - Math.abs(p.x - cx) / W * 0.6;
      if (z > bz) { bz = z; best = i; }
    }
    return best;
  };
  const choose = (i: number) => { if (i !== sel) { sel = i; u.uSel.value = i; opts.onPick(i); } };
  const tag = { update: (() => {}) as (x: number, y: number, a: number) => void };

  /* ---------- loop ---------- */
  const e3 = new THREE.Euler(), m4 = new THREE.Matrix4();
  let raf = 0, visible = true, last = performance.now(), ready = false;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    u.uTime.value += dt;
    if (!ptr.down) { vy += (0.14 - vy) * 0.03; vx += (0 - vx) * 0.05; }
    ry += vy * dt; rx = Math.max(-0.6, Math.min(0.9, rx + vx * dt));
    rot.setFromMatrix4(m4.makeRotationFromEuler(e3.set(rx, ry, 0)));

    const [wx, wy] = toWorld(ptr.x, ptr.y);
    const m = u.uMouse.value;
    m.x += (wx - m.x) * 0.18; m.y += (wy - m.y) * 0.18;
    u.uHover.value += ((ptr.in ? 1 : 0) - u.uHover.value) * 0.08; // touch: only while the finger is down

    const inArchive = u.uMorph.value > 0.95;
    if (live && inArchive) {
      if (ptr.in && !ptr.touch && !ptr.down) {
        const i = nearest(ptr.x, ptr.y);
        if (i >= 0) { choose(i); idleT = -2; }
      }
      idleT += dt;
      if (idleT > 2.8) { idleT = 0; choose(frontMost()); }
    }
    if (sel >= 0) {
      const p = screenOf(sel);
      tag.update(p.x, p.y, inArchive && p.facing > 0 ? 1 : 0);
    }
    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(loop);
  };

  let disposed = false;
  fit();
  document.fonts.ready.then(() => { if (!disposed) { ready = true; layoutName(); } });
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);
  const io = new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
  });
  io.observe(canvas);

  return {
    u,
    onTag(fn: (x: number, y: number, a: number) => void) { tag.update = fn; },
    live() { live = true; },
    /** phone layout: keep the sphere clear of the top labels and the archive text (px). */
    clear(top: number, bottom: number) {
      if (Math.abs(top - clear.top) < 1 && Math.abs(bottom - clear.bottom) < 1) return;
      clear = { top, bottom };
      fit();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      removeEventListener("pointermove", onMove); canvas.removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onUp);
      document.removeEventListener("pointerleave", onLeave);
      geo.dispose(); fieldMat.dispose(); ugeo.dispose(); unitMat.dispose(); renderer.dispose();
    },
  };
}
