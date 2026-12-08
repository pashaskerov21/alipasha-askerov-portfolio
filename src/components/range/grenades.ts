import * as THREE from "three";
import { COVER } from "./cover";

/**
 * Grenades: they fly, bounce off the ground and the walls, and go off. A blast is a white-hot flash, a ring racing
 * over the ground, sparks thrown out and a column of smoke that hangs on a while.
 */

export type Grenade = { at: THREE.Vector3; v: THREE.Vector3; fuse: number; team: number; you: boolean; on: boolean; landed: boolean };

const CAP = 48, SPARKS = 420, SMOKE = 90, GRAVITY = 9.8;

function soft(inner: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(inner, "rgba(255,255,255,0.65)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createGrenades(scene: THREE.Scene, explode: (g: Grenade) => void, land: (g: Grenade) => void) {
  const items: Grenade[] = Array.from({ length: CAP }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), fuse: 0, team: 0, you: false, on: false, landed: false }));
  const ballGeo = new THREE.IcosahedronGeometry(0.13, 0), ballMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const balls = new THREE.InstancedMesh(ballGeo, ballMat, CAP);
  balls.setColorAt(0, new THREE.Color());
  balls.frustumCulled = false;
  balls.count = 0;

  const glowTex = soft(0.25), smokeTex = soft(0.55);
  const ringGeo = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
  const blasts = Array.from({ length: 16 }, () => {
    const flashMat = new THREE.SpriteMaterial({ map: glowTex, color: 0xffc27a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff8a3a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const flash = new THREE.Sprite(flashMat), ring = new THREE.Mesh(ringGeo, ringMat);
    flash.visible = ring.visible = false;
    scene.add(flash, ring);
    return { flash, ring, flashMat, ringMat, t: 1 };
  });
  const puffs = Array.from({ length: SMOKE }, () => {
    const mat = new THREE.SpriteMaterial({ map: smokeTex, color: 0x6d675e, transparent: true, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.visible = false;
    scene.add(s);
    return { s, mat, v: new THREE.Vector3(), t: 0, life: 1, size: 1 };
  });
  const sparkPos = new Float32Array(SPARKS * 3), sparkV = new Float32Array(SPARKS * 3), sparkLife = new Float32Array(SPARKS);
  const sparkGeo = new THREE.BufferGeometry();
  const sparkAttr = new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute("position", sparkAttr);
  const sparkMat = new THREE.PointsMaterial({ color: 0xffa040, size: 0.34, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  scene.add(balls, sparks);
  sparkPos.fill(-999);

  let nextBlast = 0, nextPuff = 0, nextSpark = 0, nextItem = 0;
  const was = new THREE.Vector3(), m = new THREE.Matrix4(), tint = new THREE.Color();

  const solid = (p: THREE.Vector3) => COVER.some((b) => Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.z - b.z) < b.d / 2 && p.y < b.h && p.y > (b.y ?? 0));

  function boom(at: THREE.Vector3) {
    const b = blasts[nextBlast];
    nextBlast = (nextBlast + 1) % blasts.length;
    b.t = 0;
    b.flash.position.copy(at).setY(at.y + 0.8);
    b.ring.position.copy(at).setY(Math.max(0.05, at.y - 0.05));
    b.flash.visible = b.ring.visible = true;
    for (let i = 0; i < 6; i++) {
      const p = puffs[nextPuff];
      nextPuff = (nextPuff + 1) % SMOKE;
      p.s.position.set(at.x + (Math.random() - 0.5) * 2, at.y + 0.4 + Math.random(), at.z + (Math.random() - 0.5) * 2);
      p.v.set((Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6);
      p.t = 0; p.life = 2.2 + Math.random() * 1.8; p.size = 2.8 + Math.random() * 2.6;
      p.s.visible = true;
    }
    for (let i = 0; i < 30; i++) {
      const k = nextSpark;
      nextSpark = (nextSpark + 1) % SPARKS;
      const a = Math.random() * Math.PI * 2, out = 3 + Math.random() * 11;
      sparkPos.set([at.x, at.y + 0.2, at.z], k * 3);
      sparkV.set([Math.sin(a) * out, 2 + Math.random() * 9, Math.cos(a) * out], k * 3);
      sparkLife[k] = 0.35 + Math.random() * 0.55;
    }
  }

  return {
    throw(at: THREE.Vector3, v: THREE.Vector3, fuse: number, team: number, you: boolean) {
      const g = items[nextItem];
      nextItem = (nextItem + 1) % CAP;
      g.at.copy(at); g.v.copy(v); g.fuse = fuse; g.team = team; g.you = you; g.on = true; g.landed = false;
    },
    update(dt: number) {
      let n = 0;
      for (const g of items) {
        if (!g.on) continue;
        was.copy(g.at);
        g.v.y -= GRAVITY * dt;
        g.at.addScaledVector(g.v, dt);
        if (g.at.y < 0.13) {
          g.at.y = 0.13;
          g.v.y *= -0.3; g.v.x *= 0.55; g.v.z *= 0.55;
          if (!g.landed) { g.landed = true; land(g); }
        } else if (solid(g.at)) {
          g.at.copy(was);
          g.v.multiplyScalar(-0.25);
          if (!g.landed) { g.landed = true; land(g); }
        }
        if ((g.fuse -= dt) <= 0) { g.on = false; boom(g.at); explode(g); continue; }
        balls.setMatrixAt(n, m.makeTranslation(g.at.x, g.at.y, g.at.z));
        // (blinking faster as the fuse runs out)
        balls.setColorAt(n++, tint.setHex(Math.sin(30 / (g.fuse + 0.25)) > 0 ? 0xff4d00 : 0xe8e6e1));
      }
      balls.count = n;
      balls.instanceMatrix.needsUpdate = true;
      balls.instanceColor!.needsUpdate = true;
      for (const b of blasts) {
        if (!b.flash.visible && !b.ring.visible) continue;
        b.t += dt;
        const f = b.t / 0.3, r = b.t / 0.45;
        b.flash.visible = f < 1;
        b.flash.scale.setScalar(4.5 + f * 9);
        b.flashMat.opacity = Math.max(0, 1 - f * f);
        b.ring.visible = r < 1;
        b.ring.scale.setScalar(0.8 + r * 9);
        b.ringMat.opacity = Math.max(0, 0.7 * (1 - r));
      }
      for (const p of puffs) {
        if (!p.s.visible) continue;
        p.t += dt;
        const k = p.t / p.life;
        if (k >= 1) { p.s.visible = false; continue; }
        p.s.position.addScaledVector(p.v, dt);
        p.v.multiplyScalar(Math.exp(-dt * 0.9));
        p.s.scale.setScalar(p.size * (0.5 + k * 1.4));
        p.mat.opacity = 0.5 * Math.min(1, k * 8) * (1 - k);
      }
      for (let k = 0; k < SPARKS; k++) {
        if (sparkLife[k] <= 0) continue;
        if ((sparkLife[k] -= dt) <= 0) { sparkPos[k * 3 + 1] = -999; continue; }
        sparkV[k * 3 + 1] -= GRAVITY * 2 * dt;
        for (let i = 0; i < 3; i++) sparkPos[k * 3 + i] += sparkV[k * 3 + i] * dt;
      }
      sparkAttr.needsUpdate = true;
    },
    clear() {
      for (const g of items) g.on = false;
      for (const b of blasts) b.flash.visible = b.ring.visible = false;
      for (const p of puffs) p.s.visible = false;
      sparkLife.fill(0); sparkPos.fill(-999); sparkAttr.needsUpdate = true;
      balls.count = 0;
    },
    dispose() {
      scene.remove(balls, sparks);
      for (const b of blasts) { scene.remove(b.flash, b.ring); b.flashMat.dispose(); b.ringMat.dispose(); }
      for (const p of puffs) { scene.remove(p.s); p.mat.dispose(); }
      balls.dispose();
      [ballGeo, ballMat, ringGeo, sparkGeo, sparkMat, glowTex, smokeTex].forEach((d) => d.dispose());
    },
  };
}
