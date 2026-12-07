import * as THREE from "three";

export const BG = new THREE.Color(0x0e0e0c);
const BONE = new THREE.Color(0xe8e6e1);
// custom shaders write display colours directly (no colour-space step), so they get the background as sRGB
const BG_SRGB = new THREE.Vector3(14 / 255, 14 / 255, 12 / 255);
const SIGNAL = new THREE.Color(0xff4d00);

/** Distances the range is marked at (metres). */
export const MARKS = [10, 25, 50, 75];
/** The range opens like a fan: the side baffles' x at a given depth. */
export const sideX = (z: number) => 7 + Math.abs(z) * 0.5;
export const FAR = 120;
/** The shooter's bench: its top (y), half its width, and its front and back (z). A dropped magazine lands on it. */
export const BENCH = { top: 0.92, halfW: 1.5, z0: -1.33, z1: -0.63 };

/** A text label drawn on a canvas, in the site's mono face. */
function label(text: string, opts: { w?: number; h?: number; color?: string; size?: number; box?: boolean } = {}) {
  const { w = 256, h = 96, color = "#e8e6e1", size = 44, box = true } = opts;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d")!;
  const mono = getComputedStyle(document.body).getPropertyValue("--font-mono").trim() || "monospace";
  if (box) {
    x.fillStyle = "rgba(14,14,12,0.92)"; x.fillRect(0, 0, w, h);
    x.strokeStyle = "rgba(232,230,225,0.35)"; x.lineWidth = 3; x.strokeRect(1.5, 1.5, w - 3, h - 3);
  }
  x.fillStyle = color;
  x.font = `500 ${size}px ${mono}, monospace`;
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The range: a dark floor with a measured grid, side baffles that open out like a fan, overhead
 * baffles, distance boards, a berm at the far end, the shooter's bench, and dust in the air.
 */
export function buildWorld(phone: boolean) {
  const scene = new THREE.Scene();
  scene.background = BG;
  scene.fog = new THREE.FogExp2(BG, 0.0085);
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);

  // floor: a fine metre grid and a ten-metre grid, fading out with distance
  const floorU = { uCam: { value: new THREE.Vector3() }, uBg: { value: BG_SRGB } };
  const floor = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)),
    keep(new THREE.ShaderMaterial({
      uniforms: floorU,
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uCam, uBg;
        varying vec3 vW;
        float grid(vec2 p, float s) {
          vec2 g = abs(fract(p / s - .5) - .5) * s;
          vec2 w = fwidth(p) * 1.2;
          vec2 l = 1. - smoothstep(vec2(0.), w, g);
          return max(l.x, l.y);
        }
        void main() {
          float d = length(vW.xz - uCam.xz);
          float near = 1. - smoothstep(15., 80., d);
          vec3 c = vec3(.07, .07, .064);
          c += vec3(.91, .9, .88) * (grid(vW.xz, 1.) * .045 * near + grid(vW.xz, 10.) * .1);
          float f = 1. - exp(-pow(d * .0085, 2.));
          gl_FragColor = vec4(mix(c, uBg, f), 1.);
        }`,
    })),
  );
  scene.add(floor);

  // lines: the baffles, the bench, the posts (one geometry)
  const L: number[] = [];
  const seg = (a: number[], b: number[]) => L.push(...a, ...b);
  for (const s of [-1, 1]) {
    // side baffles: posts every few metres along the fan, with a top and a mid rail
    let prev: number[] | null = null;
    for (let z = -2; z >= -FAR; z -= 8) {
      const x = s * sideX(z), h = 3.2 + Math.abs(z) * 0.015;
      seg([x, 0, z], [x, h, z]);
      if (prev) { seg([prev[0], prev[1], prev[2]], [x, h, z]); seg([prev[0], prev[1] * 0.45, prev[2]], [x, h * 0.45, z]); }
      prev = [x, h, z];
    }
  }
  const lineMat = keep(new THREE.LineBasicMaterial({ color: BONE, transparent: true, opacity: 0.22 }));
  const lines = new THREE.LineSegments(
    keep(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(L, 3))),
    lineMat,
  );
  scene.add(lines);
  // overhead baffles near the line, and the booth around the shooter: the range's own furniture (a team battle clears it)
  const L2: number[] = [];
  const seg2 = (a: number[], b: number[]) => L2.push(...a, ...b);
  for (const z of [-5, -14, -26]) {
    const x = sideX(z), y = 5.2;
    seg2([-x, y, z], [x, y, z]);
    seg2([-x, y - 0.9, z], [x, y - 0.9, z]);
    for (let k = -x; k <= x; k += 2) seg2([k, y, z], [k, y - 0.9, z]);
  }
  seg2([-1.5, 0, -0.9], [-1.5, 2.7, -0.9]); seg2([1.5, 0, -0.9], [1.5, 2.7, -0.9]); seg2([-1.5, 2.7, -0.9], [1.5, 2.7, -0.9]);
  const overhead = new THREE.LineSegments(keep(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(L2, 3))), lineMat);
  scene.add(overhead);
  /** everything that belongs to the range alone: overhead baffles, booth, bench, distance marks and boards */
  const furniture: THREE.Object3D[] = [overhead];

  // the bench in front of the shooter
  const bench = new THREE.Mesh(keep(new THREE.BoxGeometry(BENCH.halfW * 2, 0.08, BENCH.z1 - BENCH.z0)), keep(new THREE.MeshBasicMaterial({ color: 0x161614 })));
  bench.position.set(0, BENCH.top - 0.04, (BENCH.z0 + BENCH.z1) / 2);
  scene.add(bench);
  const benchEdge = new THREE.LineSegments(keep(new THREE.EdgesGeometry(bench.geometry)), keep(new THREE.LineBasicMaterial({ color: BONE, transparent: true, opacity: 0.4 })));
  benchEdge.position.copy(bench.position);
  scene.add(benchEdge);

  // distance marks: an orange line across the lanes and a board on each side
  const markMat = keep(new THREE.MeshBasicMaterial({ color: SIGNAL, transparent: true, opacity: 0.55 }));
  for (const d of MARKS) {
    const w = sideX(-d) * 2;
    const line = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, 0.06).rotateX(-Math.PI / 2)), markMat);
    line.position.set(0, 0.01, -d);
    scene.add(line);
    furniture.push(line);
    const tex = keep(label(`${d} M`));
    for (const s of [-1, 1]) {
      const board = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.6 + d * 0.012, (1.6 + d * 0.012) * 0.375)), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true })));
      const x = s * (sideX(-d) - 1.5);
      board.position.set(x, 0.9 + d * 0.01, -d);
      board.lookAt(0, 1.6, 0);
      scene.add(board);
      furniture.push(board);
    }
  }

  // the berm at the far end
  const berm = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(sideX(-FAR) * 2 + 20, 26)),
    keep(new THREE.ShaderMaterial({
      uniforms: { uBg: { value: BG_SRGB } },
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uBg; varying vec2 vUv;
        void main(){
          float l = smoothstep(.04, 0., abs(fract(vUv.y * 26.) - .5) - .44);
          vec3 c = mix(vec3(.1, .1, .092), vec3(.16, .16, .15), l * .5);
          gl_FragColor = vec4(mix(c, uBg, .55 + vUv.y * .3), 1.);
        }`,
    })),
  );
  berm.position.set(0, 13, -FAR - 4);
  scene.add(berm);

  // dust drifting in the lanes
  const N = phone ? 300 : 900;
  const dp = new Float32Array(N * 3), ds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const z = -3 - Math.random() * 100;
    dp[i * 3] = (Math.random() * 2 - 1) * sideX(z);
    dp[i * 3 + 1] = Math.random() * 6;
    dp[i * 3 + 2] = z;
    ds[i] = Math.random();
  }
  const dustU = { uTime: { value: 0 }, uScale: { value: 1 } };
  const dg = keep(new THREE.BufferGeometry());
  dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
  dg.setAttribute("aSeed", new THREE.BufferAttribute(ds, 1));
  const dust = new THREE.Points(dg, keep(new THREE.ShaderMaterial({
    uniforms: dustU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uScale; attribute float aSeed; varying float vA;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * .13 + aSeed * 40.) * .6;
        p.y += sin(uTime * .09 + aSeed * 23.) * .4;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (.6 + aSeed) * .03 / -mv.z;
        vA = (.08 + aSeed * .12) * (1. - smoothstep(30., 90., -mv.z));
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){ vec2 d = gl_PointCoord - .5; if (dot(d, d) > .25) discard; gl_FragColor = vec4(vec3(.91, .9, .88) * vA, 1.); }`,
  })));
  dust.frustumCulled = false;
  scene.add(dust);

  return {
    scene,
    floor,
    berm,
    /** the firing bench and its outline (the battleground takes it away: a wall stands there instead) */
    bench: [bench, benchEdge] as THREE.Object3D[],
    /** the range's furniture (overhead baffles, booth, distance marks and boards): a team battle takes it all away */
    furniture,
    /** the side baffles along the fan: the 1-vs-N battleground keeps them (its foes run between them), a team battle takes them away */
    baffles: lines,
    /** per frame: the camera for the floor's fade, the time for the dust */
    update(t: number, cam: THREE.Camera, scale: number) {
      floorU.uCam.value.copy(cam.position);
      dustU.uTime.value = t;
      dustU.uScale.value = scale;
    },
    dispose() { disposables.forEach((d) => d.dispose()); },
  };
}

export { label };
