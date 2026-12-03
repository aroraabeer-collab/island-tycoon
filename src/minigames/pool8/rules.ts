// Pure 8-ball rules + shot-simulating AI.
import { type Ball, type ShotEvents, POCKETS, R, HEAD_SPOT, simulate, clone, moving } from './physics';

export type Group = 'solids' | 'stripes' | null;
export const groupOf = (id: number): Group => (id >= 1 && id <= 7 ? 'solids' : id >= 9 && id <= 15 ? 'stripes' : null);

export interface PoolState {
  turn: 0 | 1;                // 0 = player, 1 = AI
  groups: [Group, Group];
  winner: 0 | 1 | null;
  ballInHand: boolean;
  message: string;
}

export const newState = (): PoolState => ({ turn: 0, groups: [null, null], winner: null, ballInHand: false, message: 'Break!' });

const remaining = (balls: Ball[], g: Group) => balls.filter((b) => !b.pocketed && groupOf(b.id) === g).length;

/** Apply 8-ball rules after a shot settles. Mutates state (and respots the cue ball on scratch). */
export function resolveShot(state: PoolState, balls: Ball[], ev: ShotEvents): PoolState {
  const me = state.turn, them = (1 - me) as 0 | 1;
  const myGroup = state.groups[me];
  const scratch = ev.pocketed.includes(0);
  const potted = ev.pocketed.filter((id) => id !== 0);
  const eight = potted.includes(8);
  const onEight = myGroup !== null && remaining(balls, myGroup) === 0 && !potted.some((id) => groupOf(id) === myGroup);
  // Legal first contact: own group (or anything on an open table except... the 8), or the 8 when on it.
  const fc = ev.firstContact;
  const wrongFirst = fc === null || (myGroup === null ? fc === 8 : onEight ? fc !== 8 : groupOf(fc) !== myGroup);
  const foul = scratch || wrongFirst;

  if (eight) {
    // Potting the 8 wins only when your group is cleared and the shot was clean.
    const groupCleared = myGroup !== null && remaining(balls, myGroup) === 0;
    state.winner = groupCleared && !foul ? me : them;
    state.message = state.winner === me ? 'The 8 is down — game!' : 'The 8 went down early — game lost';
    return state;
  }
  if (scratch) {
    const cue = balls.find((b) => b.id === 0)!;
    cue.pocketed = false; cue.x = HEAD_SPOT.x; cue.y = HEAD_SPOT.y; cue.vx = 0; cue.vy = 0;
  }
  // Open table: first group potted (on a legal shot) is assigned.
  if (myGroup === null && !foul && potted.length) {
    const g = groupOf(potted[0])!;
    state.groups[me] = g;
    state.groups[them] = g === 'solids' ? 'stripes' : 'solids';
  }
  const keepsTurn = !foul && potted.some((id) => groupOf(id) === state.groups[me] || state.groups[me] === null);
  state.ballInHand = foul;
  state.message = foul ? (scratch ? 'Scratch! Ball in hand.' : 'Foul — wrong ball first.') : keepsTurn ? 'Nice shot — go again.' : 'Miss.';
  if (!keepsTurn) state.turn = them;
  return state;
}

/** Legal targets for the side to shoot. */
export function targets(state: PoolState, balls: Ball[]): number[] {
  const g = state.groups[state.turn];
  const live = balls.filter((b) => !b.pocketed && b.id !== 0);
  if (g === null) return live.filter((b) => b.id !== 8).map((b) => b.id);
  const mine = live.filter((b) => groupOf(b.id) === g).map((b) => b.id);
  return mine.length ? mine : [8];
}

export interface AiShot { angle: number; power: number }

/**
 * Pick a shot: for every target ball and pocket, aim at the ghost-ball position, simulate a few
 * powers, and score the outcome (own ball potted, no scratch/foul). `skill` 0..1 adds aiming noise.
 */
export function aiShot(state: PoolState, balls: Ball[], skill: number, rand = Math.random): AiShot {
  const cue = balls.find((b) => b.id === 0)!;
  const legal = targets(state, balls);
  let best: AiShot = { angle: rand() * Math.PI * 2, power: 0.5 }, bestScore = -Infinity;
  for (const id of legal) {
    const t = balls.find((b) => b.id === id)!;
    for (const p of POCKETS) {
      const dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy);
      const gx = t.x - (dx / d) * 2 * R, gy = t.y - (dy / d) * 2 * R;
      const angle = Math.atan2(gy - cue.y, gx - cue.x);
      const cut = Math.abs(Math.atan2(Math.sin(angle - Math.atan2(dy, dx)), Math.cos(angle - Math.atan2(dy, dx))));
      if (cut > 1.25) continue; // impossible cut
      for (const power of [0.35, 0.55, 0.8]) {
        const sim = clone(balls);
        const s2: PoolState = { ...state, groups: [...state.groups] as [Group, Group] };
        const ev = simulate(sim, angle, power);
        if (moving(sim)) continue;
        resolveShot(s2, sim, ev);
        let score = -cut * 2 - Math.abs(power - 0.5);
        if (s2.winner === state.turn) score += 100;
        if (s2.winner === 1 - state.turn) score -= 100;
        if (s2.turn === state.turn) score += 10 + ev.pocketed.length;
        if (s2.ballInHand) score -= 8;
        if (score > bestScore) { bestScore = score; best = { angle, power }; }
      }
    }
  }
  const noise = (1 - skill) * 0.06;
  return { angle: best.angle + (rand() - 0.5) * noise, power: Math.min(1, best.power + (rand() - 0.5) * (1 - skill) * 0.2) };
}
