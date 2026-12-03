// Dev-only glitch probe (?probe=1): walks the island like a player with synthetic input and measures
// common sources of "glitchiness": frame hitches, camera snapping, cutaway/visibility flicker,
// resolution pops, falling through floors. Prints a PROBE REPORT to the console.
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { terrainHeight } from '../world/heights';

const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
const frame = () => new Promise<number>((r) => requestAnimationFrame(r));

interface Sample { t: number; dt: number; camDist: number; camJump: number; visible: boolean; inside: string; y: number; ground: number; limit: string }

export async function runProbe(game: Game) {
  const dev = game.dev;
  const { player, cam, interiors } = dev;
  const samples: Sample[] = [];
  const segLog: string[] = [];
  let last = await frame();
  const prevCam = new THREE.Vector3().copy(game.camera.position);

  /** Run a segment: hold keys, turn the mouse, record every frame. */
  async function segment(name: string, seconds: number, keys: string[], mouseDxPerFrame = 0) {
    keys.forEach((k) => key(k, true));
    const start = samples.length;
    const t0 = performance.now();
    while (performance.now() - t0 < seconds * 1000) {
      const now = await frame();
      const dt = now - last;
      last = now;
      if (mouseDxPerFrame) window.dispatchEvent(new MouseEvent('mousemove', { movementX: mouseDxPerFrame } as MouseEventInit));
      const p = player.position;
      const camDist = game.camera.position.distanceTo(p);
      const camJump = game.camera.position.distanceTo(prevCam);
      prevCam.copy(game.camera.position);
      samples.push({ limit: cam.limit, t: now, dt, camDist, camJump, visible: player.root.visible, inside: interiors.inside ? `${interiors.inside.building.id}:${interiors.inside.level}` : '', y: p.y, ground: terrainHeight(p.x, p.z) });
    }
    keys.forEach((k) => key(k, false));
    const seg = samples.slice(start);
    const dts = seg.map((s) => s.dt).sort((a, b) => a - b);
    const snaps = seg.filter((s, i) => i > 0 && Math.abs(s.camDist - seg[i - 1].camDist) > 0.6);
    const distJumps = snaps.length;
    const causes = snaps.map((s) => s.limit).reduce((m: Record<string, number>, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
    const visFlips = seg.filter((s, i) => i > 0 && s.visible !== seg[i - 1].visible).length;
    const insideFlips = seg.filter((s, i) => i > 0 && s.inside !== seg[i - 1].inside).length;
    if (name.startsWith('bank: walk in') || name.startsWith('mansion hall: walk')) {
      segLog.push(`  timeline ${name}: ` + seg.filter((_, i) => i % 3 === 0).map((x) => `${x.camDist.toFixed(1)}${x.limit[0]}${x.inside ? 'I' : ''}`).join(' '));
    }
    segLog.push(`${name.padEnd(26)} frames ${String(seg.length).padStart(4)} | p50 ${dts[Math.floor(dts.length / 2)]?.toFixed(1)}ms p95 ${dts[Math.floor(dts.length * 0.95)]?.toFixed(1)}ms max ${dts[dts.length - 1]?.toFixed(0)}ms | hitches>50ms ${seg.filter((s) => s.dt > 50).length} | camDist snaps ${distJumps} ${JSON.stringify(causes)} | bodyFlicker ${visFlips} | inside changes ${insideFlips}`);
  }

  const tp = (x: number, z: number, yaw: number, y?: number) => {
    player.teleport(new THREE.Vector3(x, y ?? terrainHeight(x, z), z));
    cam.yaw = yaw;
  };

  // Let the game settle (shader compile, loading) before measuring.
  for (let i = 0; i < 240; i++) await frame();
  last = await frame(); // don't count the settle period as one giant frame
  const res0 = game.renderer.resChanges, cut0 = interiors.cutChanges;

  tp(0, 116, 0);
  await segment('idle at spawn', 2, []);
  await segment('walk N through beach', 4, ['KeyW']);
  tp(-30, 128, Math.PI / 2);
  await segment('palms: orbit camera', 4, [], 14);
  await segment('palms: sprint + orbit', 4, ['KeyW', 'ShiftLeft'], 6);
  // Bank (front faces +z at x=-10,z=117): walk in through the door and back out.
  tp(-10, 123.5, 0);
  await segment('bank: walk in', 2.5, ['KeyW']);
  await segment('bank: inside orbit', 3, [], 10);
  await segment('bank: walk out', 2.5, ['KeyS']);
  // Mansion: start in the hall, walk around, orbit.
  const floorOf = (id: string) => { const b = dev.interiors.all.find((x) => x.id === id)!; return new THREE.Vector3(0, b.parts.levelY[0], 0).applyMatrix4(b.matrix).y + 0.1; };
  tp(0, -97, 0, floorOf('mansion'));
  await segment('mansion hall: walk', 3, ['KeyW', 'KeyA']);
  await segment('mansion hall: orbit', 3, [], 12);
  // Villa: doorway shuffle (the classic flicker spot).
  tp(-17.6, -78.2, 0, floorOf('villa_1'));
  await segment('villa doorway shuffle', 2, ['KeyW']);
  await segment('villa doorway back', 2, ['KeyS']);
  // Tiki bar open-sided pavilion.
  tp(118, 3, Math.PI / 2);
  await segment('tiki bar walk-through', 3, ['KeyW']);

  // Stairs: villa_1 staircase (bottom at local x=-4.65, z=-4.0, climbing +z). Should reach the upper floor.
  const villa = dev.interiors.all.find((b) => b.id === 'villa_1')!;
  const bottom = new THREE.Vector3(-4.65, 0.2, -4.2).applyMatrix4(villa.matrix);
  const floor1 = new THREE.Vector3(0, villa.parts.levelY[1], 0).applyMatrix4(villa.matrix).y;
  tp(bottom.x, bottom.z, Math.PI, bottom.y);
  await segment('villa stairs climb', 4, ['KeyW']);
  const topY = player.position.y;
  segLog.push(`stairs: start y ${bottom.y.toFixed(2)} -> end y ${topY.toFixed(2)} (upper floor at ${floor1.toFixed(2)}) ${Math.abs(topY - floor1) < 0.35 ? 'OK' : 'DID NOT REACH'}`);
  // Jitter: stand still on a slope and on flat ground, measure vertical wobble.
  for (const [nm, x, z] of [['flat', 0, 112], ['slope', 60, -75]] as const) {
    tp(x, z, 0);
    for (let i = 0; i < 40; i++) await frame();
    const ys: number[] = [];
    for (let i = 0; i < 60; i++) { await frame(); ys.push(player.position.y); }
    segLog.push(`standing still (${nm}): vertical wobble ${((Math.max(...ys) - Math.min(...ys)) * 100).toFixed(1)} cm`);
  }
  const falls = samples.filter((s) => s.y < s.ground - 1.0 && !s.inside).length;
  const all = samples.map((s) => s.dt).sort((a, b) => a - b);
  const report = [
    'PROBE REPORT',
    ...segLog,
    `overall: frames ${samples.length}, p50 ${all[Math.floor(all.length / 2)].toFixed(1)}ms, p95 ${all[Math.floor(all.length * 0.95)].toFixed(1)}ms, hitches>50ms ${samples.filter((s) => s.dt > 50).length}`,
    `resolution changes ${game.renderer.resChanges - res0} | cutaway changes ${interiors.cutChanges - cut0} | below-ground frames ${falls} | big camera jumps (>2m/frame) ${samples.filter((s) => s.camJump > 2).length}`,
  ];
  console.log(report.join('\n'));
}
