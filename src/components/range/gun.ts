import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * A rifle as a point cloud. The model's surfaces and sharp edges are sampled into points, in a
 * canonical frame: muzzle toward −z, top up (+y), right side +x, true length in metres. Each point
 * keeps which part it belongs to (body, bolt, magazine, the rounds in it, the magazine catch: the
 * model's bones, or its nodes' names), so each can move on its own, and its material's tone (dark steel, wood).
 */
export type Cloud = {
  n: number;
  pos: Float32Array;
  part: Float32Array;
  tone: Float32Array;
  warm: Float32Array;
  edge: Float32Array;
  /** 1 on the iron sights (hidden while aiming through them: solid sights are drawn there instead) */
  sight: Float32Array;
  /** front of the muzzle (z) and the height of the bore there */
  muzzleZ: number;
  boreY: number;
  /** top of the receiver, where a sight sits */
  topY: number;
  /** the model's own surfaces in the same frame (the real rifle, as built), each vertex tagged with its part */
  solid: SolidPart[];
  /** a scope on the model itself: its line of sight and the back (eye end) of it, if `scopeMeshes` named it */
  scope?: { cx: number; axis: number; rear: number; r: number };
};
export type SolidPart = { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[] };

/** Where things are on the rifle (all in the cloud's frame, metres). */
export type Landmarks = {
  muzzleZ: number;
  boreY: number;
  /** the bore's x (models are rarely centred on it) */
  cx: number;
  /** the dust cover: its top and its front and back */
  coverY: number;
  coverZ: [number, number];
  /** the magazine's front hook: it rocks about this point going in and out */
  pivot: THREE.Vector3;
  /** the middle of the magazine */
  magMid: THREE.Vector3;
  /** the bottom of the rear sight's notch and the tip of the front post (null: no iron sights) */
  notch: THREE.Vector3 | null;
  post: THREE.Vector3 | null;
};

export const PART = { body: 0, bolt: 1, mag: 2, round: 3, release: 4 } as const;
const partOf = (bone: string) =>
  /bolt|handle/i.test(bone) ? PART.bolt : /release/i.test(bone) ? PART.release : /bullet/i.test(bone) ? PART.round : /mag|clip/i.test(bone) ? PART.mag : PART.body;
const isMag = (p: number) => p === PART.mag || p === PART.round;
/** a part without bones: from the name of its node or the nearest named one above it */
const nodePart = (o: THREE.Object3D | null) => { for (; o; o = o.parent) { const k = partOf(o.name); if (k !== PART.body) return k; } return PART.body; };

/** Triangles (9 coords + part, tone, warm) and crease edges (6 coords + part, tone, warm), with their sizes. */
export type Soup = { tris: number[]; areas: number[]; segs: number[]; lens: number[] };
export const soup = (): Soup => ({ tris: [], areas: [], segs: [], lens: [] });

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();

/** Add a mesh (positions already in place) to the soup: its faces, and the creases where faces meet at an angle. */
export function addMesh(s: Soup, world: Float32Array, index: ArrayLike<number> | null, vpart: Uint8Array | number, tone: number | Float32Array, warm: number | Float32Array, crease = 24) {
  const count = world.length / 3;
  const pv = (i: number) => (typeof vpart === "number" ? vpart : vpart[i]);
  const tv = (i: number) => (typeof tone === "number" ? tone : tone[i]);
  const wv = (i: number) => (typeof warm === "number" ? warm : warm[i]);
  const tc = index ? index.length / 3 : count / 3;
  for (let t = 0; t < tc; t++) {
    const ia = index ? index[t * 3] : t * 3, ib = index ? index[t * 3 + 1] : t * 3 + 1, ic = index ? index[t * 3 + 2] : t * 3 + 2;
    A.fromArray(world, ia * 3); B.fromArray(world, ib * 3); C.fromArray(world, ic * 3);
    const area = e1.subVectors(B, A).cross(e2.subVectors(C, A)).length() / 2;
    if (!(area > 0)) continue;
    const part = pv(ia) === pv(ib) ? pv(ia) : pv(ic);
    s.tris.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z, part, (tv(ia) + tv(ib) + tv(ic)) / 3, (wv(ia) + wv(ib) + wv(ic)) / 3);
    s.areas.push(area);
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute("position", new THREE.BufferAttribute(world, 3));
  if (index) eg.setIndex(Array.from(index));
  const edges = new THREE.EdgesGeometry(eg, crease);
  const E = edges.attributes.position.array as Float32Array;
  const at = new Map<string, number>();
  for (let i = 0; i < count; i++) at.set(`${world[i * 3]},${world[i * 3 + 1]},${world[i * 3 + 2]}`, i);
  for (let k = 0; k < E.length; k += 6) {
    const len = Math.hypot(E[k + 3] - E[k], E[k + 4] - E[k + 1], E[k + 5] - E[k + 2]);
    if (!(len > 0)) continue;
    const i = at.get(`${E[k]},${E[k + 1]},${E[k + 2]}`);
    s.segs.push(E[k], E[k + 1], E[k + 2], E[k + 3], E[k + 4], E[k + 5], i === undefined ? PART.body : pv(i), i === undefined ? tv(0) : tv(i), i === undefined ? wv(0) : wv(i));
    s.lens.push(len);
  }
  eg.dispose(); edges.dispose();
}

/** Sample n points: most on the surfaces (area-weighted), the rest along the creases (length-weighted). */
export function sample(s: Soup, n: number, edgeShare = 0.34) {
  const pick = (cum: number[], r: number) => { let lo = 0, hi = cum.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; } return lo; };
  const cumA: number[] = []; let sa = 0; for (const a of s.areas) cumA.push((sa += a));
  const cumL: number[] = []; let sl = 0; for (const l of s.lens) cumL.push((sl += l));
  const nE = s.lens.length ? Math.round(n * edgeShare) : 0, nS = n - nE;
  const pos = new Float32Array(n * 3), part = new Float32Array(n), tone = new Float32Array(n), warm = new Float32Array(n), edge = new Float32Array(n);
  const { tris, segs } = s;
  for (let i = 0; i < nS; i++) {
    const t = pick(cumA, Math.random() * sa) * 12;
    let u = Math.random(), w = Math.random();
    if (u + w > 1) { u = 1 - u; w = 1 - w; }
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = tris[t + k] + (tris[t + 3 + k] - tris[t + k]) * u + (tris[t + 6 + k] - tris[t + k]) * w;
    part[i] = tris[t + 9]; tone[i] = tris[t + 10]; warm[i] = tris[t + 11];
  }
  for (let j = 0; j < nE; j++) {
    const i = nS + j, k0 = pick(cumL, Math.random() * sl) * 9, r = Math.random();
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = segs[k0 + k] + (segs[k0 + 3 + k] - segs[k0 + k]) * r;
    part[i] = segs[k0 + 6]; tone[i] = segs[k0 + 7]; warm[i] = segs[k0 + 8]; edge[i] = 1;
  }
  return { pos, part, tone, warm, edge };
}

/** a colour (linear) as the cloud tone: brightness, and how warm (wood, brass) */
const toneOf = (c: THREE.Color): [number, number] => {
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return [Math.min(1, Math.sqrt(lum) * 1.15), Math.max(0, Math.min(1, ((c.r - c.b) / Math.max(0.04, c.r)) * 1.3))];
};

type Texels = (u: number, v: number, out: THREE.Color) => THREE.Color;
const texCache = new WeakMap<THREE.Texture, Texels | null>();

/** read a texture on the CPU: its colour (linear) at a uv, from a small copy of the image */
function texels(t: THREE.Texture): Texels | null {
  if (!texCache.has(t)) texCache.set(t, readTexels(t));
  return texCache.get(t)!;
}
function readTexels(t: THREE.Texture): Texels | null {
  const img = t.image as CanvasImageSource | undefined;
  if (!img || typeof document === "undefined") return null;
  const S = 512;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const x = cv.getContext("2d", { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(img, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data;
  const fr = (a: number) => a - Math.floor(a);
  return (u: number, v: number, out: THREE.Color) => {
    // glTF: uv (0, 0) is the top left of the image
    const px = Math.min(S - 1, Math.floor(fr(u) * S)), py = Math.min(S - 1, Math.floor(fr(t.flipY ? 1 - v : v) * S));
    const k = (py * S + px) * 4;
    return out.setRGB(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, THREE.SRGBColorSpace);
  };
}

export async function loadCloud(
  url: string, n: number, length: number, onProgress?: (p: number) => void,
  /** for a model built in one piece: points in this box (canonical frame) are the magazine */
  magBox?: { y: [number, number]; z: [number, number] },
  /** meshes whose names match are the rifle's own scope: its line of sight is found from them */
  scopeMeshes?: RegExp,
): Promise<Cloud> {
  // progress: the download is the first 45 %, then the model is read mesh by mesh (to 80 %), sampled and framed.
  // Each stage gives the page a frame to paint, or the bar would sit at 0 while the work blocks the thread.
  const tick = async (p: number) => {
    onProgress?.(p);
    await new Promise<void>((r) => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
  };
  const gltf = await new GLTFLoader().loadAsync(url, (e) => e.total && onProgress?.(0.45 * (e.loaded / e.total)));
  await tick(0.45);
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const s = soup();
  const v = new THREE.Vector3();
  const pieces: { world: Float32Array; index: ArrayLike<number> | null; vpart: Uint8Array; uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined; groups: THREE.BufferGeometry["groups"]; name: string; mat: THREE.Material | THREE.Material[] }[] = [];
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  let done = 0;
  for (const m of meshes) {
    const g = m.geometry;
    const count = g.attributes.position.count;
    const sk = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;

    // posed (skinned) positions in world space, and each vertex's part from its strongest bone
    const world = new Float32Array(count * 3);
    const vpart = new Uint8Array(count).fill(sk ? PART.body : nodePart(m));
    for (let i = 0; i < count; i++) {
      m.getVertexPosition(i, v);
      v.applyMatrix4(m.matrixWorld);
      world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z;
      if (sk && si && sw) {
        let best = -1, bi = 0;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > best) { best = w; bi = si.getComponent(i, k); } }
        vpart[i] = partOf(sk.skeleton.bones[bi]?.name ?? "");
      }
    }
    pieces.push({ world, index: g.index?.array ?? null, vpart, uv: g.attributes.uv, groups: g.groups, name: m.name, mat: m.material });
    // the tone: the material colour, times its texture where it has one (read per vertex)
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const base = mat.color ?? new THREE.Color(0.08, 0.08, 0.08);
    const tex = mat.map ? texels(mat.map) : null, uv = g.attributes.uv;
    const c = new THREE.Color();
    if (tex && uv) {
      const tone = new Float32Array(count), warm = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        tex(uv.getX(i), uv.getY(i), c);
        c.multiply(base);
        [tone[i], warm[i]] = toneOf(c);
      }
      addMesh(s, world, g.index?.array ?? null, vpart, tone, warm);
    } else {
      const [tone, warm] = toneOf(c.copy(base));
      addMesh(s, world, g.index?.array ?? null, vpart, tone, warm);
    }
    await tick(0.45 + 0.35 * (++done / meshes.length));
  }
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });

  await tick(0.85);
  const raw = sample(s, n);
  await tick(0.93);
  const { part, tone, warm, edge } = raw;

  // canonical frame: the longest extent is the length, the next the height
  const box = new THREE.Box3().setFromArray(raw.pos);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const ax = [0, 1, 2].sort((a, b) => size.getComponent(b) - size.getComponent(a));
  const L = ax[0], H = ax[1];
  const unit = (k: number) => new THREE.Vector3().setComponent(k, 1);
  const co = (i: number, k: number) => raw.pos[i * 3 + k] - center.getComponent(k);
  const half = size.getComponent(L) / 2;
  // the muzzle is the thin end
  let lo0 = Infinity, lo1 = -Infinity, hi0 = Infinity, hi1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const l = co(i, L), h = co(i, H);
    if (l > half * 0.88) { hi0 = Math.min(hi0, h); hi1 = Math.max(hi1, h); }
    if (l < -half * 0.88) { lo0 = Math.min(lo0, h); lo1 = Math.max(lo1, h); }
  }
  const muzzleDir = unit(L).multiplyScalar(hi1 - hi0 < lo1 - lo0 ? 1 : -1);
  // the magazine hangs below; without one, the bore runs along the top
  let magH = 0, magN = 0, allH = 0, endH = 0, endN = 0;
  for (let i = 0; i < n; i++) {
    const h = co(i, H);
    allH += h;
    if (isMag(part[i])) { magH += h; magN++; }
    if (co(i, L) * muzzleDir.getComponent(L) > half * 0.9) { endH += h; endN++; }
  }
  allH /= n;
  const below = magN > 50 ? magH / magN < allH : endH / Math.max(1, endN) > allH;
  const up = unit(H).multiplyScalar(below ? 1 : -1);
  const eZ = muzzleDir.clone().negate(), eY = up, eX = new THREE.Vector3().crossVectors(eY, eZ);
  const k = length / size.getComponent(L);

  const pos = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.set(raw.pos[i * 3], raw.pos[i * 3 + 1], raw.pos[i * 3 + 2]).sub(center);
    pos[i * 3] = p.dot(eX) * k; pos[i * 3 + 1] = p.dot(eY) * k; pos[i * 3 + 2] = p.dot(eZ) * k;
  }

  if (magBox) {
    for (let i = 0; i < n; i++) {
      const y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      if (y >= magBox.y[0] && y <= magBox.y[1] && z >= magBox.z[0] && z <= magBox.z[1]) part[i] = PART.mag;
    }
  }

  // a round above the magazine is the one in the chamber: it stays with the rifle
  let magTop = -Infinity;
  for (let i = 0; i < n; i++) if (part[i] === PART.mag) magTop = Math.max(magTop, pos[i * 3 + 1]);
  for (let i = 0; i < n; i++) if (part[i] === PART.round && pos[i * 3 + 1] > magTop + 0.004) part[i] = PART.body;

  let muzzleZ = Infinity;
  for (let i = 0; i < n; i++) muzzleZ = Math.min(muzzleZ, pos[i * 3 + 2]);
  let boreY = 0, bn = 0, topY = -Infinity;
  for (let i = 0; i < n; i++) {
    const z = pos[i * 3 + 2], y = pos[i * 3 + 1];
    if (z < muzzleZ + 0.02) { boreY += y; bn++; }
    if (Math.abs(z) < 0.12 && part[i] === PART.body) topY = Math.max(topY, y);
  }
  boreY /= Math.max(1, bn);

  // the real surfaces, into the same frame: baked (posed, scaled, turned), with each vertex's part
  const sb = new THREE.Box3(), sv: number[][] = [];
  const solid: SolidPart[] = pieces.map((pc) => {
    const isScope = !!scopeMeshes && scopeMeshes.test(pc.name);
    const cnt = pc.world.length / 3;
    const out = new Float32Array(cnt * 3), ap = new Float32Array(cnt);
    for (let i = 0; i < cnt; i++) {
      p.set(pc.world[i * 3], pc.world[i * 3 + 1], pc.world[i * 3 + 2]).sub(center);
      const x = p.dot(eX) * k, y = p.dot(eY) * k, z = p.dot(eZ) * k;
      out[i * 3] = x; out[i * 3 + 1] = y; out[i * 3 + 2] = z;
      if (isScope) { sb.expandByPoint(p.set(x, y, z)); sv.push([x, y, z]); }
      let part: number = pc.vpart[i];
      if (magBox && y >= magBox.y[0] && y <= magBox.y[1] && z >= magBox.z[0] && z <= magBox.z[1]) part = PART.mag;
      if (part === PART.round && y > magTop + 0.004) part = PART.body;
      ap[i] = part;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(out, 3));
    geo.setAttribute("aPart", new THREE.BufferAttribute(ap, 1));
    if (pc.uv) geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(pc.uv.array as ArrayLike<number>), 2));
    if (pc.index) geo.setIndex(Array.from(pc.index));
    for (const g of pc.groups) geo.addGroup(g.start, g.count, g.materialIndex);
    geo.computeVertexNormals();
    return { geo, mat: pc.mat };
  });

  // the scope: its axis is the middle of its tube; the eye end is the rearmost slice, whose height gives the eyepiece
  let scope: Cloud["scope"];
  if (sv.length) {
    const rear = sb.max.z;
    let lo = Infinity, hi = -Infinity, xl = Infinity, xh = -Infinity;
    for (const q of sv) if (q[2] > rear - 0.012) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); xl = Math.min(xl, q[0]); xh = Math.max(xh, q[0]); }
    scope = { cx: (xl + xh) / 2, axis: (lo + hi) / 2, rear, r: Math.min(hi - lo, xh - xl) / 2 };
  }

  return { n, pos, part, tone, warm, edge, sight: new Float32Array(n), muzzleZ, boreY, topY, solid, scope };
}

/**
 * The real rifle: the model's own surfaces, lit, in the cloud's frame. The bolt, the magazine, its
 * rounds and the catch move with the same uniforms as the points, so a reload plays the same.
 */
/** a barrel that heats up with sustained fire: 0 cold … 1 glowing; the zone is the muzzle's z and the bore's height (x, y) */
export type Heat = { uHeat: { value: number }; uHeatZone: { value: THREE.Vector2 } };

export function solidRifle(parts: SolidPart[], u: GunUniforms, heat: Heat) {
  const group = new THREE.Group();
  const mats: THREE.Material[] = [];
  const patch = (m: THREE.Material) => {
    const c = m.clone();
    const st = c as THREE.MeshStandardMaterial;
    if (st.isMeshStandardMaterial) { st.metalness = Math.min(0.5, st.metalness); st.roughness = Math.max(0.55, st.roughness); }
    c.onBeforeCompile = (sh) => {
      for (const k of ["uBolt", "uMagRot", "uMagOff", "uPivot", "uMagVis", "uRounds", "uRelease"] as const) sh.uniforms[k] = u[k];
      sh.uniforms.uHeat = heat.uHeat; sh.uniforms.uHeatZone = heat.uHeatZone;
      // a hot barrel: the steel near the muzzle, close to the bore, glows red, then orange, over the lit surface
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          varying vec3 vModelPos;
          uniform float uHeat;
          uniform vec2 uHeatZone;`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          float hz = (1. - smoothstep(uHeatZone.x + .02, uHeatZone.x + .34, vModelPos.z)) * (1. - smoothstep(.012, .045, abs(vModelPos.y - uHeatZone.y)));
          vec3 hotC = mix(vec3(.85, .1, .02), vec3(1., .5, .12), smoothstep(.55, 1., uHeat));
          totalEmissiveRadiance += hotC * hz * smoothstep(.25, 1., uHeat) * 2.4;`);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>
          varying vec3 vModelPos;
          attribute float aPart;
          uniform float uBolt, uMagRot, uMagVis, uRounds, uRelease;
          uniform vec3 uMagOff, uPivot;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          float gBolt = step(.5, aPart) * step(aPart, 1.5);
          float gMag = step(1.5, aPart) * step(aPart, 3.5);
          float gRnd = step(2.5, aPart) * step(aPart, 3.5);
          float gRel = step(3.5, aPart);
          transformed.z += gBolt * uBolt * .085 - gRel * uRelease * .005;
          vModelPos = transformed;
          if (gMag > .5) {
            vec3 q = transformed - uPivot;
            float cc = cos(uMagRot), ss = sin(uMagRot);
            q = vec3(q.x, q.y * cc - q.z * ss, q.y * ss + q.z * cc);
            transformed = q + uPivot + uMagOff;
            if (uMagVis < .5 || (gRnd > .5 && uRounds < .5)) transformed = vec3(0.);
          }`);
    };
    c.customProgramCacheKey = () => "gun-solid";
    mats.push(c);
    return c;
  };
  for (const pt of parts) {
    const mesh = new THREE.Mesh(pt.geo, Array.isArray(pt.mat) ? pt.mat.map(patch) : patch(pt.mat));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, dispose: () => { for (const pt of parts) pt.geo.dispose(); mats.forEach((m) => m.dispose()); } };
}

/**
 * Find what the sights and the reload need: the bore's centre line, the dust cover, the magazine's
 * hook, and the iron sights (the front post is the highest thing on the centre line near the muzzle;
 * the rear notch is the back of the highest thing on it a third of the way back). Marks the points
 * of both sights in `cloud.sight`.
 */
/** `rearMax`: how far behind the front post (m) the rear sight may sit (a long gun has a longer sight radius) */
export function landmarks(c: Cloud, rearMax = 0.5): Landmarks {
  const { n, pos, part } = c;
  const X = (i: number) => pos[i * 3], Y = (i: number) => pos[i * 3 + 1], Z = (i: number) => pos[i * 3 + 2];
  let length = 0;
  for (let i = 0; i < n; i++) length = Math.max(length, Z(i) - c.muzzleZ);

  // the bore's centre line: the middle of the barrel just behind the muzzle
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < n; i++) if (Z(i) < c.muzzleZ + 0.06) { x0 = Math.min(x0, X(i)); x1 = Math.max(x1, X(i)); }
  const cx = Number.isFinite(x0) ? (x0 + x1) / 2 : 0;
  const centre = (i: number, w = 0.0012) => Math.abs(X(i) - cx) < w;

  // the magazine: its top front (the hook) and its middle
  let my = -Infinity, mn = 0;
  const mid = new THREE.Vector3();
  for (let i = 0; i < n; i++) if (isMag(part[i])) { my = Math.max(my, Y(i)); mid.x += X(i); mid.y += Y(i); mid.z += Z(i); mn++; }
  mid.divideScalar(Math.max(1, mn));
  let pz = Infinity;
  for (let i = 0; i < n; i++) if (part[i] === PART.mag && Y(i) > my - 0.012) pz = Math.min(pz, Z(i));
  const pivot = new THREE.Vector3(cx, Number.isFinite(my) ? my - 0.004 : c.boreY, Number.isFinite(pz) ? pz : 0);

  // the front post: the top of the centre line in the front fifth
  let post: THREE.Vector3 | null = null;
  let py = -Infinity;
  for (let i = 0; i < n; i++) if (centre(i) && Z(i) < c.muzzleZ + length * 0.22 && part[i] === PART.body) py = Math.max(py, Y(i));
  if (py > c.boreY + 0.025) {
    let z = 0, k = 0;
    for (let i = 0; i < n; i++) if (centre(i) && Z(i) < c.muzzleZ + length * 0.22 && Y(i) > py - 0.0015) { z += Z(i); k++; }
    post = new THREE.Vector3(cx, py, z / k);
  }

  // the rear notch: the back edge of the highest thing on the centre line 20 cm to `rearMax` behind the post
  let notch: THREE.Vector3 | null = null;
  if (post) {
    const inRear = (i: number) => Z(i) > post!.z + 0.2 && Z(i) < post!.z + rearMax && part[i] === PART.body;
    let ry = -Infinity;
    for (let i = 0; i < n; i++) if (centre(i, 0.004) && inRear(i)) ry = Math.max(ry, Y(i));
    let rz = -Infinity;
    for (let i = 0; i < n; i++) if (centre(i, 0.004) && inRear(i) && Y(i) > ry - 0.003) rz = Math.max(rz, Z(i));
    // the notch's bottom: the highest point right on the centre line there (the notch itself is a gap)
    let ny = -Infinity;
    for (let i = 0; i < n; i++) if (centre(i) && Math.abs(Z(i) - rz) < 0.004) ny = Math.max(ny, Y(i));
    if (Number.isFinite(rz) && ny > post.y - 0.02) notch = new THREE.Vector3(cx, ny, rz);
  }

  // the dust cover: the receiver's top behind the rear sight, until the stock drops away
  const from = notch ? notch.z + 0.01 : 0;
  let coverY = -Infinity;
  for (let i = 0; i < n; i++) if (centre(i, 0.006) && Z(i) > from + 0.02 && Z(i) < from + 0.12) coverY = Math.max(coverY, Y(i));
  if (!Number.isFinite(coverY)) coverY = c.topY;
  let back = from;
  for (let z = from; z < from + 0.4; z += 0.005) {
    let top = -Infinity;
    for (let i = 0; i < n; i++) if (Math.abs(Z(i) - z) < 0.003) top = Math.max(top, Y(i));
    if (top < coverY - 0.008) break;
    back = z;
  }

  // mark the sights' points: the post with its ears, the rear sight block with its leaf
  if (post && notch) {
    for (let i = 0; i < n; i++) {
      if (part[i] !== PART.body || Math.abs(X(i) - cx) > 0.014) continue;
      const atPost = Math.abs(Z(i) - post.z) < 0.014 && Y(i) > post.y - 0.03;
      const atNotch = Z(i) > notch.z - 0.08 && Z(i) < notch.z + 0.006 && Y(i) > coverY - 0.002;
      if (atPost || atNotch) c.sight[i] = 1;
    }
  }

  return { muzzleZ: c.muzzleZ, boreY: c.boreY, cx, coverY, coverZ: [from, back], pivot, magMid: mid, notch, post };
}

/** The uniforms that move the rifle: assembly, bolt, magazine, catch, flash, fade, the near fade. */
export type GunUniforms = {
  uAssemble: { value: number };
  uBolt: { value: number };
  uMagRot: { value: number };
  uMagOff: { value: THREE.Vector3 };
  uPivot: { value: THREE.Vector3 };
  uMagVis: { value: number };
  uRounds: { value: number };
  uRelease: { value: number };
  uFlash: { value: number };
  uFade: { value: number };
  uSight: { value: number };
  uSize: { value: number };
  uMax: { value: number };
  uMuzzleZ: { value: number };
  /** points nearer the eye than x fade out, fully by y (metres) */
  uNear: { value: THREE.Vector2 };
};

const VERT = /* glsl */ `
  uniform float uAssemble, uBolt, uMagRot, uMagVis, uRounds, uRelease, uFlash, uFade, uSight, uSize, uMax, uMuzzleZ;
  uniform vec3 uMagOff, uPivot;
  uniform vec2 uNear;
  attribute float aPart, aTone, aWarm, aEdge, aSeed, aSight;
  attribute vec3 aScatter;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec3 p = position;
    float bolt = step(.5, aPart) * step(aPart, 1.5);
    float mag = step(1.5, aPart) * step(aPart, 3.5);
    float rnd = step(2.5, aPart) * step(aPart, 3.5);
    float rel = step(3.5, aPart);
    // the bolt carrier runs back and returns; the magazine catch is pressed forward
    p.z += bolt * uBolt * .085;
    p.z -= rel * uRelease * .005;
    // the magazine rocks about its front hook (positive: the bottom swings forward), then moves
    if (mag > .5) {
      vec3 q = p - uPivot;
      float c = cos(uMagRot), s = sin(uMagRot);
      q = vec3(q.x, q.y * c - q.z * s, q.y * s + q.z * c);
      p = q + uPivot + uMagOff;
    }
    float magA = 1. - mag * (1. - uMagVis);
    magA *= 1. - rnd * (1. - uRounds);
    // assembly: each point travels in from the cloud, a little out of step with the others
    float k = clamp(uAssemble * 1.6 - aSeed * .6, 0., 1.);
    k = k * k * (3. - 2. * k);
    p += aScatter * (1. - k);
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mv;

    vec3 bone = vec3(.91, .9, .88), wood = vec3(.9, .58, .38), sig = vec3(1., .3, 0.);
    float b = mix(.3, 1., aTone) * mix(1., 1.5, aEdge);
    b *= .75 + .4 * smoothstep(-.05, .07, position.y);
    vec3 c = mix(bone, wood, aWarm * .9) * b;
    float flash = uFlash * smoothstep(uMuzzleZ + .1, uMuzzleZ, position.z);
    vCol = mix(c, sig * 1.8, flash);
    // points right at the eye would swell into blots: they fade, and no point grows past a cap;
    // aiming through the iron sights, their points give way to the solid sights drawn over them
    float near = smoothstep(uNear.x, uNear.y, -mv.z);
    vA = mix(.26, .5, aEdge) * k * magA * uFade * near * (1. - aSight * uSight);
    gl_PointSize = min(uSize * mix(1., 1.2, aEdge) / -mv.z, uMax);
  }`;

const FRAG = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main() {
    vec2 d = gl_PointCoord - .5;
    float r = dot(d, d);
    if (r > .25) discard;
    gl_FragColor = vec4(vCol * vA * smoothstep(.25, .04, r), 1.);
  }`;

/** Points for a cloud: the rifle itself, or a sight on it (same look, its own uniforms). */
export function gunPoints(c: Pick<Cloud, "n" | "pos" | "part" | "tone" | "warm" | "edge" | "sight" | "muzzleZ">, near: [number, number] = [0.14, 0.34]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(c.pos, 3));
  g.setAttribute("aPart", new THREE.BufferAttribute(c.part, 1));
  g.setAttribute("aTone", new THREE.BufferAttribute(c.tone, 1));
  g.setAttribute("aWarm", new THREE.BufferAttribute(c.warm, 1));
  g.setAttribute("aEdge", new THREE.BufferAttribute(c.edge, 1));
  g.setAttribute("aSight", new THREE.BufferAttribute(c.sight, 1));
  const seed = new Float32Array(c.n), scatter = new Float32Array(c.n * 3);
  for (let i = 0; i < c.n; i++) {
    seed[i] = Math.random();
    // assembly starts from a loose cloud around the rifle
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 2 - 1), r = 0.25 + Math.random() * 0.9;
    scatter[i * 3] = Math.sin(ph) * Math.cos(th) * r;
    scatter[i * 3 + 1] = Math.sin(ph) * Math.sin(th) * r * 0.6;
    scatter[i * 3 + 2] = Math.cos(ph) * r;
  }
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  g.setAttribute("aScatter", new THREE.BufferAttribute(scatter, 3));

  const u: GunUniforms = {
    uAssemble: { value: 0 },
    uBolt: { value: 0 },
    uMagRot: { value: 0 },
    uMagOff: { value: new THREE.Vector3() },
    uPivot: { value: new THREE.Vector3() },
    uMagVis: { value: 1 },
    uRounds: { value: 1 },
    uRelease: { value: 0 },
    uFlash: { value: 0 },
    uFade: { value: 1 },
    uSight: { value: 0 },
    uSize: { value: 1 },
    uMax: { value: 4 },
    uMuzzleZ: { value: c.muzzleZ },
    uNear: { value: new THREE.Vector2(near[0], near[1]) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  return {
    points,
    u,
    /**
     * Additive (glowing, the default) or max blending: looking down the rifle, hundreds of points
     * line up behind each other and would add up to a white streak; max keeps each at its own tone.
     */
    blend(max: boolean) {
      if (max) { mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.MaxEquation; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneFactor; }
      else mat.blending = THREE.AdditiveBlending;
    },
    dispose: () => { g.dispose(); mat.dispose(); },
  };
}

/** The magazine (and its rounds) on its own, relative to its middle: what falls away on a reload. */
export function magPoints(c: Cloud, lm: Landmarks) {
  const idx: number[] = [];
  for (let i = 0; i < c.n; i++) if (isMag(c.part[i])) idx.push(i);
  const n = idx.length;
  const pos = new Float32Array(n * 3), tone = new Float32Array(n), warm = new Float32Array(n), edge = new Float32Array(n), rnd = new Float32Array(n), kick = new Float32Array(n * 3);
  idx.forEach((i, k) => {
    pos[k * 3] = c.pos[i * 3] - lm.magMid.x; pos[k * 3 + 1] = c.pos[i * 3 + 1] - lm.magMid.y; pos[k * 3 + 2] = c.pos[i * 3 + 2] - lm.magMid.z;
    tone[k] = c.tone[i]; warm[k] = c.warm[i]; edge[k] = c.edge[i]; rnd[k] = c.part[i] === PART.round ? 1 : 0;
    // when it breaks on the bench: each point flies off up and out
    const a = Math.random() * Math.PI * 2, s = 0.08 + Math.random() * Math.random() * 0.55;
    kick[k * 3] = Math.cos(a) * s; kick[k * 3 + 1] = 0.25 + Math.random() * Math.random() * 1.1; kick[k * 3 + 2] = Math.sin(a) * s;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aTone", new THREE.BufferAttribute(tone, 1));
  g.setAttribute("aWarm", new THREE.BufferAttribute(warm, 1));
  g.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
  g.setAttribute("aRound", new THREE.BufferAttribute(rnd, 1));
  g.setAttribute("aKick", new THREE.BufferAttribute(kick, 3));
  const u = { uS: { value: 0 }, uGround: { value: 0 }, uFade: { value: 0 }, uRounds: { value: 1 }, uSize: { value: 1 }, uMax: { value: 4 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uS, uGround, uFade, uRounds, uSize, uMax;
      attribute float aTone, aWarm, aEdge, aRound;
      attribute vec3 aKick;
      varying vec3 vCol; varying float vA;
      void main() {
        vec3 w = (modelMatrix * vec4(position, 1.)).xyz;
        // broken: each point flies off and falls, and lies on the bench
        if (uS > 0.) { w += aKick * uS + vec3(0., -4.9, 0.) * uS * uS; w.y = max(w.y, uGround + .004); }
        vec4 mv = viewMatrix * vec4(w, 1.);
        gl_Position = projectionMatrix * mv;
        float b = mix(.3, 1., aTone) * mix(1., 1.5, aEdge);
        vCol = mix(vec3(.91, .9, .88), vec3(.9, .58, .38), aWarm * .9) * b;
        vA = mix(.3, .55, aEdge) * uFade * (1. - aRound * (1. - uRounds)) * (1. - smoothstep(.3, 1.2, uS));
        gl_PointSize = min(uSize * mix(1., 1.2, aEdge) / -mv.z, uMax);
      }`,
    fragmentShader: FRAG,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.matrixAutoUpdate = false;
  points.visible = false;
  return { points, u, dispose: () => { g.dispose(); mat.dispose(); } };
}
