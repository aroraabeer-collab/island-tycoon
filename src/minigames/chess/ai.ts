// Chess AI: negamax alpha-beta with MVV-LVA ordering, piece-square tables and (on hard) quiescence.
import { Chess, P, N, B, R, Q, K, type Move } from './engine';

const VALUE = [0, 100, 320, 330, 500, 900, 20000];

// Piece-square tables from white's point of view, a1..h8 order (rank 1 first).
const PST: Record<number, number[]> = {
  [P]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, -20, -20, 10, 10, 5, 5, -5, -10, 0, 0, -10, -5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, 5, 10, 25, 25, 10, 5, 5, 10, 10, 20, 30, 30, 20, 10, 10, 50, 50, 50, 50, 50, 50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 0],
  [N]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 5, 5, 0, -20, -40, -30, 5, 10, 15, 15, 10, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 10, 15, 15, 10, 0, -30, -40, -20, 0, 0, 0, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [B]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 5, 0, 0, 0, 0, 5, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [R]: [0, 0, 0, 5, 5, 0, 0, 0, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 5, 10, 10, 10, 10, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [Q]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 5, 0, 0, 0, 0, -10, -10, 5, 5, 5, 5, 5, 0, -10, 0, 0, 5, 5, 5, 5, 0, -5, -5, 0, 5, 5, 5, 5, 0, -5, -10, 0, 5, 5, 5, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [K]: [20, 30, 10, 0, 0, 10, 30, 20, 20, 20, 0, 0, 0, 0, 20, 20, -10, -20, -20, -20, -20, -20, -20, -10, -20, -30, -30, -40, -40, -30, -30, -20, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30],
};

/** Static evaluation from the side-to-move's perspective (centipawns). */
export function evaluate(c: Chess): number {
  let score = 0;
  for (let s = 0; s < 64; s++) {
    const p = c.board[s];
    if (!p) continue;
    const t = Math.abs(p);
    const idx = p > 0 ? s : (7 - (s >> 3)) * 8 + (s & 7); // mirror for black
    const v = VALUE[t] + PST[t][idx];
    score += p > 0 ? v : -v;
  }
  return score * c.turn;
}

function order(moves: Move[]): Move[] {
  return moves.sort((a, b) => ((b.capture ? VALUE[b.capture] * 10 : 0) + (b.promo ? 800 : 0)) - ((a.capture ? VALUE[a.capture] * 10 : 0) + (a.promo ? 800 : 0)));
}

function quiesce(c: Chess, alpha: number, beta: number, depth: number): number {
  const stand = evaluate(c);
  if (stand >= beta || depth <= 0) return stand;
  if (stand > alpha) alpha = stand;
  for (const m of order(c.moves().filter((x) => x.capture || x.promo))) {
    c.make(m);
    const s = -quiesce(c, -beta, -alpha, depth - 1);
    c.unmake();
    if (s >= beta) return beta;
    if (s > alpha) alpha = s;
  }
  return alpha;
}

function negamax(c: Chess, depth: number, alpha: number, beta: number, quiet: boolean, ply: number): number {
  const moves = c.moves();
  if (moves.length === 0) return c.inCheck() ? -100000 + ply : 0;
  if (depth === 0) return quiet ? quiesce(c, alpha, beta, 4) : evaluate(c);
  for (const m of order(moves)) {
    c.make(m);
    const s = -negamax(c, depth - 1, -beta, -alpha, quiet, ply + 1);
    c.unmake();
    if (s >= beta) return beta;
    if (s > alpha) alpha = s;
  }
  return alpha;
}

export type Level = 1 | 2 | 3;

/** Best move for the side to move. Level 1 is deliberately weak (shallow + noisy). */
export function bestMove(fen: string, level: Level, rand = Math.random): Move | null {
  const c = new Chess(fen);
  const moves = order(c.moves());
  if (!moves.length) return null;
  const depth = level === 1 ? 1 : level === 2 ? 2 : 3;
  let best: Move = moves[0], bestScore = -Infinity;
  for (const m of moves) {
    c.make(m);
    let s = -negamax(c, depth - 1, -Infinity, Infinity, level === 3, 1);
    c.unmake();
    if (level === 1) s += (rand() - 0.5) * 180;
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}
