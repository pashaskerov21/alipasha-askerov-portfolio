import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Landmarks } from "./gun";
import type { OpticId } from "./weapons";

/**
 * The sights, built here rather than loaded: turned profiles, extruded sections and knurled drums
 * in the rifle's frame, drawn as solid blued steel (lit from above, a rim of light on the edges, a
 * fine dust of points over it like the rifle) with their creases traced in bone. They sit on an AK
 * side mount (a plate on the rail on the left of the receiver, a bridge over the dust cover). The
 * scopes carry a lens that shows the range magnified (drawn by the engine into a texture); the
 * Kobra carries a glass with the dot.
 */
export type OpticModel = {
  id: OpticId;
  body: Hardware;
  /** the line of sight: its height and x */
  axis: number;
  cx: number;
  /** the back of the sight, and how far behind it the eye sits */
  rear: number;
  eye: number;
  lens?: { z: number; r: number };
  glass?: { z: number; w: number; h: number };
};

export type Hardware = {
  group: THREE.Group;
  /** 0 → 1: fades the part in as the rifle assembles */
  u: { uAssemble: { value: number } };
  set(k: number): void;
  dispose(): void;
};

type Pt = [number, number];
const STEEL = 0, RUBBER = 1, GLASS = 2, BRIGHT = 3;

/** the parts of one sight, and their creases */
class Kit {
  parts: THREE.BufferGeometry[] = [];
  lines: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, kind: number, crease = 30) {
    if (crease < 90) this.lines.push(new THREE.EdgesGeometry(g, crease));
    const m = g.index ? g.toNonIndexed() : g;
    if (m !== g) g.dispose();
    for (const k of Object.keys(m.attributes)) if (k !== "position" && k !== "normal") m.deleteAttribute(k);
    if (!m.attributes.normal) m.computeVertexNormals();
    m.setAttribute("aKind", new THREE.Float32BufferAttribute(new Float32Array(m.attributes.position.count).fill(kind), 1));
    this.parts.push(m);
  }
}

const shape = (pts: Pt[], holes: Pt[][] = []) => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return s;
};
const extrude = (s: THREE.Shape, depth: number, bevel: number) =>
  new THREE.ExtrudeGeometry(s, {
    depth: Math.max(1e-4, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelOffset: -bevel, bevelSegments: 2, curveSegments: 20,
  });
/** a section in x, y run along z from z0 to z1 */
const alongZ = (pts: Pt[], z0: number, z1: number, holes: Pt[][] = [], bevel = 0.0005) =>
  extrude(shape(pts, holes), z1 - z0, bevel).translate(0, 0, z0 + bevel);
/** a side profile in z, y run across x from x0 to x1 */
const alongX = (zy: Pt[], x0: number, x1: number, bevel = 0.0005) =>
  extrude(shape(zy.map(([z, y]) => [-z, y])), x1 - x0, bevel).rotateY(Math.PI / 2).translate(x0 + bevel, 0, 0);

/** a quarter turn of corner, from angle a */
function arc(p: Pt[], cx: number, cy: number, r: number, a: number, n: number) {
  for (let i = 0; i <= n; i++) { const t = a + (Math.PI / 2) * (i / n); p.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
}
/** a box outline with its top corners (rt) and bottom corners (rb) rounded, or cut flat with `cut` */
function rbox(x0: number, x1: number, y0: number, y1: number, rt: number, rb: number, cut = false): Pt[] {
  const p: Pt[] = [], nt = cut ? 1 : 6;
  if (rb > 0) { arc(p, x0 + rb, y0 + rb, rb, Math.PI, 6); arc(p, x1 - rb, y0 + rb, rb, 1.5 * Math.PI, 6); } else p.push([x0, y0], [x1, y0]);
  if (rt > 0) { arc(p, x1 - rt, y1 - rt, rt, 0, nt); arc(p, x0 + rt, y1 - rt, rt, Math.PI / 2, nt); } else p.push([x1, y1], [x0, y1]);
  return p;
}

/** a turned part along z: [radius, z] from front to back */
function lathe(k: Kit, profile: Pt[], cx: number, y: number, kind: number, seg = 64) {
  k.add(new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(r, -z)), seg).rotateX(-Math.PI / 2).translate(cx, y, 0), kind);
}
const orient = (g: THREE.BufferGeometry, axis: "x" | "y" | "z") => (axis === "x" ? g.rotateZ(Math.PI / 2) : axis === "z" ? g.rotateX(Math.PI / 2) : g);
function cyl(k: Kit, axis: "x" | "y" | "z", r: number, len: number, at: [number, number, number], kind: number, r2 = r) {
  k.add(orient(new THREE.CylinderGeometry(r2, r, len, 40), axis).translate(...at), kind);
}
/** a ribbed drum (a turret, a dial): its flutes are cut flat so they catch the light one by one */
function knurl(k: Kit, axis: "x" | "y" | "z", r: number, len: number, at: [number, number, number], kind: number, ribs = 30) {
  const g = new THREE.CylinderGeometry(r, r, len, ribs * 2, 1).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (Math.hypot(x, z) < r * 0.99) continue;
    if (Math.abs(Math.round(Math.atan2(z, x) / (Math.PI / ribs))) % 2) { p.setX(i, x * 0.9); p.setZ(i, z * 0.9); }
  }
  g.deleteAttribute("normal");
  g.computeVertexNormals();
  k.add(orient(g, axis).translate(...at), kind, 89);
}
/** a glass disc facing the front */
function glassDisc(k: Kit, r: number, at: [number, number, number]) {
  k.add(new THREE.CircleGeometry(r, 48).rotateY(Math.PI).translate(...at), GLASS, 90);
}

const HW_VERT = /* glsl */ `
  attribute float aKind;
  varying vec3 vN, vV, vP;
  varying float vKind;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    vN = normalMatrix * normal; vV = -mv.xyz; vP = position; vKind = aKind;
    gl_Position = projectionMatrix * mv;
  }`;
const HW_FRAG = /* glsl */ `
  uniform float uAssemble;
  varying vec3 vN, vV, vP;
  varying float vKind;
  float hash(vec3 p) { p = fract(p * vec3(.1031, .103, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 v = normalize(vV);
    vec3 L = normalize(vec3(-.35, .85, .45));
    vec3 bone = vec3(.91, .9, .88);
    float dif = max(dot(n, L), 0.), hemi = .5 + .5 * n.y;
    float fres = pow(1. - max(dot(n, v), 0.), 3.);
    float spec = pow(max(dot(reflect(-L, n), v), 0.), 22.);
    vec3 c;
    if (vKind > 1.5 && vKind < 2.5) {
      // coated glass: near black, a violet bloom at the edge, a sharp highlight
      c = vec3(.012, .012, .02) + vec3(.32, .24, .62) * fres * .35 + bone * (spec * .7 + pow(max(dot(reflect(-L, n), v), 0.), 120.) * .6);
    } else {
      // blued steel, rubber a shade darker and duller, the turned caps a shade brighter
      float base = vKind > 2.5 ? .072 : vKind > .5 ? .03 : .046;
      float sk = vKind > 2.5 ? .32 : vKind > .5 ? .03 : .2;
      c = vec3(base) * (.4 + .55 * hemi + 1.7 * dif) + bone * (spec * sk + fres * (vKind > .5 && vKind < 1.5 ? .1 : .2));
      // a fine dust of points over the steel, like the rifle
      if (vKind < .5 || vKind > 2.5) {
        vec3 g = vP * 1150.;
        vec3 id = floor(g);
        vec3 o = vec3(hash(id + 7.1), hash(id + 3.7), hash(id + 1.3)) - .5;
        float d = length(fract(g) - .5 - o * .5);
        float dust = step(.88, hash(id)) * smoothstep(.3, .14, d) * smoothstep(.1, .35, length(vV));
        c += bone * dust * (.07 + .22 * dif + .2 * fres);
      }
    }
    gl_FragColor = vec4(c, uAssemble);
  }`;
const LINE_FRAG = /* glsl */ `uniform float uAssemble; void main() { gl_FragColor = vec4(.91, .9, .88, .16 * uAssemble); }`;
const PLAIN_VERT = /* glsl */ `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

/** the kit's parts as one solid mesh, its creases as one set of lines */
function hardware(kit: Kit): Hardware {
  const u = { uAssemble: { value: 1 } };
  const geo = mergeGeometries(kit.parts)!;
  kit.parts.forEach((g) => g.dispose());
  const mat = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: HW_VERT, fragmentShader: HW_FRAG, transparent: true, side: THREE.DoubleSide,
    // the creases draw on the surface, not into it
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -2;
  const group = new THREE.Group();
  group.add(mesh);
  let lineGeo: THREE.BufferGeometry | null = null;
  const lmat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: PLAIN_VERT, fragmentShader: LINE_FRAG, transparent: true, depthWrite: false });
  if (kit.lines.length) {
    lineGeo = mergeGeometries(kit.lines)!;
    kit.lines.forEach((g) => g.dispose());
    const lines = new THREE.LineSegments(lineGeo, lmat);
    lines.renderOrder = -1;
    group.add(lines);
  }
  for (const o of group.children) o.frustumCulled = false;
  return {
    group,
    u,
    set(k: number) { u.uAssemble.value = k; group.visible = k > 0.01; },
    dispose() { geo.dispose(); lineGeo?.dispose(); mat.dispose(); lmat.dispose(); },
  };
}

/**
 * The AK side mount: one steel section run along the receiver (a plate down the left side onto the
 * rail, a bridge over the dust cover), and the clamp lever lying along the plate.
 */
function mount(k: Kit, lm: Landmarks, z0: number, z1: number, top: number) {
  const { cx, boreY } = lm;
  const b = boreY - 0.004;
  k.add(alongZ([
    [cx - 0.027, b], [cx - 0.0185, b], [cx - 0.0185, top - 0.0075], [cx + 0.011, top - 0.0075],
    [cx + 0.011, top - 0.0025], [cx + 0.0085, top], [cx - 0.0235, top], [cx - 0.027, top - 0.0035],
  ], z0, z1), STEEL);
  // the lever: a rounded bar on a pivot at the front, its end turned up to grip
  const ly = boreY + 0.022, lz0 = z0 + 0.006, lz1 = z1 - 0.004;
  k.add(alongX(rbox(lz0, lz1, ly - 0.0045, ly + 0.0045, 0.0045, 0.0045).map(([z, y]) => [z, y] as Pt), cx - 0.0315, cx - 0.027), STEEL);
  cyl(k, "x", 0.0058, 0.0062, [cx - 0.0302, ly, lz0 + 0.006], BRIGHT);
  // the rail clamp's two screws
  for (const z of [z0 + 0.3 * (z1 - z0), z0 + 0.7 * (z1 - z0)]) cyl(k, "x", 0.0024, 0.002, [cx - 0.0275, b + 0.006, z], BRIGHT);
}

/** Kobra EKP-1S: a squat red dot, a hood with its top corners cut over the window, the brightness dial on the right. */
function kobra(lm: Landmarks): OpticModel {
  const k = new Kit();
  const { cx, coverY } = lm;
  const axis = coverY + 0.044;
  const z0 = lm.coverZ[0] + 0.008, z1 = z0 + 0.082;
  const top = coverY + 0.012;
  // the hood: a thin frame around the window, run back from the glass
  const W = 0.0195, H = 0.0165, w = 0.0162, h = 0.0132;
  const hz = z1 - 0.046;
  k.add(alongZ(rbox(cx - W, cx + W, axis - H, axis + H, 0.008, 0.002, true), hz, z1,
    [rbox(cx - w, cx + w, axis - h, axis + h, 0.0062, 0.001, true).reverse()]), STEEL);
  // the body under it, its front raked back; the emitter's housing behind the glass
  k.add(alongX([
    [z0, top], [z1 - 0.004, top], [z1 - 0.004, axis - H + 0.001], [z0 + 0.018, axis - H + 0.001], [z0, axis - H - 0.008],
  ], cx - W + 0.001, cx + W - 0.001), STEEL);
  k.add(alongX([[hz - 0.004, axis - H], [hz + 0.012, axis - H], [hz + 0.012, axis - h + 0.002], [hz + 0.002, axis - h + 0.002]], cx - 0.007, cx + 0.007), BRIGHT);
  // the brightness dial on the right, and its index
  knurl(k, "x", 0.0078, 0.008, [cx + W + 0.004, axis - H - 0.003, z1 - 0.026], STEEL, 24);
  cyl(k, "x", 0.0058, 0.0022, [cx + W + 0.0091, axis - H - 0.003, z1 - 0.026], BRIGHT);
  // the battery cap on the left
  cyl(k, "x", 0.006, 0.004, [cx - W - 0.002, axis - H - 0.004, z0 + 0.03], BRIGHT);
  mount(k, lm, z0 + 0.004, z1 - 0.006, top);
  return { id: "kobra", body: hardware(k), cx, axis, rear: z1, eye: 0.15, glass: { z: hz + 0.004, w: 2 * w, h: 2 * h } };
}

/** 1P78 Kashtan: a short, stout 2.8× with a deep rubber eyecup and the range drum on top. */
function kashtan(lm: Landmarks): OpticModel {
  const k = new Kit();
  const { cx, coverY } = lm;
  const axis = coverY + 0.05;
  const o = lm.coverZ[0] - 0.02; // the scope's front sits just ahead of the receiver
  const Z = (z: number) => o + z;
  lathe(k, [
    [0.0168, Z(0.008)], [0.0172, Z(0)], [0.0207, Z(0)], [0.021, Z(0.004)], [0.021, Z(0.024)], [0.0174, Z(0.04)],
    [0.0174, Z(0.124)], [0.0196, Z(0.129)], [0.0196, Z(0.164)], [0.0207, Z(0.169)],
  ], cx, axis, STEEL);
  // the eyecup: rubber, flared, ribbed once
  lathe(k, [[0.0207, Z(0.169)], [0.0222, Z(0.182)], [0.0218, Z(0.186)], [0.0238, Z(0.199)], [0.0236, Z(0.203)], [0.0162, Z(0.203)], [0.0158, Z(0.192)]], cx, axis, RUBBER);
  glassDisc(k, 0.0168, [cx, axis, Z(0.009)]);
  // the range drum on top on its collar, the mount block under the tube
  cyl(k, "y", 0.0105, 0.008, [cx, axis + 0.0185, Z(0.075)], STEEL);
  knurl(k, "y", 0.0128, 0.012, [cx, axis + 0.0275, Z(0.075)], STEEL, 32);
  cyl(k, "y", 0.0118, 0.0025, [cx, axis + 0.0345, Z(0.075)], BRIGHT);
  k.add(alongX([[Z(0.046), coverY + 0.012], [Z(0.124), coverY + 0.012], [Z(0.12), axis - 0.012], [Z(0.05), axis - 0.012]], cx - 0.0145, cx + 0.0145), STEEL);
  mount(k, lm, Z(0.05), Z(0.13), coverY + 0.012);
  return { id: "kashtan", body: hardware(k), cx, axis, rear: Z(0.203), eye: 0.075, lens: { z: Z(0.192), r: 0.0158 } };
}

/** PSO-1: the long 4×, sunshade at the front, turrets on top and on the left, the lamp housing. */
function pso(lm: Landmarks): OpticModel {
  const k = new Kit();
  const { cx, coverY } = lm;
  const axis = coverY + 0.054;
  const o = lm.coverZ[0] - 0.265;
  const Z = (z: number) => o + z;
  lathe(k, [
    [0.0163, Z(0.012)], [0.0166, Z(0)], [0.0212, Z(0)], [0.0216, Z(0.004)], [0.0216, Z(0.064)], [0.014, Z(0.094)],
    [0.014, Z(0.27)], [0.0166, Z(0.276)], [0.0166, Z(0.305)], [0.0186, Z(0.309)], [0.0186, Z(0.33)], [0.0166, Z(0.336)],
  ], cx, axis, STEEL);
  lathe(k, [[0.0166, Z(0.336)], [0.0178, Z(0.346)], [0.0174, Z(0.352)], [0.0242, Z(0.394)], [0.0238, Z(0.4)], [0.017, Z(0.4)], [0.0168, Z(0.386)]], cx, axis, RUBBER);
  glassDisc(k, 0.0163, [cx, axis, Z(0.013)]);
  // the saddle and its two turrets (elevation on top, windage on the left), their scale rings, the lamp
  const t = Z(0.19);
  k.add(alongZ(rbox(cx - 0.0175, cx + 0.0155, axis - 0.0145, axis + 0.0165, 0.004, 0.003), t - 0.025, t + 0.025), STEEL);
  cyl(k, "y", 0.0118, 0.006, [cx, axis + 0.0195, t], BRIGHT);
  knurl(k, "y", 0.0138, 0.014, [cx, axis + 0.0295, t], STEEL, 34);
  cyl(k, "y", 0.0128, 0.003, [cx, axis + 0.038, t], BRIGHT);
  cyl(k, "x", 0.0118, 0.006, [cx - 0.0205, axis, t], BRIGHT);
  knurl(k, "x", 0.0138, 0.014, [cx - 0.0305, axis, t], STEEL, 34);
  cyl(k, "x", 0.0128, 0.003, [cx - 0.039, axis, t], BRIGHT);
  cyl(k, "z", 0.0058, 0.028, [cx - 0.012, axis + 0.016, t - 0.044], STEEL);
  cyl(k, "z", 0.0062, 0.004, [cx - 0.012, axis + 0.016, t - 0.06], BRIGHT);
  // the bracket down to the side mount
  k.add(alongX([[t - 0.022, coverY + 0.012], [t + 0.112, coverY + 0.012], [t + 0.104, axis - 0.0135], [t - 0.016, axis - 0.0135]], cx - 0.0135, cx + 0.0085), STEEL);
  mount(k, lm, t - 0.015, t + 0.115, coverY + 0.012);
  return { id: "pso", body: hardware(k), cx, axis, rear: Z(0.4), eye: 0.075, lens: { z: Z(0.386), r: 0.0168 } };
}

/** Build a sight for this rifle (null: iron sights, nothing to add). */
export function buildOptic(id: OpticId, lm: Landmarks): OpticModel | null {
  if (id === "kobra") return kobra(lm);
  if (id === "kashtan") return kashtan(lm);
  if (id === "pso") return pso(lm);
  return null;
}

const SCREEN_VERT = PLAIN_VERT;

/**
 * A scope's lens: shows the texture the engine renders through the scope (a narrow camera looking
 * where the shot goes), with the reticle, the dark edge of the tube, and the crescent of shadow when
 * the eye is not on the axis yet. Mapped from the lens's own place on screen, so it moves with it.
 */
export function lens(kind: "kashtan" | "pso" | "rifle", r: number) {
  const u = {
    tView: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uCenter: { value: new THREE.Vector2() },
    uR: { value: 0.4 },
    uAspect: { value: 1 },
    uOn: { value: 0 },
    uKind: { value: kind === "pso" ? 1 : kind === "rifle" ? 2 : 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    // transparent for the soft outer edge of the housing; drawn before the points, it hides what is behind it
    transparent: true,
    vertexShader: SCREEN_VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tView;
      uniform vec2 uRes, uCenter;
      uniform float uR, uAspect, uOn, uKind;
      float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * h); }
      float chev(vec2 q, vec2 tip, vec2 arm) { return min(seg(q, tip, tip + arm), seg(q, tip, tip + vec2(-arm.x, arm.y))); }
      void main() {
        vec2 d = gl_FragCoord.xy / uRes * 2. - 1. - uCenter;
        d.x *= uAspect;
        vec2 q = d / uR;
        float r = length(q);
        if (r > 1.32) discard;
        // around the glass: the eyepiece's dark housing, its rim catching a little light
        if (r > 1.) {
          float rim = smoothstep(.035, 0., abs(r - 1.012)) * .1;
          gl_FragColor = vec4(vec3(.012) + vec3(.91, .9, .88) * rim, 1. - smoothstep(1.16, 1.32, r));
          return;
        }
        vec3 c = texture2D(tView, .5 + .5 * q / 1.04).rgb;

        // the reticle: thin bone lines, the aiming chevron lit orange
        float px = 2. / (uR * uRes.y);
        float w = max(px * .7, .003);
        float aim, thin = 1e3;
        if (uKind > 1.5) {
          // a rifle scope: a duplex reticle (fine in the middle, heavy toward the rim) with mil dots along the fine part
          aim = 1e3;
          thin = min(min(seg(q, vec2(-.2, 0.), vec2(.2, 0.)), seg(q, vec2(0., -.2), vec2(0., .2))), 1e3);
          for (int i = 1; i <= 4; i++) {
            float d = float(i) * .045;
            thin = min(thin, min(min(length(q - vec2(d, 0.)), length(q + vec2(d, 0.))), min(length(q - vec2(0., d)), length(q + vec2(0., d)))) - .004);
          }
          float heavy = min(min(seg(q, vec2(-1., 0.), vec2(-.2, 0.)), seg(q, vec2(.2, 0.), vec2(1., 0.))), min(seg(q, vec2(0., -1.), vec2(0., -.2)), seg(q, vec2(0., .2), vec2(0., 1.))));
          c = mix(c, vec3(.9, .89, .86), (1. - smoothstep(w * 1.5, w * 1.5 + px, heavy)) * .92);
        } else if (uKind > .5) {
          // PSO-1: the chevron, three smaller ones below for long range, the windage ticks, the rangefinder
          aim = chev(q, vec2(0.), vec2(.055, -.075));
          for (int i = 1; i <= 3; i++) thin = min(thin, chev(q, vec2(0., -.07 - float(i) * .075), vec2(.032, -.042)));
          for (int i = 1; i <= 10; i++) {
            float x = float(i) * .062, h = (i == 5 || i == 10) ? .055 : .028;
            thin = min(thin, min(seg(q, vec2(x, 0.), vec2(x, -h)), seg(q, vec2(-x, 0.), vec2(-x, -h))));
          }
          thin = min(thin, seg(q, vec2(-.74, -.52), vec2(-.22, -.52)));
          for (int i = 0; i < 8; i++) {
            float a = float(i) / 8., b = float(i + 1) / 8.;
            thin = min(thin, seg(q, vec2(mix(-.74, -.22, a), -.52 + .17 * pow(1. - a, 1.7)), vec2(mix(-.74, -.22, b), -.52 + .17 * pow(1. - b, 1.7))));
          }
        } else {
          // 1P78: the chevron, a drop line with bars that narrow for each 100 m further
          aim = chev(q, vec2(0.), vec2(.065, -.075));
          thin = seg(q, vec2(0., -.1), vec2(0., -.58));
          for (int i = 0; i < 5; i++) { float y = -.17 - float(i) * .09, hw = .15 * pow(.8, float(i)); thin = min(thin, seg(q, vec2(-hw, y), vec2(hw, y))); }
        }
        c = mix(c, vec3(.88, .87, .84), (1. - smoothstep(w * .5, w * .5 + px, thin)) * .85);
        c = mix(c, vec3(1., .3, 0.) * 1.15, 1. - smoothstep(w, w + px, aim));

        // the glass takes a little light; the edge darkens into the tube; off axis, a crescent of shadow
        c *= .93;
        c *= 1. - smoothstep(.7, 1., r) * .8;
        c *= 1. - smoothstep(.78, 1.02, length(q + uCenter / uR * 1.7));
        c += vec3(.9, .92, 1.) * .03 * smoothstep(.55, 0., length(q - vec2(-.45, .5)));
        // not looked through: coated glass, black with a violet bloom and the sky caught in it
        vec3 g = vec3(.012, .012, .02) + vec3(.3, .22, .58) * .12 * smoothstep(.35, 1., r);
        g += vec3(.9, .9, .95) * .1 * exp(-dot(q - vec2(-.32, .38), q - vec2(-.32, .38)) * 9.);
        g += vec3(.9) * .05 * smoothstep(.04, 0., abs(length(q - vec2(.15, -.12)) - .78)) * smoothstep(.1, .6, q.x - q.y);
        c = mix(g, c, uOn);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(r * 1.32, 64), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, u, dispose: () => { mesh.geometry.dispose(); mat.dispose(); } };
}

/**
 * The Kobra's glass: the dot is collimated, so it sits on the line of the shot (the middle of the
 * screen) and only shows where the glass is in front of it.
 */
export function glass(w: number, h: number) {
  const u = { uRes: { value: new THREE.Vector2(1, 1) }, uDot: { value: 3 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: /* glsl */ `
      uniform vec2 uRes; uniform float uDot;
      varying vec2 vUv;
      void main() {
        float r = length(gl_FragCoord.xy - uRes * .5);
        float dot = 1. - smoothstep(uDot - .8, uDot + .6, r);
        float glow = exp(-r * r / (uDot * uDot * 7.)) * .5;
        // the glass: a faint cool tint, a little brighter toward its top edge where it takes the light
        vec3 tint = vec3(.008, .012, .018) + vec3(.03, .035, .05) * smoothstep(.55, 1., vUv.y) * (1. - vUv.x * .6);
        gl_FragColor = vec4(vec3(1., .3, 0.) * (dot * 1.5 + glow) + tint, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.frustumCulled = false;
  return { mesh, u, dispose: () => { mesh.geometry.dispose(); mat.dispose(); } };
}
