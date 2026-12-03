// Pure match rules for 1v1 football: score, clock, restarts (kick-off, throw-in, goal kick, corner)
// and the end of the match. Side 0 attacks +x (scores in the goal at x = +L/2).
import { PITCH, type BallEvent, type Side } from './physics';

export type RestartKind = 'kickoff' | 'throw' | 'goalkick' | 'corner';
export type Phase = 'restart' | 'play' | 'goal' | 'end';

export interface Restart { kind: RestartKind; side: Side; x: number; z: number }

export interface Match {
  score: [number, number];
  /** Seconds of match time left. */
  clock: number;
  goalsToWin: number;
  phase: Phase;
  /** Seconds spent in the current phase. */
  timer: number;
  restart: Restart;
  lastTouch: Side | null;
  winner: Side | 'draw' | null;
}

export const GOAL_PAUSE = 3.2;

export function newMatch(duration = 180, goalsToWin = 3, kickoff: Side = 0): Match {
  return {
    score: [0, 0], clock: duration, goalsToWin, phase: 'restart', timer: 0,
    restart: { kind: 'kickoff', side: kickoff, x: 0, z: 0 }, lastTouch: null, winner: null,
  };
}

/** The side defending the goal at end `sx` (+1 = the goal at +L/2). */
export const defenderOf = (sx: number): Side => (sx > 0 ? 1 : 0);

export function touch(m: Match, side: Side) { m.lastTouch = side; }

function setRestart(m: Match, r: Restart) {
  m.phase = 'restart';
  m.timer = 0;
  m.restart = r;
}

/** Feed one ball event during play. Returns true if play stopped. */
export function onBallEvent(m: Match, e: BallEvent): boolean {
  if (m.phase !== 'play') return false;
  if (e.type === 'goal') {
    m.score[e.scorer]++;
    m.phase = 'goal';
    m.timer = 0;
    m.restart = { kind: 'kickoff', side: (1 - e.scorer) as Side, x: 0, z: 0 };
    return true;
  }
  if (e.type !== 'out') return false;
  const last = m.lastTouch ?? 0;
  if (e.line === 'touch') {
    const x = Math.max(-PITCH.L / 2 + 1, Math.min(PITCH.L / 2 - 1, e.x));
    setRestart(m, { kind: 'throw', side: (1 - last) as Side, x, z: Math.sign(e.z) * (PITCH.W / 2 - 0.3) });
    return true;
  }
  const sx = Math.sign(e.x) || 1;
  const defender = defenderOf(sx);
  if (last !== defender) setRestart(m, { kind: 'goalkick', side: defender, x: sx * (PITCH.L / 2 - 5.5), z: 0 });
  else setRestart(m, { kind: 'corner', side: (1 - defender) as Side, x: sx * (PITCH.L / 2 - 0.4), z: (Math.sign(e.z) || 1) * (PITCH.W / 2 - 0.4) });
  return true;
}

/** The restart was taken: the ball is live again. */
export function resume(m: Match) {
  if (m.phase === 'restart') { m.phase = 'play'; m.timer = 0; }
}

function decide(m: Match) {
  m.phase = 'end';
  m.winner = m.score[0] > m.score[1] ? 0 : m.score[1] > m.score[0] ? 1 : 'draw';
}

/** Advance the clock. The clock runs during play and restarts (not during goal celebrations). */
export function tickMatch(m: Match, dt: number) {
  if (m.phase === 'end') return;
  m.timer += dt;
  if (m.phase === 'goal') {
    if (m.timer < GOAL_PAUSE) return;
    if (Math.max(...m.score) >= m.goalsToWin || m.clock <= 0) return decide(m);
    m.phase = 'restart';
    m.timer = 0;
    return;
  }
  m.clock = Math.max(0, m.clock - dt);
  if (m.clock <= 0) decide(m);
}

/** "2:05" */
export const clockText = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
