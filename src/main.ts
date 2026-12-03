import './ui/styles.css';
import { Game } from './core/Game';
import { showTitle } from './ui/TitleScreen';

async function boot() {
  const app = document.getElementById('app')!;
  const ui = document.getElementById('ui')!;
  const tBoot = performance.now();
  const game = await Game.create(app, ui);
  if (import.meta.env.DEV) console.log(`BOOT world built in ${(performance.now() - tBoot).toFixed(0)}ms`);
  game.run();
  (window as any).__game = game; // handy for debugging in the console
  // Debug flags: ?autostart skips the title, ?reveal=1 shows the finished island (not saved),
  // ?shot=px,py,pz,tx,ty,tz fixes the camera for screenshots.
  const q = new URLSearchParams(location.search);
  if (q.get('quality') === 'low') game.renderer.setQuality('low');
  if (import.meta.env.DEV && q.has('perf')) {
    game.perf.on = true;
    const r = game.renderer as any;
    if (q.has('dpr')) { r.renderer.setPixelRatio(Number(q.get('dpr'))); r.resize(); }
    if (q.has('noshadow')) r.renderer.shadowMap.enabled = false;
    if (q.has('nobloom')) r.bloom.enabled = false;
    if (q.has('noao')) { r.ao.enabled = false; r.plain.enabled = true; }
    r.autoScale = false;
    game.scene.traverse((o: any) => {
      if (q.has('nowater') && o.geometry?.boundingSphere?.radius === 6000) o.visible = false;
      if (q.has('nosky') && o.isSky) o.visible = false;
      if (q.has('nofoliage') && o.isInstancedMesh) o.visible = false;
    });
  }
  if (import.meta.env.DEV && q.get('probe') === '1') {
    if (q.has('preload')) await game.preload(() => {});
    game.start(false);
    if (q.get('reveal') === '1') game.revealAll();
    const { runProbe } = await import('./dev/probe');
    await runProbe(game);
    return;
  }
  if (import.meta.env.DEV && q.get('smoke') === '1') {
    game.start(false);
    const { runSmoke } = await import('./dev/smoke');
    await runSmoke(game);
    return;
  }
  if (q.has('autostart') || q.has('reveal')) {
    game.start(false);
    if (q.get('reveal') === '1') game.revealAll();
    const shot = q.get('shot')?.split(',').map(Number);
    if (shot?.length === 6 && shot.every(Number.isFinite)) game.shot(...(shot as [number, number, number, number, number, number]));
    // ?quality=high|low pins the graphics mode (overrides saved settings) — sharp, comparable screenshots.
    const qm = q.get('quality');
    if (qm === 'high' || qm === 'low') game.renderer.setMode(qm);
    if (import.meta.env.DEV && q.has('menu')) game.dev.menu?.toggle(true);
    // ?gifts: 22 minutes played today, rewards panel open (screenshots of the gift UI).
    if (import.meta.env.DEV && q.has('musiccheck')) (await import('./dev/musicCheck')).musicCheck();
    if (import.meta.env.DEV && q.has('enter')) {
      // ?enter=mansion: stand just inside that building's front door (its interior instance).
      const d = game.dev.portals.doors(q.get('enter')!, true)[0];
      if (d) game.dev.player.teleport(d.pos.clone().addScaledVector(d.out, -2.4).setY(d.pos.y + 0.3));
      if (d) { game.dev.player.face(Math.atan2(-d.out.x, -d.out.z)); game.dev.cam.snap(game.dev.player.position, Math.atan2(-d.out.x, -d.out.z)); }
    }
    if (import.meta.env.DEV && q.has('gifts')) { game.meta.daily.seconds = 1320; game.meta.toggleRewards(); }
    if (import.meta.env.DEV && q.has('showroom')) (await import('./dev/showroom')).showroom(game);
    // ?mpjoin=CODE: join a multiplayer island (dev testing with scripts/mpbot.mjs); logs MPSEEN when others appear.
    if (import.meta.env.DEV && q.get('mpjoin')) {
      const { Multiplayer, VISIT_KEY } = await import('./net/Multiplayer');
      if (!Multiplayer.pendingVisit()) { sessionStorage.setItem(VISIT_KEY, JSON.stringify({ code: q.get('mpjoin'), name: 'Tester' })); location.reload(); return; }
      let seen = 0;
      const tick = () => { if (game.mp.peerCount > 0 && ++seen > 8) console.log(`MPSEEN ${game.mp.peerCount} peer(s), visiting ${game.mp.hostName}`); else setTimeout(tick, 500); };
      tick();
    }
    if (import.meta.env.DEV && q.has('climb')) (await import('./dev/showroom')).climbTest(game);
    if (import.meta.env.DEV && q.has('outfits')) (await import('./dev/showroom')).outfitLineup(game);
    if (import.meta.env.DEV && q.get('drive')) (await import('./dev/showroom')).drive(game, q.get('drive')!);
    // ?play=fishing|bartending|... drops straight into a mini-game (stations appear once furnished).
    const play = q.get('play');
    if (import.meta.env.DEV && play) {
      const dev = game.dev;
      for (let i = 0; i < 200 && !dev.minigames.active; i++) {
        const s = dev.minigames.findStation(play);
        if (s) { dev.player.teleport(s.position); dev.minigames.start(s); break; }
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    // ?at=x,y,z[,yawDeg] teleports the player (e.g. inside a building) and aims the camera.
    const at = q.get('at')?.split(',').map(Number);
    if (import.meta.env.DEV && at && at.length >= 3 && at.every(Number.isFinite)) {
      const { THREE_Vector3 } = await import('./dev/vec');
      game.dev.player.teleport(new THREE_Vector3(at[0], at[1], at[2]));
      if (at[3] !== undefined) game.dev.cam.yaw = (at[3] * Math.PI) / 180;
    }
    return;
  }
  // Loading screen while the GPU does its first-time work (otherwise the first minutes stutter).
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.innerHTML = '<div class="panel"><b>Preparing your island…</b><div class="mg-bar"><div></div></div><small></small></div>';
  ui.appendChild(loading);
  await game.preload((text, p) => {
    (loading.querySelector('small') as HTMLElement).textContent = text;
    (loading.querySelector('.mg-bar div') as HTMLElement).style.width = `${Math.round(p * 100)}%`;
  });
  loading.remove();
  const { reset } = await showTitle(ui, game.save.load() !== null);
  game.start(reset);
}

boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;inset:20px;color:#fff;white-space:pre-wrap">Failed to start: ${String(err?.message ?? err)}</pre>`);
});
