// Street-circuit races on the Sports Isle. Drive any car onto the grid and stop: the five red lights
// on the gantry come on one by one, go out, and it's GO. Two laps, through every checkpoint in order.
// The first five finishes each day pay a prize (faster = more); after that it's practice until
// tomorrow. Best time and today's count are saved. Rules: raceRules.ts; route: world/circuit.ts.
import * as THREE from 'three';
import { Course, type Gate } from './Course';
import { CIRCUIT, START_INDEX } from '../world/circuit';
import { SPORTS } from '../world/heights';
import { bus } from '../core/EventBus';
import { dayKey } from '../economy/playtime';
import { reward, type Activity, type ActivityCtx, type Marker } from './types';
import { RACE_LAPS, RACE_PAR, parseRaceSave, racesLeft, prizeFactor, fmtTime, type RaceSave } from './raceRules';

export interface StartLights { meshes: THREE.Mesh[]; dark: THREE.Material; red: THREE.Material; green: THREE.Material }

const N = CIRCUIT.length;
const at = (i: number) => CIRCUIT[((i % N) + N) % N];
const GRID = at(START_INDEX - 9);
const CP_EVERY = 36;

function gates(): Gate[] {
  const out: Gate[] = [];
  for (let k = CP_EVERY; k < N - 6; k += CP_EVERY) {
    const p = at(START_INDEX + k);
    out.push({ pos: new THREE.Vector3(p.x, SPORTS.height + p.h + 2.2, p.z), radius: 7 });
  }
  const s = at(START_INDEX);
  out.push({ pos: new THREE.Vector3(s.x, SPORTS.height + s.h + 2.2, s.z), radius: 7.5 }); // the finish line
  return out;
}

export class Race implements Activity {
  private course: Course;
  private built = false;
  private state: 'idle' | 'countdown' | 'racing' = 'idle';
  private hold = 0;
  private count = 0;
  private lap = 1;
  private cooldown = 0;
  private near = false;
  save: RaceSave = parseRaceSave(null, dayKey());

  constructor(scene: THREE.Scene, private lights: () => StartLights | null) {
    this.course = new Course(scene, 1.4);
  }

  load(o: unknown) { this.save = parseRaceSave(o, dayKey()); }

  private setLights(n: number, go = false) {
    const L = this.lights();
    if (!L) return;
    L.meshes.forEach((m, i) => { m.material = go ? L.green : Math.floor(i / 2) < n ? L.red : L.dark; });
  }

  private abort(text: string) {
    bus.emit('activity', { kind: 'race', state: 'failed', text });
    this.state = 'idle';
    this.course.reset();
    this.setLights(0);
    this.cooldown = 3;
  }

  update(ctx: ActivityCtx) {
    const enabled = ctx.tycoon.hasEffect('race');
    if (enabled && !this.built) { this.course.setGates(gates()); this.built = true; }
    this.course.refresh(ctx.time, enabled && this.state === 'racing');
    if (!enabled) return;
    const v = ctx.vehicle, car = v && v.kind === 'car' ? v : null;
    this.cooldown -= ctx.dt;
    this.near = !!car && Math.hypot(car.position.x - GRID.x, car.position.z - GRID.z) < 45;
    const c = this.course;
    if (this.state === 'idle') {
      const onGrid = !!car && Math.hypot(car.position.x - GRID.x, car.position.z - GRID.z) < 9 && car.speed < 1.5;
      this.hold = onGrid && this.cooldown <= 0 ? this.hold + ctx.dt : 0;
      if (this.hold > 0.8) {
        this.state = 'countdown';
        this.count = 3.4;
        bus.emit('activity', { kind: 'race', state: 'started', text: 'Lights out and away we go…' });
      }
      return;
    }
    if (!car) return this.abort('Race abandoned — you left the car');
    if (this.state === 'countdown') {
      this.count -= ctx.dt;
      const lit = Math.min(5, Math.floor((3.4 - this.count) / 0.55) + 1);
      this.setLights(this.count > 0.6 ? lit : 0);
      if (this.count <= 0.6) {
        this.state = 'racing';
        c.index = 0;
        c.elapsed = 0;
        this.lap = 1;
        this.setLights(0, true);
        setTimeout(() => this.setLights(0), 1500);
        bus.emit('activity', { kind: 'race', state: 'progress', text: 'GO! GO! GO!' });
      }
      return;
    }
    c.elapsed += ctx.dt;
    if (c.elapsed > RACE_PAR * 4) return this.abort('Race timed out');
    if (!c.hit(c.index, car.position)) return;
    c.index++;
    if (c.index < c.gates.length) { bus.emit('activity', { kind: 'race', state: 'progress', text: '' }); return; }
    if (this.lap < RACE_LAPS) {
      this.lap++;
      c.index = 0;
      bus.emit('activity', { kind: 'race', state: 'progress', text: `Final lap! (${fmtTime(c.elapsed)})` });
      return;
    }
    this.finish(ctx, c.elapsed, car.tier, car.position);
  }

  private finish(ctx: ActivityCtx, t: number, tier: number, at: THREE.Vector3) {
    const today = dayKey();
    if (this.save.day !== today) this.save = { day: today, count: 0, best: this.save.best };
    const left = racesLeft(this.save, today);
    const isBest = this.save.best === null || t < this.save.best;
    if (isBest) this.save.best = t;
    let text = `Finished in ${fmtTime(t)}${isBest ? ' — NEW BEST!' : ''}`;
    if (left > 0) {
      this.save.count++;
      const amt = ctx.money.earn(reward(ctx.money, 3000, 90, prizeFactor(t, tier)));
      bus.emit('cashCollected', { amount: amt, x: at.x, y: at.y + 2, z: at.z, source: 'race' });
      text += ` · ${left - 1} prize race${left - 1 === 1 ? '' : 's'} left today`;
    } else text += ' · practice (prizes reset tomorrow)';
    ctx.particles.confetti(at.clone().setY(at.y + 2), 160);
    bus.emit('activity', { kind: 'race', state: 'done', text });
    this.state = 'idle';
    this.course.reset();
    this.cooldown = 5;
  }

  get status(): string | null {
    if (this.state === 'racing') return `🏁 LAP ${this.lap}/${RACE_LAPS} · ${fmtTime(this.course.elapsed)} · CP ${this.course.index}/${this.course.gates.length}`;
    if (this.state === 'countdown') return '🏁 Hold the brakes… wait for the lights to go out';
    if (this.near && this.built) {
      const left = racesLeft(this.save, dayKey());
      return `🏁 Stop on the grid to race · ${left ? `${left} prize race${left === 1 ? '' : 's'} left today` : 'practice only today'}${this.save.best ? ` · best ${fmtTime(this.save.best)}` : ''}`;
    }
    return null;
  }

  markers(): Marker[] {
    return this.built ? [{ x: GRID.x, z: GRID.z, color: '#ff4d6d', kind: 'pad' }] : [];
  }
}
