// Pure terrain layer weights for the PBR splat material: [dry sand, wet sand, grass, rock, seabed].
import { smoothstep } from './noise';
import { ATOLL, sportsDist } from './heights';

export type Splat = [number, number, number, number, number];

/** Is this point on a beach-y coastal band (vs. inland lowland that should stay grassy)? */
export function isCoastal(x: number, z: number): boolean {
  if (sportsDist(x, z) < -14) return false; // Sports Isle interior is lawn
  return Math.hypot(x, z) > 108 || Math.hypot(x - ATOLL.x, z - ATOLL.z) < 60;
}

/** Layer weights from height (m), slope (rise/run) and a 0..1 noise value; sums to 1. */
export function splatWeights(x: number, z: number, h: number, slope: number, n: number): Splat {
  const coral = smoothstep(-0.8, -3.5, h);
  const wet = smoothstep(1.1, 0.25, h) * (1 - coral);
  const coastal = isCoastal(x, z);
  const sandTop = 2.7 + (n - 0.5) * 0.8;
  const sand = coastal ? smoothstep(0.25, 0.9, h) * smoothstep(sandTop + 0.7, sandTop, h) : smoothstep(0.25, 0.9, h) * smoothstep(1.6, 0.9, h);
  const grass = Math.max(0, 1 - sand - wet - coral);
  const rock = smoothstep(0.5, 0.85, slope + (n - 0.5) * 0.15) * (h > -0.5 ? 1 : 0.4);
  const k = 1 - rock;
  const w: Splat = [sand * k, wet * k, grass * k, rock, coral * k];
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  return w.map((v) => v / sum) as Splat;
}
