// Dev tool: headless boat + helicopter handling check in open water.
// Bundle + run: npx rolldown scripts/vehsim.ts --platform node -o /tmp/vehsim.mjs && node /tmp/vehsim.mjs
import * as THREE from 'three';
import { Physics } from '../src/core/Physics';
import { Boat } from '../src/vehicles/Boat';
import { Aircraft } from '../src/vehicles/Aircraft';

(globalThis as any).window = globalThis;
const scene: any = { add() {}, remove() {} };
const inp = (x: number, y: number, jump = false, descend = false): any => ({ axes: () => ({ x, y }), jump, descend });
const deg = (r: number) => (r * 57.3).toFixed(1);
const p = await Physics.create();
let time = 0;
for (let tier = 0; tier < 3; tier++) {
  const b = new Boat('boat', scene, p, { x: 40 + tier * 70, y: 0.5, z: -330, rot: 0 });
  b.tier = tier; (b as any).createBody(tier); b.respawn();
  const trim = () => Math.asin(new THREE.Vector3(0, 0, 1).applyQuaternion(b.quaternion).y);
  const roll = () => Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(b.quaternion).y);
  let maxTrim = 0, maxRoll = 0;
  const run = (s: number, i: any) => {
    for (let k = 0; k < s * 60; k++) {
      b.step(1 / 60, i, time); p.world.step(); b.sync(0); time += 1 / 60;
      maxTrim = Math.max(maxTrim, trim()); maxRoll = Math.max(maxRoll, Math.abs(roll()));
    }
  };
  run(4, null);
  const ys: number[] = []; for (let k = 0; k < 120; k++) { run(1 / 60, null); ys.push(b.position.y); }
  maxTrim = 0;
  const z0 = b.position.z;
  run(3, inp(0, 1));
  const d3 = b.position.z - z0, v3 = b.speed;
  run(9, inp(0, 1));
  const sp = b.speed, planeTrim = trim(), humpTrim = maxTrim, cruiseY = b.position.y;
  maxRoll = 0;
  const h0 = b.heading;
  run(3, inp(1, 1));
  const turned = b.heading - h0, turnRoll = maxRoll, turnSpeed = b.speed;
  run(6, null);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(b.quaternion).y;
  console.log(`boat ${tier}: rest y ${Math.min(...ys).toFixed(2)}..${Math.max(...ys).toFixed(2)} | 3s: ${d3.toFixed(1)}m ${v3.toFixed(1)}m/s | 12s: ${sp.toFixed(1)} m/s, y ${cruiseY.toFixed(2)}, trim ${deg(planeTrim)}° (hump max ${deg(humpTrim)}°) | 3s right turn: ${deg(-turned)}°, roll ${deg(turnRoll)}°, ${turnSpeed.toFixed(1)}m/s | coast 6s ${b.speed.toFixed(1)} m/s, up ${up.toFixed(2)}`);
}
const a = new Aircraft('air', scene, p, { x: 60, y: 1.6, z: -420, rot: 0 });
a.tier = 2; (a as any).createBody(2); a.respawn();
const run = (s: number, i: any) => { for (let k = 0; k < s * 60; k++) { a.step(1 / 60, i); p.world.step(); a.sync(0); time += 1 / 60; } };
const pitch = () => deg(Math.asin(-new THREE.Vector3(0, 0, 1).applyQuaternion(a.quaternion).y));
const bank = () => deg(Math.asin(new THREE.Vector3(1, 0, 0).applyQuaternion(a.quaternion).y));
run(2, null);
const y0 = a.position.y;
run(1.2, inp(0, 0));
const idleY = a.position.y;
run(3.5, inp(0, 0, true));
const climbed = a.position.y - y0;
const beforeHold = a.position.y;
run(2, inp(0, 0));
const holdY = a.position.y, holdDrift = holdY - beforeHold;
run(4, inp(0, 1));
const v4 = a.speed, p4 = pitch();
run(12, inp(0, 1));
const vTop = a.speed, altDrift = a.position.y - holdY;
run(3, inp(1, 1));
const b3 = bank();
run(6, inp(0, 0));
const vRel = a.speed, pRel = pitch();
run(10, inp(0, 0, false, true));
const landed = a.position.y;
run(4, null);
console.log(`heli: rest y ${y0.toFixed(2)} | spooling 1.2s (no input): +${(idleY - y0).toFixed(2)}m | Space 3.5s: climbed ${climbed.toFixed(1)}m | hold 2s: drift ${holdDrift.toFixed(2)}m`);
console.log(`      W 4s: ${v4.toFixed(1)} m/s pitch ${p4}° | W 16s: ${vTop.toFixed(1)} m/s (${(vTop * 3.6).toFixed(0)} km/h), alt drift ${altDrift.toFixed(1)}m | right turn bank ${b3}° | release 6s: ${vRel.toFixed(1)} m/s pitch ${pRel}° | Shift 10s: y ${landed.toFixed(2)} | shut down: y ${a.position.y.toFixed(2)} spool ${a.spool.toFixed(2)}`);
