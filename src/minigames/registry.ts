// Registers mini-game factories and their stations (outdoor spots + furnished building stations).
import * as THREE from 'three';
import type { MiniGameManager } from './MiniGame';
import type { Island } from '../world/Island';
import { LAYOUT_BY_ID } from '../world/layout';
import { FishingGame } from './fishing/FishingGame';
import { BartendingGame } from './bartending/BartendingGame';
import { ChessGame } from './chess/ChessGame';
import { PoolGame } from './pool8/PoolGame';
import { TableTennisGame } from './tabletennis/TableTennisGame';
import { FootballGame } from './football/FootballGame';
import { WardrobeGame } from './wardrobe/WardrobeGame';
import { DecorGame } from './decor/DecorGame';
import { SpyglassGame } from './spyglass/SpyglassGame';
import { SPYGLASS, FLOOR } from '../world/props/lighthouse';
import { KICKOFF_STATION } from '../world/props/stadium';

/** Where to stand for a station found while furnishing (offset from the table/counter, building-local). */
const STAND_OFFSET: Record<string, [number, number, number]> = {
  // [dx, dz, facing] relative to the station anchor in building-local space.
  bartending: [0, -0.75, 0],
  pool8: [0, 1.5, Math.PI],
  tabletennis: [-2.0, 0, Math.PI / 2],
  chess: [0, 1.0, Math.PI],
  wardrobe: [-1.1, 0, Math.PI / 2],
  decorate: [-0.9, 0, Math.PI / 2],
};

const LABELS: Record<string, string> = {
  fishing: 'Go fishing',
  bartending: 'Work the bar',
  pool8: 'Play 8-ball pool',
  tabletennis: 'Play table tennis',
  chess: 'Play chess',
  football: 'Play 1v1 football',
  wardrobe: 'Change outfit',
  decorate: 'Decorate the mansion',
  spyglass: 'Look through the spyglass',
};

export function registerMiniGames(m: MiniGameManager, island: Island) {
  m.register('fishing', () => new FishingGame());
  m.register('bartending', () => new BartendingGame());
  m.register('chess', () => new ChessGame());
  m.register('pool8', () => new PoolGame());
  m.register('tabletennis', () => new TableTennisGame());
  m.register('football', () => new FootballGame());
  m.register('wardrobe', () => new WardrobeGame());
  m.register('decorate', () => new DecorGame());
  m.register('spyglass', () => new SpyglassGame());

  // Fishing spots: the end of the pier and the dock edge (deck height ~1.05 above sea level).
  const spot = (id: string, local: [number, number], facingLocal: number) => {
    const item = LAYOUT_BY_ID.get(id)!;
    const rot = item.rot ?? 0;
    const c = Math.cos(rot), s = Math.sin(rot);
    const [lx, lz] = local;
    m.addStation({
      kind: 'fishing', label: LABELS.fishing,
      position: new THREE.Vector3(item.x + lx * c + lz * s, 1.05, item.z - lx * s + lz * c),
      facing: facingLocal + rot,
      available: () => island.isRevealed(id),
    });
  };
  spot('pier', [0, 23], 0);
  spot('dock', [4.5, 0], Math.PI / 2);

  // Football: at the south touchline by the halfway line, inside the stadium.
  const st = LAYOUT_BY_ID.get('stadium')!;
  const venue = island.get('stadium')!;
  const c = Math.cos(st.rot ?? 0), s = Math.sin(st.rot ?? 0);
  const { x: lx, z: lz } = KICKOFF_STATION;
  m.addStation({
    kind: 'football', label: LABELS.football,
    position: new THREE.Vector3(st.x + lx * c + lz * s, venue.position.y + 0.03, st.z - lx * s + lz * c),
    anchor: venue.position.clone(), ref: venue,
    facing: st.rot ?? 0,
    available: () => island.isRevealed('stadium'),
  });

  // Spyglass on the lighthouse gallery (stand just inside it, looking out to sea).
  const lh = LAYOUT_BY_ID.get('lighthouse')!;
  const tower = island.get('lighthouse')!;
  const lc = Math.cos(lh.rot ?? 0), ls = Math.sin(lh.rot ?? 0);
  const sx = Math.sin(SPYGLASS.angle) * 2.55, sz = Math.cos(SPYGLASS.angle) * 2.55;
  m.addStation({
    kind: 'spyglass', label: LABELS.spyglass,
    position: new THREE.Vector3(lh.x + sx * lc + sz * ls, tower.position.y + FLOOR, lh.z - sx * ls + sz * lc),
    facing: SPYGLASS.facing + (lh.rot ?? 0),
    available: () => island.isRevealed('lighthouse'),
  });
}

/** Add stations discovered when buildings get furnished (call periodically; idempotent). */
export function syncBuildingStations(m: MiniGameManager, island: Island, done: Set<string>) {
  for (const b of island.buildings) {
    if (!b.stations || done.has(b.id)) continue;
    done.add(b.id);
    const yaw = new THREE.Euler().setFromRotationMatrix(b.matrix).y;
    for (const st of b.stations) {
      const off = STAND_OFFSET[st.kind];
      if (!off || !LABELS[st.kind]) continue;
      const anchor = new THREE.Vector3(st.x, st.y, st.z).applyMatrix4(b.matrix);
      const stand = new THREE.Vector3(st.x + off[0], st.y, st.z + off[1]).applyMatrix4(b.matrix);
      m.addStation({ kind: st.kind, label: LABELS[st.kind], position: stand, anchor, facing: yaw + off[2], available: () => b.revealed() });
    }
  }
}
