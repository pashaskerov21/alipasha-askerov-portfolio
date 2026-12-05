"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

export type GL = {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  /** css pixels */
  w: number;
  h: number;
  phone: boolean;
  reduced: boolean;
  /** pointer in -1..1 (y up), plus a smoothed copy and its speed */
  pointer: { x: number; y: number; sx: number; sy: number; v: number; inside: boolean };
};

export type Scene = {
  frame: (t: number, dt: number) => void;
  resize?: (w: number, h: number) => void;
  dispose?: () => void;
};

/**
 * One WebGL canvas: renderer, size, pointer, and a frame loop that runs only while the canvas is
 * on screen. Phones get a lower pixel ratio; reduced motion renders a single still frame.
 * `setup` builds the scene and returns its frame/resize/dispose; everything is torn down on unmount.
 */
export function useGL(setup: (gl: GL) => Scene, deps: unknown[] = []) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const phone = matchMedia("(max-width: 760px)").matches;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, alpha: true, powerPreference: "high-performance" });
    } catch {
      // no WebGL (old device, blocked GPU): the section simply has no backdrop
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.25 : 2));
    renderer.setClearColor(0x000000, 0);

    const gl: GL = { renderer, canvas, w: 1, h: 1, phone, reduced, pointer: { x: 0, y: 0, sx: 0, sy: 0, v: 0, inside: false } };
    const scene = setup(gl);

    const size = () => {
      gl.w = canvas.clientWidth || 1;
      gl.h = canvas.clientHeight || 1;
      renderer.setSize(gl.w, gl.h, false);
      scene.resize?.(gl.w, gl.h);
      if (reduced || !on) scene.frame(t, 0);
    };

    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      gl.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      gl.pointer.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      gl.pointer.inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (reduced) scene.frame(t, 0);
    };

    let raf = 0, on = false, t = 0, last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      const p = gl.pointer;
      const px = p.sx, py = p.sy;
      p.sx += (p.x - p.sx) * Math.min(1, dt * 6);
      p.sy += (p.y - p.sy) * Math.min(1, dt * 6);
      p.v += (Math.hypot(p.sx - px, p.sy - py) / Math.max(dt, 1e-3) - p.v) * 0.1;
      scene.frame(t, dt);
      if (on) raf = requestAnimationFrame(loop);
    };

    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      const was = on;
      on = e.isIntersecting && !reduced;
      if (on && !was) { last = performance.now(); raf = requestAnimationFrame(loop); }
      if (!on) cancelAnimationFrame(raf);
    });
    io.observe(canvas);
    addEventListener("pointermove", move, { passive: true });
    size();

    return () => {
      on = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      removeEventListener("pointermove", move);
      scene.dispose?.();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return ref;
}
