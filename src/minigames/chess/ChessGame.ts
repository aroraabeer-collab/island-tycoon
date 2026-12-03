// Chess against the AI on the real (Poly Haven) chess set: click a piece, click a highlighted square.
// Rules: ./engine.ts (perft-verified). AI: ./ai.ts in a Web Worker.
import * as THREE from 'three';
import type { MiniGame, MiniGameCtx } from '../MiniGame';
import { Chess, P, Q, type Move } from './engine';
import type { Level } from './ai';
import { assets } from '../../assets/AssetLoader';

const STEP = 0.058, ORIGIN = -0.203, TABLE = 0.55;
const sqLocal = (s: number) => new THREE.Vector3(ORIGIN + (s & 7) * STEP, 0, ORIGIN + (s >> 3) * STEP);
const REWARD = { 1: 300, 2: 900, 3: 2400 };

export class ChessGame implements MiniGame {
  readonly title = 'Chess';
  readonly help = 'You play white · click a piece, then a highlighted square';
  private ctx!: MiniGameCtx;
  private chess = new Chess();
  private board = new THREE.Group();
  private pieces = new Map<number, THREE.Object3D>();
  private protoQueen: Record<number, THREE.Object3D> = {};
  private marks = new THREE.Group();
  private selected = -1;
  private level: Level = 2;
  private state: 'choose' | 'player' | 'ai' | 'over' = 'choose';
  private worker: Worker | null = null;
  private anims: { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; arc: number }[] = [];
  private ui!: HTMLElement;
  private hidden: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private center = new THREE.Vector3();
  private onClick = (e: PointerEvent) => this.click(e);

  start(ctx: MiniGameCtx) {
    this.ctx = ctx;
    const s = ctx.station;
    const anchor = s.anchor ?? s.position;
    this.center.copy(anchor).setY(anchor.y + TABLE);
    // Hide the decorative chess set on the table; we play on our own interactive copy.
    ctx.scene.traverse((o) => { if (o.userData.furnId === 'chess_set' && o.getWorldPosition(new THREE.Vector3()).distanceTo(this.center) < 0.6 && o.visible) { o.visible = false; this.hidden.push(o); } });
    ctx.player.root.visible = false;

    this.board.position.copy(this.center);
    // White faces the player (white's back rank is the model's -z side).
    this.board.rotation.y = s.facing;
    this.board.add(this.marks);
    ctx.scene.add(this.board);
    assets.model('chess_set').then((set) => {
      const nodes = [...set.children];
      for (const n of nodes) {
        if (!n.name.startsWith('piece_')) { this.board.add(n); continue; }
        const f = Math.round((n.position.x - ORIGIN) / STEP), r = Math.round((n.position.z - ORIGIN) / STEP);
        this.board.add(n);
        this.pieces.set(r * 8 + f, n);
        if (n.name.includes('queen')) this.protoQueen[n.name.includes('white') ? 1 : -1] = n;
      }
    });

    this.ui = document.createElement('div');
    this.ui.className = 'mg-panel panel chess';
    this.ui.innerHTML = `<div class="mg-status">Choose your opponent</div>
      <div class="bar-actions levels"><button data-l="1">Easy</button><button data-l="2">Medium</button><button data-l="3">Hard</button></div>`;
    ctx.ui.appendChild(this.ui);
    this.ui.querySelectorAll<HTMLButtonElement>('[data-l]').forEach((b) => b.addEventListener('click', () => {
      this.level = +b.dataset.l! as Level;
      this.ui.querySelector('.levels')!.remove();
      this.state = 'player';
      this.status('Your move (white)');
    }));
    window.addEventListener('pointerdown', this.onClick);
  }

  private status(text: string) { (this.ui.querySelector('.mg-status') as HTMLElement).textContent = text; }

  private click(e: PointerEvent) {
    if (this.state !== 'player' || (e.target as HTMLElement).tagName !== 'CANVAS') return;
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.ctx.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(this.center.y + 0.02)), hit)) return;
    const local = this.board.worldToLocal(hit);
    const f = Math.round((local.x - ORIGIN) / STEP), r = Math.round((local.z - ORIGIN) / STEP);
    if (f < 0 || f > 7 || r < 0 || r > 7) return;
    const s = r * 8 + f;
    const legal = this.chess.moves();
    if (this.selected >= 0) {
      const m = legal.find((x) => x.from === this.selected && x.to === s && (!x.promo || x.promo === Q));
      if (m) { this.play(m); return; }
    }
    this.selected = this.chess.board[s] > 0 ? s : -1;
    this.showMarks(legal.filter((x) => x.from === this.selected));
  }

  private showMarks(moves: Move[]) {
    this.marks.clear();
    const mat = new THREE.MeshBasicMaterial({ color: 0x7dffa0, transparent: true, opacity: 0.55, depthWrite: false });
    const add = (s: number, r: number) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2), mat);
      m.position.copy(sqLocal(s)).setY(0.0225);
      this.marks.add(m);
    };
    if (this.selected >= 0) add(this.selected, 0.026);
    for (const m of moves) add(m.to, m.capture ? 0.024 : 0.011);
  }

  /** Apply a move to the engine and animate the 3D pieces. */
  private play(m: Move) {
    const color = this.chess.turn;
    this.chess.make(m);
    this.selected = -1;
    this.marks.clear();
    const capSq = m.ep ? m.to - 8 * color : m.to;
    const victim = this.pieces.get(capSq);
    if (m.capture && victim) {
      this.pieces.delete(capSq);
      const side = this.board.children.filter((c) => c.userData.captured === -color).length;
      victim.userData.captured = -color;
      this.animate(victim, new THREE.Vector3((color === 1 ? -1 : 1) * (0.3 + (side % 2) * 0.05), victim.position.y, -0.18 + Math.floor(side / 2) * 0.05), 0.08);
    }
    const mover = this.pieces.get(m.from)!;
    this.pieces.delete(m.from);
    this.pieces.set(m.to, mover);
    this.animate(mover, sqLocal(m.to).setY(mover.position.y), mover.name.includes('knight') ? 0.06 : 0.025);
    if (m.castle) {
      const [rf, rt] = m.to > m.from ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1];
      const rook = this.pieces.get(rf)!;
      this.pieces.delete(rf);
      this.pieces.set(rt, rook);
      this.animate(rook, sqLocal(rt).setY(rook.position.y), 0.03);
    }
    if (m.promo) {
      const proto = this.protoQueen[color];
      if (proto) {
        const q = proto.clone();
        q.position.copy(sqLocal(m.to)).setY(proto.position.y);
        this.board.add(q);
        mover.visible = false;
        this.pieces.set(m.to, q);
      }
    }
    void P;
    this.afterMove();
  }

  private animate(obj: THREE.Object3D, to: THREE.Vector3, arc: number) {
    this.anims.push({ obj, from: obj.position.clone(), to, t: 0, arc });
  }

  private afterMove() {
    const st = this.chess.status();
    if (st !== 'playing') return this.gameOver(st);
    if (this.chess.turn === -1) {
      this.state = 'ai';
      this.status(this.chess.inCheck() ? 'Check! AI is thinking…' : 'AI is thinking…');
      this.worker ??= new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<Move | null>) => {
        if (this.state !== 'ai' || !e.data) return;
        setTimeout(() => this.play(e.data!), 250);
      };
      this.worker.postMessage({ fen: this.chess.fen(), level: this.level });
    } else {
      this.state = 'player';
      this.status(this.chess.inCheck() ? 'Check! Your move' : 'Your move (white)');
    }
  }

  private gameOver(st: 'checkmate' | 'stalemate' | 'draw') {
    this.state = 'over';
    const humanWon = st === 'checkmate' && this.chess.turn === -1;
    const lost = st === 'checkmate' && this.chess.turn === 1;
    this.status(humanWon ? 'Checkmate — you win!' : lost ? 'Checkmate — the AI wins' : st === 'stalemate' ? 'Stalemate — draw' : 'Draw');
    if (humanWon) this.ctx.particles.confetti(this.center.clone().setY(this.center.y + 0.3), 120);
    const m = this.ctx.money;
    const base = REWARD[this.level] * (1 + (m.baseIncome * m.multiplier) / 300);
    const wins = (this.ctx.record(`chess:wins:${this.level}`) ?? 0) + (humanWon ? 1 : 0);
    setTimeout(() => this.ctx.finish({
      reward: humanWon ? base : lost ? 0 : base * 0.25,
      title: humanWon ? `Chess win (${['', 'Easy', 'Medium', 'Hard'][this.level]})` : lost ? 'Chess: you lost' : 'Chess draw',
      score: wins, recordKey: humanWon ? `chess:wins:${this.level}` : undefined,
    }), 2500);
  }

  update(dt: number) {
    for (const a of [...this.anims]) {
      a.t = Math.min(1, a.t + dt * 2.6);
      const k = a.t < 0.5 ? 2 * a.t * a.t : 1 - Math.pow(-2 * a.t + 2, 2) / 2;
      a.obj.position.lerpVectors(a.from, a.to, k);
      a.obj.position.y += Math.sin(a.t * Math.PI) * a.arc;
      if (a.t >= 1) this.anims.splice(this.anims.indexOf(a), 1);
    }
    // Camera: seated behind white, looking down at the board.
    const s = this.ctx.station;
    const back = new THREE.Vector3(-Math.sin(s.facing), 0, -Math.cos(s.facing));
    this.ctx.camera.position.copy(this.center).addScaledVector(back, 0.46).add(new THREE.Vector3(0, 0.55, 0));
    this.ctx.camera.lookAt(this.center.clone().addScaledVector(back, -0.03));
  }

  dispose() {
    window.removeEventListener('pointerdown', this.onClick);
    this.worker?.terminate();
    this.ctx.scene.remove(this.board);
    this.hidden.forEach((o) => { o.visible = true; });
    this.ctx.player.root.visible = true;
    this.ui.remove();
  }
}
