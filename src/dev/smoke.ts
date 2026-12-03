// Dev-only end-to-end smoke test (?smoke=1): buys every pad by walking onto it, then drives,
// sails and flies each vehicle using synthetic key presses. Results are shown on screen.
import * as THREE from 'three';
import type { Game } from '../core/Game';
import { BUTTON_BY_ID, BUTTONS } from '../tycoon/progression';
import { terrainHeight } from '../world/heights';
import { FLOOR } from '../world/props/lighthouse';
import { VEHICLE_MODELS } from '../world/models/vehicles';
import { CIRCUIT, START_INDEX } from '../world/circuit';
import { SPORTS } from '../world/heights';

/** Wait a number of *rendered frames* (~ms at 60fps) so the game loop actually runs. */
const wait = (ms: number) => new Promise<void>((resolve) => {
  let n = Math.max(1, Math.round(ms / 16.7));
  const f = () => (--n <= 0 ? resolve() : requestAnimationFrame(f));
  requestAnimationFrame(f);
});
const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
async function press(code: string, ms = 80) { key(code, true); await wait(ms); key(code, false); }

export async function runSmoke(game: Game) {
  const out: string[] = [];
  const log = (ok: boolean, msg: string) => { out.push(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); console.log(`smoke step: ${ok ? 'PASS' : 'FAIL'} ${msg}`); };
  const { player, vehicles, tycoon, money, menu, isPaused, minigames, meta, portals, race } = game.dev;
  try {
    // 0. Settings menu: Esc opens + pauses, Esc closes.
    key('Escape', true); key('Escape', false);
    await wait(400);
    log(!!menu?.open && isPaused(), 'Esc opens the settings menu and pauses');
    key('Escape', true); key('Escape', false);
    await wait(100);
    log(!menu?.open && !isPaused(), 'Esc closes the menu and resumes');
    log(!game.applyCheat('notacode').ok, 'unknown cheat code is rejected');
    money.money = 0;
    const cheat = game.applyCheat('money bags');
    log(cheat.ok && money.infinite, `cheat MONEYBAGS enables infinite money (${cheat.message})`);
    // 1. Buy everything by standing on pads.
    for (let guard = 0; guard < 80 && tycoon.state.purchased.size < BUTTONS.length; guard++) {
      const id = [...tycoon.state.available][0];
      if (!id) break;
      const [x, z] = BUTTON_BY_ID.get(id)!.pad;
      player.teleport(new THREE.Vector3(x, terrainHeight(x, z), z));
      await wait(450);
    }
    log(tycoon.state.purchased.size === BUTTONS.length, `bought ${tycoon.state.purchased.size}/${BUTTONS.length} pads by walking onto them`);
    const before = money.money;
    log(money.spend(1e12) && money.money === before, 'infinite money: purchases never reduce the wallet');
    log(money.autoDeposit && money.multiplier === 1.5, `bank manager + x1.5 multiplier active (income ${money.incomePerSec.toFixed(0)}/s)`);

    // 2. Each vehicle: enter, drive, check movement, exit.
    for (const v of vehicles.all) {
      log(v.tier === VEHICLE_MODELS[v.kind].length - 1, `${v.kind} upgraded to its top tier (${v.tier})`);
      v.respawn();
      await wait(300);
      const p = v.position.clone();
      player.teleport(p.clone().add(new THREE.Vector3(1.5, 0, 0)).setY(Math.max(terrainHeight(p.x + 1.5, p.z), p.y)));
      await wait(300);
      await press('KeyE');
      await wait(200);
      log(vehicles.active === v, `entered ${v.kind}`);
      const start = v.position.clone();
      // The helicopter's rotor spools up for ~2 s before it can lift off, then it tilts to fly.
      if (v.kind === 'air') { key('Space', true); await wait(4000); key('Space', false); }
      key('KeyW', true);
      await wait(v.kind === 'air' ? 4500 : 3000);
      key('KeyW', false);
      const moved = Math.hypot(v.position.x - start.x, v.position.z - start.z);
      const extra = v.kind === 'air' ? `, climbed ${(v.position.y - start.y).toFixed(1)}m` : v.kind === 'boat' ? `, y=${v.position.y.toFixed(2)}` : '';
      log(moved > 15, `${v.kind} moved ${moved.toFixed(1)}m in ${v.kind === 'air' ? 4.5 : 3}s${extra}`);
      if (v.kind === 'air') log(v.position.y - start.y > 5, 'aircraft gained altitude');
      if (v.kind === 'boat') log(Math.abs(v.position.y) < 2, 'boat floats at the waterline');
      // Handbrake / hover until slow enough to exit.
      key('Space', v.kind === 'car');
      for (let i = 0; i < 12 && v.speed > 3; i++) await wait(500);
      key('Space', false);
      await press('KeyE');
      await wait(200);
      log(vehicles.active === null, `exited ${v.kind}`);
    }
    // 2b. Airport planes: board, line up on runway 36 (T), full-throttle takeoff, rotate, climb.
    for (const pl of vehicles.planes) {
      const name = pl.tier === 1 ? 'private jet' : 'light aircraft';
      log(pl.unlocked, `${name} parked on the apron`);
      if (!pl.unlocked) continue;
      player.teleport(pl.exitPoint());
      await wait(300);
      await press('KeyE');
      await wait(200);
      log(vehicles.active === pl, `boarded the ${name}`);
      await press('KeyT');
      await wait(300);
      const start = pl.position.clone();
      key('KeyW', true);
      for (let i = 0; i < 80 && pl.speed < (pl.tier ? 26 : 28); i++) await wait(200);
      const roll = Math.hypot(pl.position.x - start.x, pl.position.z - start.z);
      key('Space', true); await wait(3500); key('Space', false); key('KeyW', false);
      const climbed = pl.position.y - start.y;
      log(climbed > 8 && roll < 200, `${name} took off: ${roll.toFixed(0)} m roll to rotation, climbed ${climbed.toFixed(1)} m (${pl.status})`);
      await press('KeyR');
      await wait(400);
      await press('KeyE');
      await wait(200);
      log(vehicles.active === null, `left the ${name}`);
    }
    // 2c. Street circuit: stop the supercar on the grid → five red lights → GO, then drive off.
    {
      const car = vehicles.car, g = CIRCUIT[START_INDEX - 9];
      car.body!.setTranslation({ x: g.x, y: SPORTS.height + g.h + 1.2, z: g.z }, true);
      car.body!.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(g.dirX, g.dirZ)), true);
      car.body!.setLinvel({ x: 0, y: 0, z: 0 }, true);
      await wait(600);
      player.teleport(car.position.clone().add(new THREE.Vector3(0, 0, 2)));
      await wait(300);
      await press('KeyE');
      let lights = false;
      for (let i = 0; i < 60 && !(race.status ?? '').includes('LAP'); i++) { await wait(100); if ((race.status ?? '').includes('lights')) lights = true; }
      log(lights && (race.status ?? '').includes('LAP 1/2'), `race start: lights, then GO (${race.status})`);
      const start = car.position.clone();
      key('KeyW', true); await wait(3000); key('KeyW', false);
      log(car.position.distanceTo(start) > 25, `raced off the grid (${car.position.distanceTo(start).toFixed(0)} m)`);
      key('Space', true);
      for (let i = 0; i < 12 && car.speed > 3; i++) await wait(500);
      key('Space', false);
      await press('KeyE');
      await wait(300);
      log(!(race.status ?? '').includes('LAP'), 'leaving the car abandons the race');
    }
    // 3. Fishing: walk to the pier station, cast, hook, reel like a player would.
    const station = minigames.nearest(new THREE.Vector3(151, 1.05, 34)) ?? null;
    log(!!station, `fishing station at the pier ${station ? 'found' : 'missing'}`);
    if (station) {
      money.infinite = false;
      const seen: string[] = [];
      for (let tries = 0; tries < 4 && !minigames.active; tries++) {
        player.teleport(station.position);
        await wait(500);
        seen.push(`${minigames.prompt ?? 'no prompt'} @${player.position.toArray().map((v: number) => v.toFixed(1)).join(',')}`);
        await press('KeyE');
        await wait(300);
      }
      const game = minigames.active as any;
      log(!!game && game.title === 'Fishing', `E starts the fishing mini-game (${seen.join(' | ')})`);
      const before = money.totalEarned;
      let landed = false;
      const phases: string[] = [];
      for (let attempt = 0; attempt < 5 && game && !landed; attempt++) {
        while (game.phase !== 'ready') await wait(100);
        key('Space', true); await wait(1050); key('Space', false);
        for (let i = 0; i < 200 && game.phase !== 'bite'; i++) await wait(60);
        await press('Space', 50);
        for (let i = 0; i < 2000 && game.phase === 'reeling'; i++) {
          key('Space', game.reel.tension < 0.55);
          await wait(17);
        }
        key('Space', false);
        landed = game.phase === 'result';
        phases.push(game.phase);
      }
      log(landed, `landed a fish (${game?.species?.name ?? '?'}; attempt phases: ${phases.join(',')})`);
      log(money.totalEarned > before, `catch paid out (+${Math.round(money.totalEarned - before)})`);
      await press('KeyX');
      await wait(200);
      log(!minigames.active, 'X leaves the mini-game');
    }
    // 4. Chess: start at the library table, pick Easy, play e2-e4 and wait for the worker AI's reply.
    const chessStation = minigames.findStation('chess');
    log(!!chessStation, 'chess station in the mansion library');
    if (chessStation) {
      minigames.start(chessStation);
      await wait(300);
      const chess = minigames.active as any;
      (document.querySelector('[data-l="1"]') as HTMLButtonElement)?.click();
      await wait(100);
      const e4 = chess.chess.moves().find((m: any) => m.from === 12 && m.to === 28);
      chess.play(e4);
      for (let i = 0; i < 300 && chess.state !== 'player'; i++) await wait(50);
      log(chess.state === 'player' && chess.chess.turn === 1, `AI replied (fen ${chess.chess.fen().split(' ')[0]})`);
      await press('KeyX');
      await wait(200);
      log(!minigames.active, 'left chess');
    }
    // 5. Pool: break, let the balls settle, rules resolve; if the AI gets the table, let it shoot.
    const poolStation = minigames.findStation('pool8');
    log(!!poolStation, 'pool table station');
    if (poolStation) {
      minigames.start(poolStation);
      await wait(300);
      const pool = minigames.active as any;
      pool.shoot(0, 0.95);
      for (let i = 0; i < 900 && pool.phase === 'rolling'; i++) await wait(50);
      log(pool.phase !== 'rolling', `break settled (${pool.state.message}; potted ${pool.ev.pocketed.join(',') || 'none'})`);
      if (pool.phase === 'ai') {
        for (let i = 0; i < 400 && pool.phase === 'ai'; i++) await wait(50);
        for (let i = 0; i < 900 && pool.phase === 'rolling'; i++) await wait(50);
        log(pool.phase === 'aim' || pool.phase === 'ai' || pool.phase === 'over', `AI took its shot (${pool.state.message})`);
      }
      await press('KeyX');
      await wait(200);
      log(!minigames.active, 'left pool');
    }
    // 6. Table tennis: serve and check the rally plays out (AI return or a point scored).
    const ttStation = minigames.findStation('tabletennis');
    log(!!ttStation, 'table tennis station');
    if (ttStation) {
      minigames.start(ttStation);
      await wait(300);
      const tt = minigames.active as any;
      await press('Space');
      let aiReturned = false;
      for (let i = 0; i < 240; i++) { await wait(50); if (tt.rally.lastHitter === 1) aiReturned = true; if (tt.match.score[0] + tt.match.score[1] > 0) break; }
      log(aiReturned || tt.match.score[0] + tt.match.score[1] > 0, `rally played (AI returned: ${aiReturned}, score ${tt.match.score.join('-')})`);
      await press('KeyX');
      await wait(200);
      log(!minigames.active, 'left table tennis');
    }
    // 7. Football: walk onto the station (the bridge + stadium were bought above), dribble at goal, shoot.
    const fbStation = minigames.findStation('football');
    log(!!fbStation, 'football station in the stadium');
    if (fbStation) {
      player.teleport(fbStation.position);
      await wait(300);
      await press('KeyE');
      await wait(300);
      const fb = minigames.active as any;
      log(!!fb && fb.title === '1v1 Football', 'E at the touchline starts 1v1 football');
      if (fb) {
        const clock0 = fb.sim.match.clock;
        key('KeyD', true); key('ShiftLeft', true);
        let touched = false;
        for (let i = 0; i < 160 && !touched; i++) { await wait(50); if (fb.sim.match.phase === 'play') touched = true; }
        key('Space', true); await wait(400); key('Space', false);
        await wait(1500);
        key('KeyD', false); key('ShiftLeft', false);
        const ball = fb.sim.ball;
        log(touched && fb.sim.match.clock < clock0 && Number.isFinite(ball.x), `kick-off taken, clock running (${fb.sim.match.clock.toFixed(0)}s), ball at x ${ball.x.toFixed(1)}`);
        await press('KeyX');
        await wait(200);
        log(!minigames.active, 'left football');
      }
    }
    // 7b. Mansion wardrobe: change into the hoodie and keep it.
    const wr = minigames.findStation('wardrobe');
    log(!!wr, 'wardrobe in the mansion master suite');
    if (wr) {
      minigames.start(wr);
      await wait(400);
      (document.querySelector('[data-st="Sporty"]') as HTMLButtonElement | null)?.click();
      await wait(100);
      (document.querySelector('[data-o="hoodie"]') as HTMLButtonElement | null)?.click();
      await wait(100);
      (document.querySelector('[data-slot="top"][data-hex="#2e9e5b"]') as HTMLButtonElement | null)?.click();
      (document.querySelector('[data-wear]') as HTMLButtonElement | null)?.click();
      await wait(600);
      log(!minigames.active && meta.avatar.outfit === 'hoodie' && meta.avatar.colors.top === '#2e9e5b', `wore the green hoodie (${JSON.stringify(meta.avatar)})`);
    }
    // 7b2. Instanced interiors: leave the mansion by its front door (E), come back in, then redecorate.
    {
      log(portals.current?.id === 'mansion', `standing in the mansion's interior instance (${portals.current?.id ?? 'none'})`);
      const din = portals.doors('mansion', true)[0], dout = portals.doors('mansion', false)[0];
      if (din && dout) {
        player.teleport(din.pos.clone().addScaledVector(din.out, -1.4).setY(din.pos.y + 0.3));
        await wait(400);
        await press('KeyE');
        await wait(2000);
        const near = Math.hypot(player.position.x - dout.pos.x, player.position.z - dout.pos.z);
        log(!portals.current && vehicles.car.group.visible && near < 4, `E at the inside of the front door: back outside on the steps (${near.toFixed(1)} m from the door)`);
        player.teleport(dout.pos.clone().addScaledVector(dout.out, 1.5).setY(dout.pos.y + 0.3));
        await wait(400);
        await press('KeyE');
        await wait(2000);
        log(portals.current?.id === 'mansion' && !vehicles.car.group.visible, 'E at the front door: loading card, then inside the mansion (outside world hidden)');
      }
      const ds = minigames.findStation('decorate');
      log(!!ds, 'decorating kiosk in the mansion lounge');
      if (ds) {
        minigames.start(ds);
        await wait(400);
        for (const [k, v] of [['walls', 'sage'], ['floor', 'walnut'], ['lights', 'party'], ['exterior', 'coral']]) {
          (document.querySelector(`[data-k="${k}"][data-v="${v}"]`) as HTMLButtonElement | null)?.click();
          await wait(80);
        }
        (document.querySelector('[data-save]') as HTMLButtonElement | null)?.click();
        await wait(600);
        log(!minigames.active && meta.decor.walls === 'sage' && meta.decor.floor === 'walnut' && meta.decor.exterior === 'coral', `redecorated the mansion (${JSON.stringify(meta.decor)})`);
      }
    }
    // 7c. Lighthouse: walk up the spiral stairs to the gallery (steering along the spiral), then the spyglass.
    {
      const { cam } = game.dev;
      const cx = 96, cz = -70, base = terrainHeight(cx, cz);
      player.teleport(new THREE.Vector3(cx + Math.sin(0.35) * 1.2, base + 0.8, cz + Math.cos(0.35) * 1.2));
      await wait(300);
      key('KeyW', true);
      let top = 0;
      for (let i = 0; i < 1500 && player.position.y < base + FLOOR - 0.3; i++) {
        const dx = player.position.x - cx, dz = player.position.z - cz, a = Math.atan2(dx, dz), r = Math.hypot(dx, dz);
        const k = (r - 1.2) * 0.9; // pull back toward the middle of the steps
        const fx = Math.cos(a) - k * Math.sin(a), fz = -Math.sin(a) - k * Math.cos(a);
        cam.yaw = Math.atan2(-fx, -fz);
        top = Math.max(top, player.position.y - base);
        await wait(16);
      }
      key('KeyW', false);
      top = Math.max(top, player.position.y - base);
      log(top >= FLOOR - 0.4, `climbed the lighthouse spiral stairs (${top.toFixed(1)} m of ${FLOOR.toFixed(1)} m)`);
      const spy = minigames.findStation('spyglass');
      if (spy) {
        minigames.start(spy);
        for (let i = 0; i < 60 && !/spotted|rest/.test(document.querySelector('.mg-status')?.textContent ?? ''); i++) await wait(100);
        const msg = document.querySelector('.mg-status')?.textContent ?? '';
        log(/spotted|rest/.test(msg), `spyglass: ${msg.slice(0, 60)}`);
        await press('KeyX');
        await wait(200);
      } else log(false, 'spyglass station on the lighthouse gallery');
    }
    // 8. Daily gifts + boosts + rebirth eligibility (the island is complete by now).
    money.infinite = false;
    meta.daily.seconds = 11 * 60;
    await press('KeyG');
    await wait(300);
    log(isPaused() && !!document.querySelector('.gift-list'), 'G opens the daily gifts panel (game paused)');
    const cash0 = money.money;
    (document.querySelector('[data-claim="0"]') as HTMLButtonElement | null)?.click();
    await wait(200);
    log(money.money > cash0, `claimed the 2-minute gift (+${Math.round(money.money - cash0)})`);
    const inc = money.incomePerSec;
    (document.querySelector('[data-claim="2"]') as HTMLButtonElement | null)?.click();
    await wait(200);
    log(money.boostMult === 2 && money.incomePerSec > inc * 1.9, `10-minute gift: 2x income boost (${money.boostSeconds.toFixed(0)}s left)`);
    key('Escape', true); key('Escape', false);
    await wait(300);
    log(!isPaused() && !document.querySelector('.gift-list') && !menu?.open, 'Esc closes the gifts panel (and not into the pause menu)');
    const reb = document.querySelector('.meta-btn.rebirth') as HTMLElement | null;
    log(!!reb && reb.style.display !== 'none', 'Rebirth unlocks once the Golden Statue is built');
  } catch (e) {
    log(false, `exception: ${String(e)}`);
  }
  const pre = document.createElement('pre');
  pre.id = 'smoke';
  pre.style.cssText = 'position:fixed;left:20px;top:110px;z-index:9;background:rgba(0,0,0,.75);color:#7dffa0;padding:14px;font:15px/1.5 monospace';
  pre.textContent = out.join('\n');
  document.body.appendChild(pre);
  console.log('SMOKE RESULT\n' + out.join('\n'));
}
