// Pure chess rules: legal move generation (castling, en passant, promotion), make/unmake, check,
// checkmate/stalemate/draw detection, FEN. Square index = rank * 8 + file (a1 = 0, h8 = 63).
// Pieces: 1 P, 2 N, 3 B, 4 R, 5 Q, 6 K; positive = white, negative = black, 0 = empty.

export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
export type Color = 1 | -1;

export interface Move { from: number; to: number; promo?: number; capture?: number; ep?: boolean; castle?: boolean }

interface Undo { move: Move; captured: number; castling: number; ep: number; half: number; moved: number }

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const WK = 1, WQ = 2, BK = 4, BQ = 8;

const file = (s: number) => s & 7;
const rank = (s: number) => s >> 3;
const sq = (f: number, r: number) => (f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f);

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export class Chess {
  board = new Int8Array(64);
  turn: Color = 1;
  castling = 0;
  ep = -1;
  half = 0;
  full = 1;
  private history: Undo[] = [];
  private seen: string[] = [];

  constructor(fen = START_FEN) { this.load(fen); }

  load(fen: string) {
    const [pos, turn, cast, ep, half, full] = fen.trim().split(/\s+/);
    this.board.fill(0);
    const map: Record<string, number> = { p: P, n: N, b: B, r: R, q: Q, k: K };
    pos.split('/').forEach((row, i) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += +ch;
        else { const v = map[ch.toLowerCase()]; this.board[(7 - i) * 8 + f] = ch === ch.toLowerCase() ? -v : v; f++; }
      }
    });
    this.turn = turn === 'b' ? -1 : 1;
    this.castling = (cast?.includes('K') ? WK : 0) | (cast?.includes('Q') ? WQ : 0) | (cast?.includes('k') ? BK : 0) | (cast?.includes('q') ? BQ : 0);
    this.ep = ep && ep !== '-' ? sq(ep.charCodeAt(0) - 97, +ep[1] - 1) : -1;
    this.half = +(half ?? 0);
    this.full = +(full ?? 1);
    this.history = [];
    this.seen = [this.key()];
  }

  fen(): string {
    const ch = ' PNBRQK';
    const rows: string[] = [];
    for (let r = 7; r >= 0; r--) {
      let row = '', empty = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.board[r * 8 + f];
        if (!p) { empty++; continue; }
        if (empty) { row += empty; empty = 0; }
        row += p > 0 ? ch[p] : ch[-p].toLowerCase();
      }
      rows.push(row + (empty || ''));
    }
    const cast = (this.castling & WK ? 'K' : '') + (this.castling & WQ ? 'Q' : '') + (this.castling & BK ? 'k' : '') + (this.castling & BQ ? 'q' : '') || '-';
    const ep = this.ep >= 0 ? squareName(this.ep) : '-';
    return `${rows.join('/')} ${this.turn === 1 ? 'w' : 'b'} ${cast} ${ep} ${this.half} ${this.full}`;
  }

  /** Position key for repetition detection. */
  key(): string { return `${this.board.join(',')}|${this.turn}|${this.castling}|${this.ep}`; }

  kingSquare(c: Color): number { return this.board.indexOf(K * c); }

  /** Is square `s` attacked by side `by`? */
  attacked(s: number, by: Color): boolean {
    const f = file(s), r = rank(s), b = this.board;
    const pr = r - by; // pawns attack from the rank behind them
    for (const df of [-1, 1]) { const t = sq(f + df, pr); if (t >= 0 && b[t] === P * by) return true; }
    for (const [df, dr] of KNIGHT) { const t = sq(f + df, r + dr); if (t >= 0 && b[t] === N * by) return true; }
    for (const [df, dr] of KING) { const t = sq(f + df, r + dr); if (t >= 0 && b[t] === K * by) return true; }
    const ray = (dirs: number[][], a: number, c: number) => {
      for (const [df, dr] of dirs) {
        for (let i = 1; i < 8; i++) {
          const t = sq(f + df * i, r + dr * i);
          if (t < 0) break;
          const p = b[t];
          if (p) { if (p === a * by || p === c * by) return true; break; }
        }
      }
      return false;
    };
    return ray(DIAG, B, Q) || ray(ORTHO, R, Q);
  }

  inCheck(c: Color = this.turn): boolean { return this.attacked(this.kingSquare(c), -c as Color); }

  private pseudo(): Move[] {
    const out: Move[] = [];
    const b = this.board, us = this.turn;
    for (let s = 0; s < 64; s++) {
      const p = b[s] * us;
      if (p <= 0) continue;
      const f = file(s), r = rank(s);
      const add = (t: number) => {
        if (t < 0) return false;
        const target = b[t] * us;
        if (target > 0) return false;
        out.push({ from: s, to: t, capture: target < 0 ? -target : undefined });
        return target === 0;
      };
      if (p === P) {
        const dir = us, startRank = us === 1 ? 1 : 6, lastRank = us === 1 ? 7 : 0;
        const one = sq(f, r + dir);
        const pushPromo = (m: Move) => { if (rank(m.to) === lastRank) for (const pr of [Q, R, B, N]) out.push({ ...m, promo: pr }); else out.push(m); };
        if (one >= 0 && !b[one]) {
          pushPromo({ from: s, to: one });
          const two = sq(f, r + 2 * dir);
          if (r === startRank && !b[two]) out.push({ from: s, to: two });
        }
        for (const df of [-1, 1]) {
          const t = sq(f + df, r + dir);
          if (t < 0) continue;
          if (b[t] * us < 0) pushPromo({ from: s, to: t, capture: -b[t] * us });
          else if (t === this.ep) out.push({ from: s, to: t, ep: true, capture: P });
        }
      } else if (p === N) for (const [df, dr] of KNIGHT) add(sq(f + df, r + dr));
      else if (p === K) {
        for (const [df, dr] of KING) add(sq(f + df, r + dr));
        const home = us === 1 ? 4 : 60;
        if (s === home && !this.inCheck(us)) {
          const them = -us as Color;
          const kSide = us === 1 ? WK : BK, qSide = us === 1 ? WQ : BQ;
          if (this.castling & kSide && !b[s + 1] && !b[s + 2] && b[s + 3] === R * us && !this.attacked(s + 1, them) && !this.attacked(s + 2, them)) out.push({ from: s, to: s + 2, castle: true });
          if (this.castling & qSide && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === R * us && !this.attacked(s - 1, them) && !this.attacked(s - 2, them)) out.push({ from: s, to: s - 2, castle: true });
        }
      } else {
        const dirs = p === B ? DIAG : p === R ? ORTHO : [...DIAG, ...ORTHO];
        for (const [df, dr] of dirs) for (let i = 1; i < 8; i++) if (!add(sq(f + df * i, r + dr * i))) break;
      }
    }
    return out;
  }

  /** All legal moves for the side to move. */
  moves(): Move[] {
    const us = this.turn;
    return this.pseudo().filter((m) => { this.make(m); const ok = !this.inCheck(us); this.unmake(); return ok; });
  }

  make(m: Move) {
    const b = this.board, us = this.turn;
    const moved = b[m.from];
    let captured = b[m.to];
    this.history.push({ move: m, captured, castling: this.castling, ep: this.ep, half: this.half, moved });
    if (m.ep) { const cs = m.to - 8 * us; captured = b[cs]; b[cs] = 0; this.history[this.history.length - 1].captured = captured; }
    b[m.to] = m.promo ? m.promo * us : moved;
    b[m.from] = 0;
    if (m.castle) {
      if (m.to > m.from) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = 0; } else { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = 0; }
    }
    // Castling rights: king moves, rook moves or rook captured.
    const clear = (s: number) => { if (s === 4) this.castling &= ~(WK | WQ); if (s === 60) this.castling &= ~(BK | BQ); if (s === 0) this.castling &= ~WQ; if (s === 7) this.castling &= ~WK; if (s === 56) this.castling &= ~BQ; if (s === 63) this.castling &= ~BK; };
    clear(m.from); clear(m.to);
    this.ep = Math.abs(moved) === P && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1;
    this.half = Math.abs(moved) === P || captured ? 0 : this.half + 1;
    if (us === -1) this.full++;
    this.turn = -us as Color;
    this.seen.push(this.key());
  }

  unmake() {
    const u = this.history.pop();
    if (!u) return;
    this.seen.pop();
    const b = this.board, m = u.move;
    this.turn = -this.turn as Color;
    const us = this.turn;
    b[m.from] = u.moved;
    if (m.ep) { b[m.to] = 0; b[m.to - 8 * us] = u.captured; } else b[m.to] = u.captured;
    if (m.castle) {
      if (m.to > m.from) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = 0; } else { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = 0; }
    }
    this.castling = u.castling; this.ep = u.ep; this.half = u.half;
    if (us === -1) this.full--;
  }

  /** Game result from the side-to-move's perspective. */
  status(): 'playing' | 'checkmate' | 'stalemate' | 'draw' {
    if (this.moves().length === 0) return this.inCheck() ? 'checkmate' : 'stalemate';
    if (this.half >= 100) return 'draw';
    const k = this.key();
    if (this.seen.filter((x) => x === k).length >= 3) return 'draw';
    const pieces = [...this.board].filter((p) => p && Math.abs(p) !== K).map(Math.abs);
    if (pieces.length === 0 || (pieces.length === 1 && (pieces[0] === N || pieces[0] === B))) return 'draw';
    return 'playing';
  }

  perft(depth: number): number {
    if (depth === 0) return 1;
    let n = 0;
    for (const m of this.moves()) { this.make(m); n += this.perft(depth - 1); this.unmake(); }
    return n;
  }
}

export const squareName = (s: number) => String.fromCharCode(97 + file(s)) + (rank(s) + 1);
