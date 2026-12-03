// Dev tool: headless car handling check on a flat plane (no rendering).
// Bundle + run: npx rolldown scripts/carsim.ts --platform node -o /tmp/carsim.mjs && node /tmp/carsim.mjs
import * as THREE from 'three';
import { Physics } from '../src/core/Physics';
import { Car, CAR_STATS } from '../src/vehicles/Car';

(globalThis as any).window = globalThis;
const scene: any = { add() {}, remove() {} };
const fakeInput = (x: number, y: number, jump = false): any => ({ axes: () => ({ x, y }), jump });

const p = await Physics.create();
p.addTrimesh(new Float32Array([-500, 0, -500, 500, 0, -500, -500, 0, 500, 500, 0, 500]), new Uint32Array([0, 2, 1, 1, 2, 3]));
for (let tier = 0; tier < 3; tier++) {
  const car = new Car('car', scene, p, { x: tier * 80, y: 1.5, z: -300, rot: 0 });
  car.tier = tier;
  (car as any).createBody(tier);
  car.respawn();
  let t = 0, t8 = NaN, maxRoll = 0;
  const roll = () => { const l = new THREE.Vector3(1, 0, 0).applyQuaternion(car.quaternion); return Math.asin(l.y) * 57.3; };
  const run = (secs: number, x: number, y: number, jump = false) => {
    for (let i = 0; i < secs * 60; i++) {
      car.step(1 / 60, fakeInput(x, y, jump)); p.world.step(); car.sync(1 / 60); t += 1 / 60;
      if (Number.isNaN(t8) && car.forwardSpeed >= 8) t8 = t;
      maxRoll = Math.max(maxRoll, Math.abs(roll()));
    }
  };
  run(1.5, 0, 0);
  const y0 = car.position.y;
  t = 0;
  run(10, 0, 1);
  const top = car.forwardSpeed;
  maxRoll = 0;
  run(3, 1, 1);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(car.quaternion).y;
  const turnRoll = maxRoll;
  run(2, 0, 1);
  const z0 = car.position.clone(), v0 = car.forwardSpeed;
  let stopT = 0;
  for (let i = 0; i < 600 && car.forwardSpeed > 0.3; i++) { run(1 / 60, 0, -1); stopT += 1 / 60; }
  const stopDist = car.position.distanceTo(z0);
  console.log(`tier ${tier}: rest y ${y0.toFixed(2)} | 0-8 m/s ${t8.toFixed(1)}s | top ${top.toFixed(1)} m/s (${(top * 3.6).toFixed(0)} km/h) | full-lock turn: max roll ${turnRoll.toFixed(1)}°, up ${up.toFixed(2)} | brake from ${v0.toFixed(1)}: ${stopT.toFixed(1)}s ${stopDist.toFixed(1)}m (${CAR_STATS[tier].drive.mass} kg)`);
}
