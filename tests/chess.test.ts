import { describe, it, expect } from 'vitest';
import { Chess, START_FEN, squareName } from '../src/minigames/chess/engine';
import { bestMove, evaluate } from '../src/minigames/chess/ai';

// Reference perft counts (chessprogramming.org/Perft_Results).
describe('chess move generation (perft)', () => {
  it('start position', () => {
    const c = new Chess();
    expect(c.perft(1)).toBe(20);
    expect(c.perft(2)).toBe(400);
    expect(c.perft(3)).toBe(8902);
  });

  it('kiwipete (castling, en passant, promotions)', () => {
    const c = new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    expect(c.perft(1)).toBe(48);
    expect(c.perft(2)).toBe(2039);
    expect(c.perft(3)).toBe(97862);
  });

  it('position 3 (en passant edge cases, discovered checks)', () => {
    const c = new Chess('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
    expect(c.perft(1)).toBe(14);
    expect(c.perft(2)).toBe(191);
    expect(c.perft(3)).toBe(2812);
    expect(c.perft(4)).toBe(43238);
  });

  it('position 4 (promotions + castling through check)', () => {
    const c = new Chess('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
    expect(c.perft(1)).toBe(6);
    expect(c.perft(2)).toBe(264);
    expect(c.perft(3)).toBe(9467);
  });

  it('make/unmake restores the position exactly', () => {
    const c = new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
    const before = c.key();
    for (const m of c.moves()) { c.make(m); c.unmake(); }
    expect(c.key()).toBe(before);
  });
});

describe('chess results', () => {
  it('detects checkmate and stalemate', () => {
    expect(new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3').status()).toBe('checkmate'); // fool's mate
    expect(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status()).toBe('stalemate');
    expect(new Chess('8/8/8/4k3/8/8/4K3/8 w - - 0 1').status()).toBe('draw'); // insufficient material
    expect(new Chess(START_FEN).status()).toBe('playing');
  });

  it('names squares', () => { expect(squareName(0)).toBe('a1'); expect(squareName(63)).toBe('h8'); });
});

describe('chess AI', () => {
  it('finds mate in one', () => {
    const m = bestMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 2)!; // Ra8#
    expect(squareName(m.to)).toBe('a8');
  });

  it('grabs a free queen', () => {
    const m = bestMove('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', 2)!;
    expect(squareName(m.to)).toBe('d5');
  });

  it('evaluation is symmetric at the start', () => {
    expect(evaluate(new Chess())).toBe(0);
  });
});

describe('FEN', () => {
  it('round-trips', () => {
    for (const fen of [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1']) {
      expect(new Chess(fen).fen()).toBe(fen);
    }
    const c = new Chess();
    c.make(c.moves().find((m) => squareName(m.from) === 'e2' && squareName(m.to) === 'e4')!);
    expect(c.fen()).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
  });
});
