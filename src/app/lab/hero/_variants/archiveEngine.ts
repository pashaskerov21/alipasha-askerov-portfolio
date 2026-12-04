import * as THREE from "three";

const fib = (i: number, n: number, r: number) => {
  const y = 1 - (2 * (i + 0.5)) / n, rad = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
  return new THREE.Vector3(Math.cos(th) * rad * r, y * r, Math.sin(th) * rad * r);
};

/**
 * The preloader's sphere, kept: a smooth point surface with one brighter
 * point per project. Drag to turn it; `pick` reports the project point
 * nearest the pointer (or, idle, the one facing the viewer).
 */
export function archiveEngine(canvas: HTMLCanvasElement, count: number, onPick: (i: number) => void, form: { value: number } = { value: 0 }) {
  const mobile = innerWidth < 768;
  const N = mobile ? 3000 : 7000, R = 1.35;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  const dpr = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.z = 7;
  const group = new THREE.Group();
  group.rotation.x = 0.35;
  scene.add(group);

  const u = {
    uForm: form,
    uSel: { value: -1 },
    uSize: { value: 30 * dpr },
    uTime: { value: 0 },
  };
  const vert = (big: boolean) => /* glsl */ `
    attribute vec3 aCloud; attribute float aSeed; attribute float aIdx;
    uniform float uForm, uSel, uSize, uTime;
    varying float vA; varying float vSel;
    void main() {
      float k = smoothstep(aSeed * .3, aSeed * .3 + .7, uForm);
      vec3 p = mix(aCloud, position, k);
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      vec3 n = normalize((modelViewMatrix * vec4(position, 0.)).xyz);
      float front = smoothstep(-.35, .6, n.z);
      vSel = ${big ? "1. - step(.5, abs(aIdx - uSel))" : "0."};
      vA = ${big ? "mix(.18, 1., front)" : "mix(.07, .5, front)"} * mix(.3, 1., k);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = uSize * ${big ? "(1.25 + vSel * .9 + sin(uTime * 6.) * vSel * .15)" : ".42"} / -mv.z;
    }`;
  const frag = /* glsl */ `
    varying float vA; varying float vSel;
    void main() {
      vec2 c = gl_PointCoord - .5; float r = length(c);
      if (r > .5) discard;
      vec3 col = mix(vec3(.91, .9, .88), vec3(1., .3, 0.), vSel);
      gl_FragColor = vec4(col, smoothstep(.5, .2, r) * max(vA, vSel));
    }`;

  const build = (n: number, r: number, big: boolean) => {
    const pos = new Float32Array(n * 3), cloud = new Float32Array(n * 3), seed = new Float32Array(n), idx = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = fib(i, n, r);
      pos.set([v.x, v.y, v.z], i * 3);
      const c = new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 6);
      cloud.set([c.x, c.y, c.z], i * 3);
      seed[i] = Math.random();
      idx[i] = i;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aCloud", new THREE.BufferAttribute(cloud, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.setAttribute("aIdx", new THREE.BufferAttribute(idx, 1));
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vert(big), fragmentShader: frag, transparent: true, depthWrite: false });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    group.add(p);
    return { g, m, pos };
  };
  const field = build(N, R, false);
  const units = build(count, R * 1.002, true);

  let W = 0, H = 0;
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // keep the whole sphere in frame on narrow boxes
    camera.position.z = 7 * Math.max(1, 1.05 / (W / H));
    camera.updateProjectionMatrix();
  };

  // interaction
  const ptr = { x: 0, y: 0, in: false, down: false, lx: 0, ly: 0, moved: 0 };
  let vy = 0.14, vx = 0, idleT = 0, sel = -1;
  const onDown = (e: PointerEvent) => { ptr.down = true; ptr.lx = e.clientX; ptr.ly = e.clientY; ptr.moved = 0; canvas.setPointerCapture(e.pointerId); };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top;
    ptr.in = e.pointerType === "mouse" && ptr.x >= 0 && ptr.y >= 0 && ptr.x <= W && ptr.y <= H;
    if (ptr.down) {
      const dx = e.clientX - ptr.lx, dy = e.clientY - ptr.ly;
      ptr.moved += Math.abs(dx) + Math.abs(dy);
      vy = dx * 0.25; vx = dy * 0.25;
      ptr.lx = e.clientX; ptr.ly = e.clientY;
    }
  };
  const onUp = (e: PointerEvent) => {
    ptr.down = false;
    if (ptr.moved < 6) { // a tap picks the nearest unit
      const r = canvas.getBoundingClientRect();
      const i = nearest(e.clientX - r.left, e.clientY - r.top);
      if (i >= 0) { choose(i); idleT = -4; }
    }
  };
  const onLeave = () => (ptr.in = false);
  canvas.addEventListener("pointerdown", onDown);
  addEventListener("pointermove", onMove, { passive: true });
  canvas.addEventListener("pointerup", onUp);
  document.addEventListener("pointerleave", onLeave);

  const v = new THREE.Vector3();
  const screen = (i: number) => {
    v.fromArray(units.pos, i * 3).applyMatrix4(group.matrixWorld);
    const facing = v.z; // camera looks down -z; positive z faces the viewer
    v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, facing };
  };
  const nearest = (x: number, y: number) => {
    let best = -1, bd = 60 * 60;
    for (let i = 0; i < count; i++) {
      const p = screen(i);
      if (p.facing < 0.2) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const frontMost = () => {
    let best = 0, bz = -9;
    for (let i = 0; i < count; i++) {
      const p = screen(i);
      // prefer points just right of centre so the label has room
      const z = p.facing - Math.abs(p.y / H - 0.45) * 0.8 - Math.abs(p.x / W - 0.5) * 0.4;
      if (z > bz && i !== sel) { bz = z; best = i; }
    }
    return best;
  };
  const choose = (i: number) => { if (i !== sel) { sel = i; u.uSel.value = i; onPick(i); } };

  let raf = 0, visible = true, last = performance.now(), live = false;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    u.uTime.value += dt;
    if (!ptr.down) { vy += (0.14 - vy) * 0.03; vx += (0 - vx) * 0.05; }
    group.rotation.y += vy * dt;
    group.rotation.x = Math.max(-0.6, Math.min(0.9, group.rotation.x + vx * dt));
    group.updateMatrixWorld();

    if (live) {
      if (ptr.in && !ptr.down) {
        const i = nearest(ptr.x, ptr.y);
        if (i >= 0) { choose(i); idleT = -2; }
      }
      idleT += dt;
      if (idleT > 2.8) { idleT = 0; choose(frontMost()); }
      if (sel >= 0) {
        const p = screen(sel);
        tag.update(p.x, p.y, p.facing > 0 ? 1 : 0);
      }
    }
    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(loop);
  };
  const tag: { update: (x: number, y: number, a: number) => void } = { update: () => {} };

  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
  });
  io.observe(canvas);

  return {
    u,
    /** Where the selected unit is on screen, every frame. */
    onTag(fn: (x: number, y: number, a: number) => void) { tag.update = fn; },
    /** Start picking units (after the intro has formed the sphere). */
    live() { live = true; idleT = 99; },
    dispose() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      canvas.removeEventListener("pointerdown", onDown); canvas.removeEventListener("pointerup", onUp);
      removeEventListener("pointermove", onMove); document.removeEventListener("pointerleave", onLeave);
      field.g.dispose(); field.m.dispose(); units.g.dispose(); units.m.dispose(); renderer.dispose();
    },
  };
}
