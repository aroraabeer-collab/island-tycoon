// Lighthouse spyglass: a zoomable telescope view from the gallery. Scanning the sea spots bonus
// treasure chests (2 per look, 3-minute cooldown) and pays a small lookout bonus.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { bus } from '../../core/EventBus';

const COOLDOWN = 180;
let lastSpot = -Infinity; // session-wide, so leaving and re-entering doesn't reset it

export class SpyglassGame implements MiniGame {
  readonly title = 'Spyglass';
  readonly help = 'A/D or drag to look around · W/S or scroll to zoom · scan the sea for treasure';
  private ctx!: MiniGameCtx;
  private yaw = 0;
  private pitch = -0.1;
  private fov = 40;
  private fov0 = 60;
  private scan = 0;
  private spotted = false;
  private ui!: HTMLElement;
  private mask!: HTMLElement;
  private drag: { x: number; y: number } | null = null;
  private onDown = (e: PointerEvent) => { this.drag = { x: e.clientX, y: e.clientY }; };
  private onUp = () => { this.drag = null; };
  private onMove = (e: PointerEvent) => {
    if (!this.drag) return;
    const k = this.fov / 900;
    this.yaw -= (e.clientX - this.drag.x) * k;
    this.pitch = THREE.MathUtils.clamp(this.pitch - (e.clientY - this.drag.y) * k, -0.6, 0.35);
    this.drag = { x: e.clientX, y: e.clientY };
  };
  private onWheel = (e: WheelEvent) => { this.fov = THREE.MathUtils.clamp(this.fov * (e.deltaY > 0 ? 1.12 : 0.89), 6, 55); };

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    this.yaw = ctx.station.facing;
    this.fov0 = ctx.camera.fov;
    ctx.player.root.visible = false;
    this.mask = document.createElement('div');
    this.mask.className = 'spyglass-mask';
    ctx.ui.appendChild(this.mask);
    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel';
    this.ui.innerHTML = '<div class="mg-status"></div>';
    ctx.ui.appendChild(this.ui);
    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('wheel', this.onWheel);
    const wait = COOLDOWN - (ctx.time() - lastSpot);
    this.spotted = wait > 0;
    this.say(this.spotted ? `The lookout needs a rest — new treasure in ${Math.ceil(wait / 60)} min. Enjoy the view!` : 'Scan the open sea for treasure…');
  }

  private say(t: string) { (this.ui.querySelector('.mg-status') as HTMLElement).textContent = t; }

  update(dt: number) {
    const inp = this.ctx.input;
    const ax = (inp.isDown('KeyD') || inp.isDown('ArrowRight') ? 1 : 0) - (inp.isDown('KeyA') || inp.isDown('ArrowLeft') ? 1 : 0);
    const az = (inp.isDown('KeyW') || inp.isDown('ArrowUp') ? 1 : 0) - (inp.isDown('KeyS') || inp.isDown('ArrowDown') ? 1 : 0);
    this.yaw -= ax * dt * (this.fov / 40) * 0.9;
    this.fov = THREE.MathUtils.clamp(this.fov * (1 - az * dt * 1.6), 6, 55);
    const cam = this.ctx.camera;
    const p = this.ctx.station.position;
    cam.position.set(p.x, p.y + 1.55, p.z);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    cam.lookAt(cam.position.clone().add(dir));
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    // Looking out over water (not at the island) for a few seconds spots treasure.
    if (!this.spotted) {
      const far = cam.position.clone().addScaledVector(dir.setY(0).normalize(), 120);
      const seaward = Math.hypot(far.x, far.z) > 170;
      this.scan = seaward ? this.scan + dt : Math.max(0, this.scan - dt);
      if (seaward) this.say(`Scanning the sea… ${Math.min(100, Math.round((this.scan / 2.5) * 100))}%`);
      if (this.scan >= 2.5) {
        this.spotted = true;
        lastSpot = this.ctx.time();
        bus.emit('treasureSpotted', { count: 2 });
        const m = this.ctx.money;
        this.ctx.pay(300 * (1 + (m.baseIncome * m.multiplier) / 300), 'Lookout bonus');
        this.say('Treasure spotted! Two chests are marked on your map — sail out to salvage them.');
      }
    }
  }

  dispose() {
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('wheel', this.onWheel);
    const cam = this.ctx.camera;
    cam.fov = this.fov0; cam.updateProjectionMatrix();
    this.ctx.player.root.visible = true;
    this.mask.remove();
    this.ui.remove();
  }
}
