import * as THREE from "three";

/**
 * One point field, three forms: the name (flat, at z = 0), the name wrapped round the globe,
 * and the archive sphere with one brighter point per project. `uMorph` 0 → 1 carries every point
 * from its letter, onto the globe (the name turning half a revolution), then along the surface to
 * its own place on the sphere.
 *
 * The projects sit on the sphere in regions, one per kind of work; a region can be lit (from the
 * list beside the sphere, or by the selected project) and the sphere turns to face it.
 *
 * World units: the camera sees VIS_H world units vertically at z = 0, so the
 * name is laid out in pixels and converted with `px2w`.
 */
const FOV = 32, Z = 7;
const VIS_H = 2 * Z * Math.tan(((FOV / 2) * Math.PI) / 180);
/** how far round the globe the wrapped name reaches, in radians */
const WRAP_SPAN = 2.9;

const fib = (i: number, n: number) => {
  const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(th) * r, y, Math.sin(th) * r] as const;
};
/** shortest signed difference between two angles */
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type Placement = { x: number; y: number; r: number };

export function latentArchiveEngine(
  canvas: HTMLCanvasElement,
  opts: {
    lines: string[];
    /** each project's kind, as an index into the list of kinds */
    cats: number[];
    form: { value: number };
    onPick: (i: number) => void;
    /** a project point was clicked (or tapped twice): open its file */
    onOpen: (i: number) => void;
    /** the lit region changed (-1: none) */
    onCat: (k: number) => void;
  },
) {
  const mobile = innerWidth < 768;
  const N = mobile ? 5200 : 14000, U = opts.cats.length;
  const K = Math.max(1, ...opts.cats.map((c) => c + 1));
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
    uWrapK: { value: 0.7 },
    uMouse: { value: new THREE.Vector2(99, 99) },
    uHover: { value: 0 },
    uRepel: { value: 0.5 },
    uSel: { value: -1 },
    uSize: { value: 30 * dpr },
    uCat: { value: -1 },
    uCatDir: { value: new THREE.Vector3(0, 0, 1) },
    uCatCos: { value: 1 },
    uCatOn: { value: 0 },
  };

  /* ---------- the regions: one per kind, the projects of that kind clustered round its centre ---------- */
  const catDir = Array.from({ length: K }, (_, k) => new THREE.Vector3(...fib(k, K)));
  const catSize = Array.from({ length: K }, (_, k) => opts.cats.filter((c) => c === k).length);
  const catCos = catSize.map((n) => Math.cos(0.17 + 0.13 * Math.sqrt(Math.max(0, n - 1))));
  const unitPos = new Float32Array(U * 3), unitIdx = new Float32Array(U), unitCat = new Float32Array(U);
  {
    const seen = new Array(K).fill(0), up = new THREE.Vector3(0, 1, 0), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), p = new THREE.Vector3();
    opts.cats.forEach((k, i) => {
      const j = seen[k]++, c = catDir[k];
      t1.crossVectors(c, Math.abs(c.y) > 0.95 ? t2.set(1, 0, 0) : up).normalize();
      t2.crossVectors(c, t1);
      const rho = 0.13 * Math.sqrt(j), th = j * 2.39996;
      p.copy(c).addScaledVector(t1, Math.cos(th) * Math.tan(rho)).addScaledVector(t2, Math.sin(th) * Math.tan(rho)).normalize();
      unitPos.set([p.x, p.y, p.z], i * 3);
      unitIdx[i] = i;
      unitCat[i] = k;
    });
  }

  /* ---------- the field ---------- */
  const text = new Float32Array(N * 3), sphere = new Float32Array(N * 3), cloud = new Float32Array(N * 3), seed = new Float32Array(N);
  const line = new Float32Array(N), edge = new Float32Array(N);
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
  geo.setAttribute("aLine", new THREE.BufferAttribute(line, 1));
  geo.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));

  const common = /* glsl */ `
    uniform float uForm, uMorph, uTime, uR, uWrapK, uHover, uRepel, uSel, uSize, uCat, uCatCos, uCatOn;
    uniform mat3 uRot; uniform vec3 uCenter, uCatDir; uniform vec2 uMouse;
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
      attribute vec3 aSphere; attribute vec3 aCloud; attribute float aSeed; attribute float aLine; attribute float aEdge;
      ${common}
      void main() {
        // a: the name goes onto the globe; b: each point leaves its letter for its own place on the sphere
        float a = smoothstep(0., .42, uMorph);
        float b = smoothstep(.45 + aSeed * .3, .7 + aSeed * .3, uMorph);

        // name form, with the cursor parting it
        vec3 t = position;
        t.xy += vec2(sin(uTime * .8 + aSeed * 40.), cos(uTime * .7 + aSeed * 31.)) * .0025;
        vec2 d = t.xy - uMouse; float L = length(d);
        float f = (1. - smoothstep(0., uRepel, L)) * uHover * (1. - a);
        t.xy += (L > .0001 ? d / L : vec2(0.)) * f * uRepel * .42;

        // the name wrapped round the globe, turning as the scroll goes on
        vec2 q = position.xy * uWrapK / uR;
        float lon = q.x - smoothstep(.2, .85, uMorph) * 2.8;
        float lat = clamp(q.y, -1.35, 1.35);
        vec3 w = vec3(sin(lon) * cos(lat), sin(lat), cos(lon) * cos(lat));
        // then along the surface to its place on the sphere (which the drag / drift turns)
        vec3 n = uRot * aSphere;
        vec3 g = normalize(mix(w, n, b) + vec3(0., 1e-4, 0.));
        vec3 p = mix(t, g * uR + uCenter, a);
        // a little air on the way from the page to the globe
        p.z += sin(a * 3.14159) * .35 * (.4 + aSeed);

        // intro: condense out of the scattered field
        float k = smoothstep(aSeed * .35, aSeed * .35 + .65, uForm);
        p = mix(aCloud, p, k);

        // name: the first line bright, the second dim; the letter edges a touch brighter so they read crisp
        float ink = mix(1., .34, aLine) * mix(.74, 1., aEdge) * .95;
        // on the globe the far side fades; the sphere gets a lit rim so it reads round, not flat
        float front = smoothstep(-.35, .6, g.z);
        float rim = pow(1. - abs(g.z), 3.) * step(-.1, g.z);
        float globeName = ink * mix(.12, 1., front);
        float sph = mix(.05, .48, front) + rim * .3;
        // a lit region (a kind of work)
        float lit = smoothstep(uCatCos - .02, uCatCos + .02, dot(aSphere, uCatDir)) * uCatOn * b * front;

        vSig = max(step(.985, aSeed) * (1. - a) * (1. - aLine * .7), max(f * .9, lit * .8));
        vA = mix(.22, 1., k) * mix(ink, mix(globeName, sph, b), a) + lit * .5;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        // ~2px in the name; on the sphere smaller at the back than at the front
        float sz = mix(.07, mix(.066, .056 * mix(.6, 1.15, front), b), a);
        gl_PointSize = uSize * sz * (1. + vSig * .5 + f * .6) * 7. / -mv.z;
      }`,
  });
  const field = new THREE.Points(geo, fieldMat);
  field.frustumCulled = false;
  scene.add(field);

  /* ---------- project units on the sphere ---------- */
  const ugeo = new THREE.BufferGeometry();
  ugeo.setAttribute("position", new THREE.BufferAttribute(unitPos, 3));
  ugeo.setAttribute("aIdx", new THREE.BufferAttribute(unitIdx, 1));
  ugeo.setAttribute("aCat", new THREE.BufferAttribute(unitCat, 1));
  const unitMat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    fragmentShader: frag,
    vertexShader: /* glsl */ `
      attribute float aIdx; attribute float aCat;
      ${common}
      void main() {
        vec3 n = uRot * position;
        vec3 p = n * uR * 1.004 + uCenter;
        float on = smoothstep(.82, 1., uMorph);
        float sel = 1. - step(.5, abs(aIdx - uSel));
        float hl = (1. - step(.5, abs(aCat - uCat))) * uCatOn;
        float front = smoothstep(-.35, .6, n.z);
        vSig = max(sel, hl * .85);
        vA = max(mix(.16, 1., front), max(sel, hl * front)) * on;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * (1.1 + front * .3 + hl * .45 + sel * (.9 + sin(uTime * 6.) * .15)) / -mv.z * on;
      }`,
  });
  const units = new THREE.Points(ugeo, unitMat);
  units.frustumCulled = false;
  scene.add(units);

  /* ---------- layout ---------- */
  let W = 0, H = 0, visW = 0, px2w = 0;
  const layoutName = () => {
    if (W < 1 || H < 1) return;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif";
    const c = document.createElement("canvas");
    const cw = Math.ceil(W), ch = Math.ceil(H);
    c.width = cw; c.height = ch;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.font = `800 100px ${family}`;
    g.letterSpacing = "-5px";
    const widest = Math.max(...opts.lines.map((l) => g.measureText(l).width));
    const size = Math.min((W * (mobile ? 0.92 : 0.86)) / (widest / 100), H * 0.3);
    g.font = `800 ${size}px ${family}`;
    g.letterSpacing = `${-size * 0.05}px`;
    g.fillStyle = "#fff";
    const lh = size * 0.84, cy = H * (mobile ? 0.4 : 0.44);
    let nameW = 0;
    opts.lines.forEach((l, k) => {
      const lw = g.measureText(l).width;
      nameW = Math.max(nameW, lw);
      g.fillText(l, (W - lw) / 2, cy + (k - (opts.lines.length - 1) / 2) * lh + size * 0.36);
    });
    // the wrapped name reaches WRAP_SPAN round the globe
    u.uWrapK.value = (WRAP_SPAN * place.r) / Math.max(1e-3, nameW * px2w);

    const img = g.getImageData(0, 0, cw, ch).data;
    const ink = (x: number, y: number) => x >= 0 && y >= 0 && x < cw && y < ch && img[(y * cw + x) * 4 + 3] > 128;
    let filled = 0;
    for (let i = 3; i < img.length; i += 16) if (img[i] > 128) filled++;
    const step = Math.max(1, Math.sqrt((filled * 4) / N) * 0.92);
    // sample finer than the spacing, and sort the hits into letter edges and letter insides
    const fine = Math.max(1, step * 0.6), r = Math.max(2, Math.round(step * 1.1));
    const rim: number[] = [], body: number[] = [];
    for (let y = 0; y < ch; y += fine)
      for (let x = 0; x < cw; x += fine) {
        const xi = x | 0, yi = y | 0;
        if (!ink(xi, yi)) continue;
        const isEdge = !ink(xi + r, yi) || !ink(xi - r, yi) || !ink(xi, yi + r) || !ink(xi, yi - r);
        (isEdge ? rim : body).push(xi, yi);
      }
    // about 45% of the points trace the outlines, the rest fill the letters evenly
    const ne = Math.min(rim.length / 2, Math.round(N * 0.45)), ni = N - ne;
    const picks: [number, number, number][] = [];
    const take = (src: number[], n: number, isEdge: number) => {
      const m = src.length / 2;
      // a random sample without repeats (even strides over the grid rows would draw moiré bands);
      // if there are too few candidates, the rest repeat with a little more jitter
      const order = Array.from({ length: m }, (_, i) => i);
      for (let i = 0; i < Math.min(n, m); i++) { const r = i + ((Math.random() * (m - i)) | 0); [order[i], order[r]] = [order[r], order[i]]; }
      for (let i = 0; i < n; i++) {
        const j = i < m ? order[i] : (Math.random() * m) | 0;
        const jit = i < m ? 0.5 : 1.2;
        picks.push([(src[j * 2] ?? W / 2) + (Math.random() - 0.5) * jit, (src[j * 2 + 1] ?? H / 2) + (Math.random() - 0.5) * jit, isEdge]);
      }
    };
    take(rim, ne, 1);
    take(body, ni, 0);
    // top to bottom, so the top of the name goes to the top of the sphere
    picks.sort((p, q) => p[1] - q[1]);
    picks.forEach(([x, y, e], i) => {
      text[i * 3] = (x - W / 2) * px2w;
      text[i * 3 + 1] = (H / 2 - y) * px2w;
      line[i] = y > cy ? 1 : 0;
      edge[i] = e;
    });
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aLine.needsUpdate = true;
    geo.attributes.aEdge.needsUpdate = true;
  };
  /** Where the sphere sits, in world units; desktop: right of centre, phone: upper middle. */
  let place: Placement = { x: 0, y: 0, r: 1.35 };
  /** phone only: px at the top (header + label row) and bottom (the archive text) the sphere must keep clear of */
  let clear = { top: 0, bottom: 0 };
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    // collapsed for a moment (leaving the page, a hidden tab): keep the last layout, the observer calls again once it has a size
    if (r.width < 1 || r.height < 1) return;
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
  /** the region lit from the list (-1: none); otherwise the selected project's region is lit softly */
  let hoverCat = -1, litCat = -1;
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
      if (i >= 0) {
        // mouse: the hovered point is already chosen, a click opens it; touch: the first tap reads it, the second opens it
        const touch = e.pointerType !== "mouse";
        if (touch && i !== sel) { choose(i); idleT = -4; }
        else { choose(i); idleT = -4; opts.onOpen(i); }
      }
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
  /** the project nearest the front and middle (within the lit region, when one is lit from the list) */
  const frontMost = () => {
    let best = -1, bz = -9;
    for (let i = 0; i < U; i++) {
      if (i === sel || (hoverCat >= 0 && opts.cats[i] !== hoverCat)) continue;
      const p = screenOf(i);
      const cx = (place.x / visW + 0.5) * W, cy = (0.5 - place.y / VIS_H) * H;
      const z = p.facing - Math.abs(p.y - cy) / H * 1.2 - Math.abs(p.x - cx) / W * 0.6;
      if (z > bz) { bz = z; best = i; }
    }
    return best < 0 ? Math.max(0, sel) : best;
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
    const inArchive = u.uMorph.value > 0.95;

    if (hoverCat >= 0 && !ptr.down) {
      // a region named in the list: turn it to face the viewer
      const c = catDir[hoverCat];
      const ty = Math.atan2(-c.x, c.z), tx = Math.max(-0.6, Math.min(0.9, Math.atan2(c.y, Math.hypot(c.x, c.z))));
      const k = Math.min(1, dt * 3.2);
      ry += turn(ty - ry) * k; rx += (tx - rx) * k;
      vy = 0; vx = 0;
    } else {
      if (!ptr.down) { vy += (0.14 - vy) * 0.03; vx += (0 - vx) * 0.05; }
      ry += vy * dt; rx = Math.max(-0.6, Math.min(0.9, rx + vx * dt));
    }
    rot.setFromMatrix4(m4.makeRotationFromEuler(e3.set(rx, ry, 0)));

    // the lit region: the one named in the list, else the selected project's (softer)
    const want = hoverCat >= 0 ? hoverCat : inArchive && sel >= 0 ? opts.cats[sel] : -1;
    if (want !== litCat) {
      litCat = want;
      u.uCatOn.value = 0;
      if (want >= 0) { u.uCat.value = want; u.uCatDir.value.copy(catDir[want]); u.uCatCos.value = catCos[want]; }
      opts.onCat(want);
    }
    u.uCatOn.value += ((want < 0 ? 0 : hoverCat >= 0 ? 1 : 0.5) - u.uCatOn.value) * Math.min(1, dt * 5);

    const [wx, wy] = toWorld(ptr.x, ptr.y);
    const m = u.uMouse.value;
    m.x += (wx - m.x) * 0.18; m.y += (wy - m.y) * 0.18;
    u.uHover.value += ((ptr.in ? 1 : 0) - u.uHover.value) * 0.08; // touch: only while the finger is down

    if (live && inArchive) {
      let over = false;
      if (ptr.in && !ptr.touch && !ptr.down) {
        const i = nearest(ptr.x, ptr.y);
        if (i >= 0) { choose(i); idleT = -2; over = true; }
      }
      canvas.style.cursor = over ? "pointer" : "";
      idleT += dt;
      if (idleT > (hoverCat >= 0 ? 1.6 : 2.8)) { idleT = 0; choose(frontMost()); }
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
    /** light a region (a kind of work) and turn it to the front; -1 lets it go */
    highlight(k: number) {
      hoverCat = k;
      idleT = 99; // pick a project in the region right away
    },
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
