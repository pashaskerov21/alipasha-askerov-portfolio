import * as THREE from "three";

/**
 * The soldiers' rounds: a soft-edged streak of light, brightest just behind its tip and fading away to the tail,
 * turned to face you, and a small flash where it lands (a white core inside a coloured halo). However many are in
 * the air, it is two draw calls: one instanced mesh of streaks and one set of points for every flash.
 */

const TAIL = 11; // m of streak behind the tip
/** what a round ends on: open air, something solid, or a soldier */
export const AIR = 0, SOLID = 1, FLESH = 2;

type Round = { o: THREE.Vector3; d: THREE.Vector3; color: THREE.Color; len: number; t: number; width: number; end: number; on: boolean; landed: boolean };
type Flash = { at: THREE.Vector3; color: THREE.Color; size: number; life: number; peak: number; t: number; on: boolean };

export function createTracers(scene: THREE.Scene, cap: number, speed: number) {
  // the streak: a flat strip with its softness painted on: a hot thread down the middle in a faint glow
  const canvas = document.createElement("canvas");
  canvas.width = 32; canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(32, 128);
  for (let y = 0; y < 128; y++) {
    const v = 1 - y / 127; // 0 at the tail, 1 at the tip
    const along = v ** 2.2 * Math.min(1, (1 - v) * 14); // fades in from the tail, rounds off at the tip
    for (let x = 0; x < 32; x++) {
      const u = (x - 15.5) / 15.5;
      const across = Math.exp(-u * u * 40) + 0.22 * Math.exp(-u * u * 5);
      const k = Math.min(255, 255 * along * across * 1.15), i = (y * 32 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(2.4, 2.4, 2.4), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const streaks = new THREE.InstancedMesh(geo, mat, cap);
  streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streaks.setColorAt(0, new THREE.Color()); // (makes the colour buffer before the material is first compiled)

  // flashes: points sized in metres
  const dots = cap;
  const dotGeo = new THREE.BufferGeometry();
  const at = new THREE.BufferAttribute(new Float32Array(dots * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.BufferAttribute(new Float32Array(dots * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const size = new THREE.BufferAttribute(new Float32Array(dots), 1).setUsage(THREE.DynamicDrawUsage);
  dotGeo.setAttribute("position", at).setAttribute("tint", tint).setAttribute("size", size);
  const view = new THREE.Vector2();
  const dotMat = new THREE.ShaderMaterial({
    uniforms: { halfH: { value: 400 } },
    vertexShader: `
      attribute vec3 tint;
      attribute float size;
      uniform float halfH;
      varying vec3 vTint;
      void main() {
        vTint = tint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * projectionMatrix[1][1] * halfH / -mv.z;
      }`,
    fragmentShader: `
      varying vec3 vTint;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = r < 0.22 ? mix(1.0, 0.55, r / 0.22) : 0.55 * max(0.0, 1.0 - (r - 0.22) / 0.78);
        gl_FragColor = vec4(vTint, a);
        #include <colorspace_fragment>
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(dotGeo, dotMat);
  points.onBeforeRender = (renderer) => { dotMat.uniforms.halfH.value = renderer.getDrawingBufferSize(view).y / 2; };

  streaks.frustumCulled = points.frustumCulled = false;
  streaks.visible = points.visible = false;
  scene.add(streaks, points);

  const rounds: Round[] = Array.from({ length: cap }, () => ({ o: new THREE.Vector3(), d: new THREE.Vector3(), color: new THREE.Color(), len: 0, t: 0, width: 1, end: AIR, on: false, landed: false }));
  const flashes: Flash[] = Array.from({ length: cap }, () => ({ at: new THREE.Vector3(), color: new THREE.Color(), size: 1, life: 0.1, peak: 1, t: 0, on: false }));
  let nextRound = 0, nextFlash = 0, drawn = 0;
  const white = new THREE.Color(1, 1, 1);
  const mid = new THREE.Vector3(), across = new THREE.Vector3(), up = new THREE.Vector3(), normal = new THREE.Vector3(), m = new THREE.Matrix4();

  function flash(p: THREE.Vector3, color: THREE.Color, sz: number, life: number, peak: number) {
    const f = flashes[nextFlash];
    nextFlash = (nextFlash + 1) % cap;
    f.at.copy(p); f.color.copy(color); f.size = sz; f.life = life; f.peak = peak; f.t = 0; f.on = true;
  }
  function dot(p: THREE.Vector3, color: THREE.Color, sz: number, opacity: number) {
    if (drawn >= dots) return;
    at.setXYZ(drawn, p.x, p.y, p.z);
    tint.setXYZ(drawn, color.r * opacity, color.g * opacity, color.b * opacity);
    size.setX(drawn, sz);
    drawn++;
  }

  return {
    /** a round leaves `o` along `d` for `len` metres */
    fire(o: THREE.Vector3, d: THREE.Vector3, len: number, color: number, end = AIR, width = 1) {
      const r = rounds[nextRound];
      nextRound = (nextRound + 1) % cap;
      r.o.copy(o); r.d.copy(d); r.len = len; r.t = 0; r.on = true; r.landed = false; r.end = end; r.width = width;
      r.color.setHex(color);
    },
    update(dt: number, eye: THREE.Vector3) {
      let n = 0;
      drawn = 0;
      for (const r of rounds) {
        if (!r.on) continue;
        r.t += dt;
        const travel = speed * r.t, head = Math.min(travel, r.len), tail = Math.max(0, travel - TAIL);
        if (travel >= r.len && !r.landed) {
          r.landed = true;
          if (r.end !== AIR) {
            // (held a little short of the surface, so the surface does not cut it in half)
            mid.copy(r.o).addScaledVector(r.d, Math.max(0, r.len - 0.3));
            const far = eye.distanceTo(mid), solid = r.end === SOLID;
            flash(mid, white, 0.1 + far * 0.003, 0.06, 0.9);
            flash(mid, r.color, (solid ? 0.35 : 0.5) + far * 0.009, solid ? 0.1 : 0.14, solid ? 0.45 : 0.7);
          }
        }
        if (tail >= r.len) { r.on = false; continue; }
        mid.copy(r.o).addScaledVector(r.d, (head + tail) / 2);
        // turned about its own line to face you; it widens with distance so it stays a visible thread
        across.copy(eye).sub(mid);
        const wide = (0.07 + across.length() * 0.0045) * r.width;
        across.crossVectors(r.d, across).normalize();
        normal.crossVectors(across, r.d);
        m.makeBasis(across.multiplyScalar(wide), up.copy(r.d).multiplyScalar(Math.max(head - tail, 0.01)), normal).setPosition(mid);
        streaks.setMatrixAt(n, m);
        streaks.setColorAt(n++, r.color);
      }
      for (const f of flashes) {
        if (!f.on) continue;
        f.t += dt;
        const k = f.t / f.life;
        if (k >= 1) { f.on = false; continue; }
        dot(f.at, f.color, f.size * (1 + k * 0.6), f.peak * (1 - k));
      }
      streaks.count = n;
      streaks.visible = n > 0;
      streaks.instanceMatrix.needsUpdate = true;
      streaks.instanceColor!.needsUpdate = true;
      dotGeo.setDrawRange(0, drawn);
      points.visible = drawn > 0;
      at.needsUpdate = tint.needsUpdate = size.needsUpdate = true;
    },
    clear() {
      for (const r of rounds) r.on = false;
      for (const f of flashes) f.on = false;
      streaks.visible = points.visible = false;
    },
    dispose() {
      scene.remove(streaks, points);
      streaks.dispose();
      [geo, mat, tex, dotGeo, dotMat].forEach((d) => d.dispose());
    },
  };
}
