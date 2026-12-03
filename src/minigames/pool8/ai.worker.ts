// Pool AI off the main thread: it simulates ~100 candidate shots.
import { aiShot, type PoolState } from './rules';
import type { Ball } from './physics';

self.onmessage = (e: MessageEvent<{ state: PoolState; balls: Ball[]; skill: number }>) => {
  (self as unknown as Worker).postMessage(aiShot(e.data.state, e.data.balls, e.data.skill));
};
