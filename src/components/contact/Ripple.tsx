"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useGL } from "@/components/gl/useGL";
import s from "./contact.module.css";

const MAX = 10;

// everything is in css pixels (y down), so rings keep their size however tall the section is
const vert = /* glsl */ `
uniform float uTime;
uniform vec2 uPointer;
uniform vec4 uRip[${MAX}];
uniform float uPx;
varying float vHot;
varying float vSig;
void main() {
  vec3 p = position;
  float hot = 0.0, sig = 0.0;
  // ripples: rings that run out from a point and fade (w = strength: 1 a tap, 2.5 a sent letter)
  for (int i = 0; i < ${MAX}; i++) {
    vec4 r = uRip[i];
    float age = uTime - r.z;
    if (r.z < 0.0 || age > 5.0) continue;
    vec2 d = p.xy - r.xy;
    float dist = length(d);
    float front = age * 380.0 * (0.7 + r.w * 0.3);
    float band = exp(-pow((dist - front) / (26.0 * r.w), 2.0)) * exp(-age * 1.1 / r.w);
    p.xy += normalize(d + 1e-5) * band * 7.0 * r.w;
    hot += band;
    sig += band * step(1.5, r.w);
  }
  // the pointer is a lens: points lean away from it
  vec2 dp = p.xy - uPointer;
  float lens = exp(-dot(dp, dp) / 9000.0);
  p.xy += normalize(dp + 1e-5) * lens * 9.0;
  hot += lens * 0.35;
  // a slow breathing so the field is never quite still
  p.y += sin(p.x * 0.012 + uTime * 0.6) * 0.8;
  vHot = clamp(hot, 0.0, 1.0);
  vSig = clamp(sig, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uPx * (1.4 + vHot * 2.4);
}`;

const frag = /* glsl */ `
varying float vHot;
varying float vSig;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  if (dot(c, c) > 0.25) discard;
  vec3 bone = vec3(0.91, 0.90, 0.88);
  vec3 sig = vec3(1.0, 0.30, 0.0);
  vec3 col = mix(bone * 0.3, sig, smoothstep(0.08, 0.6, max(vHot, vSig)));
  gl_FragColor = vec4(col, 0.5 + vHot * 0.5);
}`;

/**
 * The Contact backdrop: a field of points behind the letter. It leans away from the pointer, a tap
 * anywhere in the section sends a ring across it, and a sent letter sends a large orange one from the
 * button. Phones get a wider grid; reduced motion leaves it as a still field.
 * `sent` changes (to the send's timestamp) each time a letter goes through.
 */
export default function Ripple({ sent }: { sent: number }) {
  const big = useRef<(() => void) | null>(null);

  const ref = useGL((gl) => {
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(0, 1, 0, 1, -1, 1);
    const rip = Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, -1, 1));
    const uni = { uTime: { value: 0 }, uPointer: { value: new THREE.Vector2(-1e4, -1e4) }, uRip: { value: rip }, uPx: { value: gl.renderer.getPixelRatio() } };
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: uni, transparent: true, depthWrite: false });
    const section = gl.canvas.parentElement!;
    let pts: THREE.Points | null = null;
    let k = 0, t = 0, w = 1, h = 1;
    const last = new THREE.Vector2(-1e4, -1e4);

    const build = (cw: number, ch: number) => {
      w = cw; h = ch;
      cam.right = w; cam.bottom = h;
      cam.updateProjectionMatrix();
      if (pts) { scene.remove(pts); pts.geometry.dispose(); }
      const gap = gl.phone ? 24 : 18;
      const cols = Math.ceil(w / gap), rows = Math.ceil(h / gap);
      const pos = new Float32Array(cols * rows * 3);
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 3;
          pos[i] = (x + 0.5) * gap;
          pos[i + 1] = (y + 0.5) * gap;
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      pts = new THREE.Points(geo, mat);
      scene.add(pts);
    };

    const drop = (x: number, y: number, strength = 1) => { rip[k++ % MAX].set(x, y, t, strength); };
    const local = (cx: number, cy: number) => {
      const r = gl.canvas.getBoundingClientRect();
      return [cx - r.left, cy - r.top] as const;
    };
    const tap = (e: PointerEvent) => { const [x, y] = local(e.clientX, e.clientY); drop(x, y); };
    section.addEventListener("pointerdown", tap);
    big.current = () => {
      const b = section.querySelector("button[type='submit']")?.getBoundingClientRect();
      if (!b) return;
      const [x, y] = local(b.left + b.width / 2, b.top + b.height / 2);
      drop(x, y, 2.5);
    };

    return {
      resize: build,
      frame: (time) => {
        t = time;
        uni.uTime.value = time;
        const p = gl.pointer;
        if (p.inside && !gl.reduced) {
          const px = (p.sx + 1) / 2 * w, py = (1 - p.sy) / 2 * h;
          uni.uPointer.value.set(px, py);
          // fast strokes leave small rings behind them
          if (p.v > 1.6 && last.distanceTo(uni.uPointer.value) > 140) { drop(px, py, 0.8); last.copy(uni.uPointer.value); }
        } else uni.uPointer.value.set(-1e4, -1e4);
        // and every few seconds the field pulses on its own, somewhere on screen
        if (Math.floor(time / 4) !== Math.floor((time - 1 / 60) / 4)) {
          const r = gl.canvas.getBoundingClientRect();
          const top = Math.max(0, -r.top), bot = Math.min(h, innerHeight - r.top);
          if (bot > top) drop(Math.random() * w, top + Math.random() * (bot - top), 0.9);
        }
        gl.renderer.render(scene, cam);
      },
      dispose: () => { section.removeEventListener("pointerdown", tap); big.current = null; pts?.geometry.dispose(); mat.dispose(); },
    };
  });

  useEffect(() => { if (sent) big.current?.(); }, [sent]);

  return <canvas ref={ref} className={s.field} aria-hidden="true" />;
}
