// Runs the chess search off the main thread so the game never stutters while the AI thinks.
import { bestMove, type Level } from './ai';

self.onmessage = (e: MessageEvent<{ fen: string; level: Level }>) => {
  const m = bestMove(e.data.fen, e.data.level);
  (self as unknown as Worker).postMessage(m);
};
