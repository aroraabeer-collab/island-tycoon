// Dev tool: a scripted "friend" for multiplayer testing. Hosts an island on the local server, prints
// the room code, walks in circles near the spawn in a gold suit and chats.
//   node scripts/mpbot.mjs [seconds] [ws://localhost:8787]
import WebSocket from 'ws';

const secs = Number(process.argv[2] ?? 60);
const ws = new WebSocket(process.argv[3] ?? 'ws://localhost:8787');
let t = 0, timer;
ws.on('open', () => ws.send(JSON.stringify({
  t: 'host', name: 'IslandBot', avatar: { outfit: 'gold', colors: {} },
  island: { purchased: ['s_dropper', 's_solar', 's_shack', 's_path', 's_cart', 's_huts', 's_bank'] },
})));
ws.on('message', (raw) => {
  const m = JSON.parse(String(raw));
  if (m.t === 'room') {
    console.log(`MPBOT code ${m.code}`);
    timer = setInterval(() => {
      t += 0.08;
      const a = t * 0.6;
      ws.send(JSON.stringify({ t: 'state', s: { p: [Math.cos(a) * 4, 1.9, 112 + Math.sin(a) * 4], yaw: -a, spd: 2.4 } }));
    }, 80);
    setTimeout(() => ws.send(JSON.stringify({ t: 'chat', text: 'Welcome to my island! 🌴' })), 6000);
  } else console.log('MPBOT got', m.t, m.name ?? m.text ?? '');
});
setTimeout(() => { clearInterval(timer); ws.close(); process.exit(0); }, secs * 1000);
