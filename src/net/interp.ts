// Pure snapshot interpolation for remote players: buffer timestamped poses and sample slightly in the
// past (renderDelay) so movement stays smooth between 12 Hz network updates.

export interface Pose { p: [number, number, number]; yaw: number; spd: number; q?: [number, number, number, number] }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export class Interp {
  private buf: { t: number; s: Pose }[] = [];
  constructor(readonly renderDelay = 0.12, private max = 20) {}

  push(t: number, s: Pose) {
    if (this.buf.length && t <= this.buf[this.buf.length - 1].t) t = this.buf[this.buf.length - 1].t + 1e-3;
    this.buf.push({ t, s });
    if (this.buf.length > this.max) this.buf.shift();
  }

  get empty() { return this.buf.length === 0; }

  /** Pose at time `now - renderDelay` (holds the newest pose if we run out of data). */
  sample(now: number): Pose | null {
    if (!this.buf.length) return null;
    const t = now - this.renderDelay;
    if (t <= this.buf[0].t) return this.buf[0].s;
    for (let i = 1; i < this.buf.length; i++) {
      const a = this.buf[i - 1], b = this.buf[i];
      if (t <= b.t) {
        const k = (t - a.t) / (b.t - a.t);
        const q = a.s.q && b.s.q ? (a.s.q.map((v, j) => lerp(v, b.s.q![j], k)) as Pose['q']) : b.s.q;
        return { p: [lerp(a.s.p[0], b.s.p[0], k), lerp(a.s.p[1], b.s.p[1], k), lerp(a.s.p[2], b.s.p[2], k)], yaw: lerpAngle(a.s.yaw, b.s.yaw, k), spd: lerp(a.s.spd, b.s.spd, k), q };
      }
    }
    return this.buf[this.buf.length - 1].s;
  }
}
