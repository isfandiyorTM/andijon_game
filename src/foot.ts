import type RAPIER from '@dimforge/rapier3d-compat';
import type * as T from 'three';
import { Figure } from './figure';

/** The player on foot. */
export class Foot {
  fig: Figure; x = 0; y = 0; z = 0; v = 0; active = false; down = 0; /** walks here by itself, for example to a car door */ goal: { x: number; z: number; then: () => void; t: number } | null = null; onStep: (run: boolean) => void = () => {};
  private vx = 0; private vz = 0; private vy = 0; private fall = 0; private spin = 0; private stepD = 0; readonly body: RAPIER.RigidBody; private shape: RAPIER.Collider; private ctl: RAPIER.KinematicCharacterController; private grounded = true;
  constructor(R: typeof RAPIER, world: RAPIER.World, private scene: T.Object3D, id: string) {
    this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0)); this.shape = world.createCollider(R.ColliderDesc.capsule(0.55, 0.3).setTranslation(0, 0.87, 0), this.body); this.body.setEnabled(false); this.ctl = world.createCharacterController(0.03); this.ctl.enableAutostep(0.3, 0.15, true); this.ctl.setApplyImpulsesToDynamicBodies(false); this.fig = new Figure(id); this.fig.root.visible = false; scene.add(this.fig.root);
  }
  wear(id: string) { const old = this.fig, f = new Figure(id); f.root.visible = false; f.loaded.then(() => { if (this.fig !== old) { f.dispose(); return; } f.root.position.copy(old.root.position); f.root.rotation.copy(old.root.rotation); f.root.visible = this.active; this.fig = f; this.scene.add(f.root); old.dispose(); }).catch(() => {}); }
  appear(x: number, z: number, yaw: number) { this.active = true; this.x = x; this.z = z; this.y = 0; this.v = this.vx = this.vz = this.vy = 0; this.goal = null; this.down = 0; this.fall = 0; this.body.setEnabled(true); this.body.setTranslation({ x, y: 0.02, z }, true); this.fig.root.visible = true; this.fig.face(Math.cos(yaw), -Math.sin(yaw)); this.fig.play('idle', 0); }
  hide() { this.active = false; this.goal = null; this.body.setEnabled(false); this.body.setTranslation({ x: this.x, y: -50, z: this.z }, false); this.fig.root.visible = false; }
  knock(vx: number, vz: number) { const v = Math.hypot(vx, vz); this.down = 2.2 + Math.min(2, v * 0.1); this.vx = vx * 0.8; this.vz = vz * 0.8; this.vy = Math.min(5, 1 + v * 0.22); this.spin = Math.min(8, v * 0.5); this.goal = null; this.grounded = false; }
  /** move: x right, y forward, as seen by the camera, which looks along camYaw (direction x = cos, z = sin) */
  update(dt: number, move: { x: number; y: number; run: boolean; jump: boolean }, camYaw: number, dist: number) {
    if (!this.active) return; let wx = 0, wz = 0, sp = 0; const c = Math.cos(camYaw), s = Math.sin(camYaw); if (this.down <= 0) {
      if (this.goal) { const g = this.goal, dx = g.x - this.x, dz = g.z - this.z, d = Math.hypot(dx, dz); g.t -= dt; if (d < 0.35 || g.t < 0) { this.goal = null; g.then(); return; } wx = dx / d; wz = dz / d; sp = d > 2.5 ? 4.2 : 2.2; if (Math.hypot(move.x, move.y) > 0.5 && g.t < 2.6) this.goal = null; }
      else { const l = Math.min(1, Math.hypot(move.x, move.y)); if (l > 0.12) { wx = c * move.y - s * move.x; wz = s * move.y + c * move.x; const q = Math.hypot(wx, wz) || 1; wx /= q; wz /= q; sp = move.run ? 5.4 : l > 0.6 ? 2.9 : 1.4; } if (move.jump && this.grounded) { this.vy = 4.3; this.grounded = false; } }
      const k = 1 - Math.exp(-dt * (this.grounded ? 11 : 1.5)); this.vx += (wx * sp - this.vx) * k; this.vz += (wz * sp - this.vz) * k;
    } else { this.down -= dt; const k = Math.exp(-dt * (this.y <= 0.05 ? 3 : 0.2)); this.vx *= k; this.vz *= k; this.spin *= Math.exp(-dt * 2); this.fig.root.rotation.y += this.spin * dt; }
    this.vy = Math.max(-20, this.vy - 9.8 * dt * (this.vy < 0 ? 1.4 : 1.1)); this.ctl.computeColliderMovement(this.shape, { x: this.vx * dt, y: this.vy * dt, z: this.vz * dt }); const m = this.ctl.computedMovement(), ox = this.x, oz = this.z; this.grounded = this.ctl.computedGrounded() || this.y + m.y <= 0.001; this.x += m.x; this.z += m.z; this.y = Math.max(0, this.y + m.y); if (this.grounded && this.vy < 0) this.vy = -0.5; this.body.setTranslation({ x: this.x, y: this.y + 0.02, z: this.z }, true);
    const real = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-4); this.v += (Math.min(real, 8) - this.v) * Math.min(1, dt * 12); this.fall += ((this.down > 0.7 ? 1 : 0) - this.fall) * Math.min(1, dt * (this.down > 0.7 ? 9 : 4)); const f = this.fig;
    if (this.down > 0) f.play(this.down > 0.7 ? 'idle2' : 'crouch', 0.2); else { if (sp > 0) f.face(this.vx, this.vz, Math.min(1, dt * 11)); if (!this.grounded && this.y > 0.12) f.play('run', 0.15, 1.2); else if (this.v < 0.25) f.play('idle', 0.2); else if (this.v < 2) f.play('walk', 0.2, Math.max(0.7, this.v)); else if (this.v < 4.2) f.play('run', 0.2, this.v); else f.play('sprint', 0.2, this.v); }
    if (this.grounded && this.down <= 0 && (this.stepD += this.v * dt) > (this.v > 3 ? 1.35 : 0.72)) { this.stepD = 0; this.onStep(this.v > 3); }
    f.root.position.set(this.x, this.y, this.z); f.tilt.rotation.x = -this.fall * 1.5; f.tilt.position.y = this.fall * 0.16; f.update(dt, dist);
  }
}
