// Live island visits. Host: share a 4-letter code; friends see your island update as you build.
// Guest: the page reloads into visit mode (your own save is untouched), shows the host's island and
// everyone in it. Server: server/index.mjs (npm run server). Rendering: RemotePlayers; UI: NetUi.
import * as THREE from 'three';
import { bus, type VehicleKind } from '../core/EventBus';
import { RemotePlayers, type PeerInfo } from './RemotePlayers';
import { NetUi } from '../ui/NetUi';

export const VISIT_KEY = 'island-tycoon-visit';
const NAME_KEY = 'island-tycoon-name';
const SEND_HZ = 12;

export interface MpHooks {
  /** Local player pose (feet position, heading, speed) and vehicle, if driving. */
  local(): { p: THREE.Vector3; yaw: number; spd: number; v: { kind: VehicleKind; tier: number; q: THREE.Quaternion } | null };
  avatar(): { outfit: string; colors: Record<string, string> };
  island(): { purchased: string[]; rebirths: number };
  /** Visit mode: show the host's buildings. */
  applyIsland(purchased: string[]): void;
  /** A panel opened/closed (pause + free the mouse). */
  modal(open: boolean): void;
}

/** The pose we broadcast: the vehicle's when driving, else the walking character's. */
export function localPose(player: { position: THREE.Vector3; root: THREE.Object3D; horizontalSpeed: number }, v: { kind: VehicleKind; tier: number; position: THREE.Vector3; heading: number; speed: number; quaternion: THREE.Quaternion } | null) {
  return v ? { p: v.position, yaw: v.heading, spd: v.speed, v: { kind: v.kind, tier: v.tier, q: v.quaternion } }
    : { p: player.position, yaw: player.root.rotation.y, spd: player.horizontalSpeed, v: null };
}

/** Where the relay lives: ?server=wss://… overrides; default = same host, port 8787. */
export function serverUrl(): string {
  const q = new URLSearchParams(location.search).get('server');
  if (q && /^wss?:\/\/[\w.:-]+(\/[\w./-]*)?$/.test(q)) return q;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname || 'localhost'}:8787`;
}

export class Multiplayer {
  private ws: WebSocket | null = null;
  private remotes: RemotePlayers;
  readonly ui: NetUi;
  role: 'none' | 'host' | 'guest' = 'none';
  code = '';
  you = '';
  hostName = '';
  private sendT = 0;
  private lastAvatar = '';

  constructor(scene: THREE.Scene, root: HTMLElement, private hooks: MpHooks) {
    this.remotes = new RemotePlayers(scene);
    this.ui = new NetUi(root, {
      host: (name) => this.host(name),
      join: (code, name) => this.visit(code, name),
      leave: () => this.leave(),
      chat: (text) => this.send({ t: 'chat', text }),
      modal: (open) => hooks.modal(open),
      name: () => localStorage.getItem(NAME_KEY) ?? '',
    });
    bus.on('buttonPurchased', () => { if (this.role === 'host') this.send({ t: 'island', island: hooks.island() }); });
  }

  /** Pending visit (set before the reload into visit mode). */
  static pendingVisit(): { code: string; name: string } | null {
    try { const v = JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? 'null'); return v && typeof v.code === 'string' ? v : null; } catch { return null; }
  }

  get visiting() { return Multiplayer.pendingVisit() !== null; }
  get peerCount() { return this.remotes.count; }

  private connect(onOpen: () => void) {
    this.ui.status('Connecting…');
    let ws: WebSocket;
    try { ws = new WebSocket(serverUrl()); } catch { return this.ui.status('Bad server address.', true); }
    this.ws = ws;
    ws.onopen = onOpen;
    ws.onmessage = (e) => { try { this.onMessage(JSON.parse(String(e.data))); } catch { /* ignore junk */ } };
    ws.onerror = () => this.ui.status(`Can't reach the multiplayer server (${serverUrl()}). Start it with "npm run server".`, true);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.remotes.clear();
      if (this.role !== 'none') { this.ui.status('Disconnected from the server.', true); this.role = 'none'; this.ui.render(this.view()); }
    };
  }

  private send(msg: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg)); }

  host(name: string) {
    localStorage.setItem(NAME_KEY, name);
    if (this.ws) return;
    this.connect(() => this.send({ t: 'host', name, avatar: this.hooks.avatar(), island: this.hooks.island() }));
  }

  /** Join a friend's island: reload into visit mode (keeps this island's save untouched). */
  visit(code: string, name: string) {
    localStorage.setItem(NAME_KEY, name);
    sessionStorage.setItem(VISIT_KEY, JSON.stringify({ code: code.toUpperCase().slice(0, 4), name }));
    location.reload();
  }

  /** Called at startup in visit mode. */
  startVisit() {
    const v = Multiplayer.pendingVisit();
    if (!v) return;
    this.connect(() => this.send({ t: 'join', code: v.code, name: v.name, avatar: this.hooks.avatar() }));
  }

  leave() {
    const wasGuest = this.visiting;
    this.ws?.close();
    this.ws = null;
    this.role = 'none';
    this.remotes.clear();
    if (wasGuest) { sessionStorage.removeItem(VISIT_KEY); location.reload(); }
    else this.ui.render(this.view());
  }

  private view() {
    return { role: this.role, code: this.code, hostName: this.hostName, players: this.remotes.list().map((p) => p.name), visiting: this.visiting };
  }

  private onMessage(m: any) {
    switch (m.t) {
      case 'room': {
        this.code = m.code; this.you = m.you;
        this.role = m.host === m.you ? 'host' : 'guest';
        for (const p of m.players as PeerInfo[]) if (p.id !== m.you) this.remotes.add(p);
        this.hostName = (m.players as PeerInfo[]).find((p) => p.id === m.host)?.name ?? '';
        if (this.role === 'guest' && m.island) this.hooks.applyIsland(m.island.purchased);
        this.ui.status(this.role === 'host' ? `Hosting! Friends join with code ${m.code}` : `Visiting ${this.hostName}'s island`);
        bus.emit('toast', { text: this.role === 'host' ? `🌐 Island open — code ${m.code}` : `🌐 Welcome to ${this.hostName}'s island!`, kind: 'unlock' });
        break;
      }
      case 'peer+': this.remotes.add(m); bus.emit('toast', { text: `👋 ${m.name} joined`, kind: 'info' }); break;
      case 'peer-': { const n = this.remotes.list().find((p) => p.id === m.id)?.name; this.remotes.remove(m.id); if (n) bus.emit('toast', { text: `${n} left`, kind: 'info' }); break; }
      case 'state': this.remotes.state(m.id, m.s); return;
      case 'avatar': this.remotes.avatar(m.id, m.avatar); break;
      case 'island': if (this.role === 'guest') this.hooks.applyIsland(m.island.purchased); break;
      case 'chat': this.ui.chat(m.name, m.text, m.id === this.you); return;
      case 'closed': bus.emit('toast', { text: m.msg, kind: 'info' }); setTimeout(() => this.leave(), 1500); break;
      case 'error': this.ui.status(m.msg, true); if (this.visiting) setTimeout(() => this.leave(), 4000); break;
    }
    this.ui.render(this.view());
  }

  update(dt: number) {
    this.remotes.update(dt);
    if (this.role === 'none' || !this.ws) return;
    this.sendT -= dt;
    if (this.sendT > 0) return;
    this.sendT = 1 / SEND_HZ;
    const l = this.hooks.local();
    const s: Record<string, unknown> = { p: [+l.p.x.toFixed(2), +l.p.y.toFixed(2), +l.p.z.toFixed(2)], yaw: +l.yaw.toFixed(3), spd: +l.spd.toFixed(1) };
    if (l.v) s.v = { kind: l.v.kind, tier: l.v.tier, q: [l.v.q.x, l.v.q.y, l.v.q.z, l.v.q.w].map((v) => +v.toFixed(3)) };
    this.send({ t: 'state', s });
    const av = JSON.stringify(this.hooks.avatar());
    if (av !== this.lastAvatar) { if (this.lastAvatar) this.send({ t: 'avatar', avatar: this.hooks.avatar() }); this.lastAvatar = av; }
  }
}
