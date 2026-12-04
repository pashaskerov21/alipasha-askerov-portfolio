import * as THREE from "three";

/**
 * Point field that condenses into the name. Units are CSS pixels (orthographic
 * camera, origin at the canvas centre), so the type layout maps 1:1 to the screen.
 */
export function latentEngine(canvas: HTMLCanvasElement, lines: string[], form: { value: number } = { value: 0 }) {
  const mobile = innerWidth < 768;
  const N = mobile ? 5200 : 14000;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
  const dpr = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(dpr);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);

  const target = new Float32Array(N * 3);
  const cloud = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = Math.random();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(target, 3)); // aTarget; position doubles as bounds
  geo.setAttribute("aCloud", new THREE.BufferAttribute(cloud, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));

  const u = {
    uTime: { value: 0 },
    uForm: form,
    uScatter: { value: 0 },
    uMouse: { value: new THREE.Vector2(-9999, -9999) },
    uHover: { value: 0 },
    uSize: { value: (mobile ? 1.9 : 2.1) * dpr },
    uR: { value: mobile ? 70 : 120 },
    uFg: { value: new THREE.Color("#e8e6e1") },
    uSig: { value: new THREE.Color("#ff4d00") },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aCloud; attribute float aSeed;
      uniform float uTime, uForm, uScatter, uHover, uSize, uR; uniform vec2 uMouse;
      varying float vA; varying float vSig;
      void main() {
        float s0 = aSeed * 0.35;
        float k = smoothstep(s0, s0 + 0.65, uForm);
        vec3 p = mix(aCloud, position, k);
        // idle drift: tight when formed, loose while in the cloud
        p.xy += vec2(sin(uTime * .8 + aSeed * 40.), cos(uTime * .7 + aSeed * 31.)) * (.5 + (1. - k) * 7.);
        // cursor pushes points aside
        vec2 d = p.xy - uMouse; float L = length(d);
        float f = (1. - smoothstep(0., uR, L)) * uHover;
        p.xy += (L > .001 ? d / L : vec2(0.)) * f * uR * .42;
        // scrolling away scatters the name back into the field
        p += (aCloud - position) * uScatter * (.35 + aSeed * .9);
        vSig = max(step(.985, aSeed), f * .9);
        vA = mix(.22, .95, k) * (1. - uScatter * .55);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        gl_PointSize = uSize * (1. + vSig * .5 + f * .6);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFg, uSig; varying float vA; varying float vSig;
      void main() {
        vec2 c = gl_PointCoord - .5; float r = length(c);
        if (r > .5) discard;
        gl_FragColor = vec4(mix(uFg, uSig, vSig), smoothstep(.5, .15, r) * vA);
      }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  let W = 0, H = 0, disposed = false;
  /** Sample the name's filled pixels into N target points. */
  const layout = () => {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    renderer.setSize(W, H, false);
    camera.left = -W / 2; camera.right = W / 2; camera.top = H / 2; camera.bottom = -H / 2;
    camera.updateProjectionMatrix();

    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif";
    const c = document.createElement("canvas");
    c.width = Math.ceil(W); c.height = Math.ceil(H);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    // fit the longest line to the width
    g.font = `800 100px ${family}`;
    g.letterSpacing = "-5px";
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    const size = Math.min((W * (mobile ? 0.9 : 0.86)) / (widest / 100), H * 0.3);
    g.font = `800 ${size}px ${family}`;
    g.letterSpacing = `${-size * 0.05}px`;
    g.fillStyle = "#fff";
    g.textBaseline = "alphabetic";
    const lh = size * 0.84, cy = H * (mobile ? 0.4 : 0.44);
    lines.forEach((l, k) => {
      const lw = g.measureText(l).width;
      g.fillText(l, (W - lw) / 2, cy + (k - (lines.length - 1) / 2) * lh + size * 0.36);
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
      const jitter = n >= N || i < n ? 0.4 : 1.2;
      target[i * 3] = (cand[j * 2] ?? W / 2) - W / 2 + (Math.random() - 0.5) * jitter;
      target[i * 3 + 1] = H / 2 - (cand[j * 2 + 1] ?? H / 2) + (Math.random() - 0.5) * jitter;
      target[i * 3 + 2] = 0;
      // the field: wider than the screen, so scattering reads as space rather than a box
      cloud[i * 3] = (Math.random() - 0.5) * W * 1.6;
      cloud[i * 3 + 1] = (Math.random() - 0.5) * H * 1.6;
      cloud[i * 3 + 2] = 0;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aCloud.needsUpdate = true;
  };

  const mouse = { x: -9999, y: -9999, on: 0 };
  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left - W / 2;
    mouse.y = H / 2 - (e.clientY - r.top);
    mouse.on = e.clientY > r.top && e.clientY < r.bottom ? 1 : 0;
  };
  const onUp = (e: PointerEvent) => { if (e.pointerType !== "mouse") mouse.on = 0; };
  const onLeave = () => (mouse.on = 0);

  let raf = 0, visible = true, last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    u.uTime.value += dt;
    const m = u.uMouse.value;
    if (m.x < -9000) m.set(mouse.x, mouse.y);
    m.x += (mouse.x - m.x) * 0.18;
    m.y += (mouse.y - m.y) * 0.18;
    u.uHover.value += (mouse.on - u.uHover.value) * 0.08;
    renderer.render(scene, camera);
    if (visible) raf = requestAnimationFrame(loop);
  };

  let ready = false;
  document.fonts.ready.then(() => { if (!disposed) { layout(); ready = true; } });
  const ro = new ResizeObserver(() => { if (ready) layout(); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    cancelAnimationFrame(raf);
    if (visible) { last = performance.now(); raf = requestAnimationFrame(loop); }
  });
  io.observe(canvas);
  addEventListener("pointermove", onMove, { passive: true });
  addEventListener("pointerup", onUp);
  document.addEventListener("pointerleave", onLeave);

  return {
    u,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp);
      document.removeEventListener("pointerleave", onLeave);
      geo.dispose(); mat.dispose(); renderer.dispose();
    },
  };
}
