// Dev tool: headless flight test of the airport planes on real Rapier physics. Each plane lines up
// on runway 36 and does the following: full-throttle takeoff roll, rotation, climb, hands-off
// cruise, a banked turn, a power-off glide, and an approach, touchdown and braked rollout on a
// flat field.
// Bundle + run: npx rolldown scripts/planesim.ts --platform node -o /tmp/planesim.mjs && node /tmp/planesim.mjs
import * as THREE from 'three';
import { Physics } from '../src/core/Physics';
import { Plane } from '../src/vehicles/Plane';
import { terrainHeight } from '../src/world/heights';
import { stallSpeed } from '../src/vehicles/fixedWing';
import { PLANE_STATS } from '../src/vehicles/stats';

(globalThis as any).window = globalThis;
const scene: any = { add() {}, remove() {} };
const inp = (x: number, y: number, jump = false, descend = false): any => ({ axes: () => ({ x, y }), jump, descend, wasPressed: () => false });
const deg = (r: number) => (r * 57.3).toFixed(1);
const p = await Physics.create();
// The plateau: one big flat slab at the runway's height (the real terrain mesh needs the browser).
const RX = -116, RZ = -8;
const top = terrainHeight(RX, RZ) + 0.15;
// (Big enough to cover everywhere the flight test goes; the autopilot turns back 1.4 km out.)
const slab = p.world.createRigidBody(Physics.R.RigidBodyDesc.fixed().setTranslation(0, top - 1, 0));
p.world.createCollider(Physics.R.ColliderDesc.cuboid(2500, 1, 2500).setFriction(0.9), slab);

for (const tier of [0, 1]) {
  const lineup = { x: RX, y: top + 0.05, z: RZ - 46, rot: 0 };
  const pl = new Plane('plane', scene, p, lineup, lineup);
  pl.tier = tier; (pl as any).createBody(tier); pl.respawn();
  const vs = stallSpeed(PLANE_STATS[tier].wing);
  let t = 0;
  const run = (s: number, i: any, until?: () => boolean) => {
    for (let k = 0; k < s * 60; k++) {
      pl.step(1 / 60, typeof i === 'function' ? i() : i); p.world.step(); pl.sync(0); t += 1 / 60;
      if (until?.()) return true;
    }
    return false;
  };
  const pitch = () => deg(Math.asin(new THREE.Vector3(0, 0, 1).applyQuaternion(pl.quaternion).y));
  const bank = () => { const X = new THREE.Vector3(1, 0, 0).applyQuaternion(pl.quaternion), Y = new THREE.Vector3(0, 1, 0).applyQuaternion(pl.quaternion); return deg(Math.atan2(X.y, Y.y)); };
  const alt = () => pl.position.y - top;
  const log = (s: string) => console.log(`${tier ? 'JET   ' : 'HOPPER'} t=${t.toFixed(1).padStart(5)} ${s}`);

  run(1, inp(0, 0));
  log(`parked: alt ${alt().toFixed(3)} pitch ${pitch()}° contacts ${pl.onGround}`);
  // Takeoff: throttle up, roll, rotate at 1.1 Vs.
  const z0 = pl.position.z;
  run(20, inp(0, 1), () => pl.speed > vs * 1.1);
  const roll = pl.position.z - z0;
  log(`rotate at ${pl.speed.toFixed(1)} m/s after ${roll.toFixed(0)} m (Vs ${vs.toFixed(1)})`);
  run(10, inp(0, 1, true), () => !pl.onGround);
  log(`liftoff after ${(pl.position.z - z0).toFixed(0)} m at ${pl.speed.toFixed(1)} m/s, pitch ${pitch()}°`);
  run(4, inp(0, 1, true));
  log(`climb: alt ${alt().toFixed(0)} m, ${pl.speed.toFixed(1)} m/s, pitch ${pitch()}°, ${pl.status}`);
  run(6, inp(0, 0));
  const a0 = alt();
  run(10, inp(0, 0));
  log(`hands-off 10 s: alt ${a0.toFixed(0)} -> ${alt().toFixed(0)} m, ${pl.speed.toFixed(1)} m/s, bank ${bank()}°, pitch ${pitch()}°`);
  // Banked turn: hold D for 6 s.
  const h0 = pl.heading, aT = alt();
  run(6, inp(1, 0));
  log(`right turn 6 s: turned ${deg(h0 - pl.heading)}°, bank ${bank()}°, alt change ${(alt() - aT).toFixed(1)} m`);
  run(4, inp(0, 0));
  log(`wings level after 4 s: bank ${bank()}°`);
  // Power off and glide; full back stick at idle (stall protection).
  run(3, inp(0, -1));
  let minV = 99, stallT = 0;
  run(12, inp(0, 0, true), () => { minV = Math.min(minV, pl.speed); if (pl.stalled) stallT += 1 / 60; return false; });
  log(`idle + full back stick 12 s: min speed ${minV.toFixed(1)} m/s (${(minV / vs).toFixed(2)} Vs), stalled ${stallT.toFixed(1)} s, alt ${alt().toFixed(0)} m`);
  // Recover, climb to ~70 m, then fly an autopilot approach: hold 1.3 Vs on a -4° path, flare at 4 m.
  run(5, inp(0, 1));
  run(30, inp(0, 1, true), () => alt() > 70);
  run(3, inp(0, -1));
  const gam = () => Math.asin(Math.max(-1, Math.min(1, pl.body!.linvel().y / Math.max(1, pl.speed))));
  let sink = 0, maxSink = 0;
  const ap = () => {
    const flare = alt() < 4;
    const pitch = Math.max(-1, Math.min(1, ((flare ? -0.02 : alt() > 60 ? -0.14 : -0.07) - gam()) * 10));
    return inp(0, Math.max(-1, Math.min(1, (vs * 1.3 - pl.speed) * 0.4)), pitch > 0.15, pitch < -0.15);
  };
  const landed = run(150, ap, () => { sink = pl.body!.linvel().y; maxSink = Math.min(maxSink, sink); return pl.onGround; });
  log(`approach: touchdown=${landed} at ${pl.speed.toFixed(1)} m/s, sink ${sink.toFixed(1)} m/s (worst ${maxSink.toFixed(1)}), pitch ${pitch()}°, ${pl.status}`);
  const zl = pl.position.z, xl = pl.position.x;
  run(25, inp(0, -1), () => pl.speed < 0.5);
  log(`rollout: stopped in ${Math.hypot(pl.position.z - zl, pl.position.x - xl).toFixed(0)} m, upright ${new THREE.Vector3(0, 1, 0).applyQuaternion(pl.quaternion).y.toFixed(2)}, alt ${alt().toFixed(2)}`);
}
