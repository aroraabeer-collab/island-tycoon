// Minimap markers and the context hint line (bottom-left), derived from the game state.
import type * as THREE from 'three';
import { formatMoney, type MoneyManager } from '../economy/MoneyManager';
import type { TycoonManager } from '../tycoon/TycoonManager';
import type { VehicleManager } from '../vehicles/VehicleManager';
import type { Marker } from '../activities/types';
import { SPOTS } from '../world/layout';

export function mapMarkers(tycoon: TycoonManager, money: MoneyManager, vehicles: VehicleManager, activities: { markers(): Marker[] }[]): Marker[] {
  const out: Marker[] = [];
  for (const p of tycoon.pads) out.push({ x: p.position.x, z: p.position.z, color: money.canAfford(p.def.cost) ? '#7dffa0' : '#9aa7b0', kind: 'pad' });
  out.push({ x: SPOTS.collectorPad.x, z: SPOTS.collectorPad.z, color: '#ffd34d', kind: 'pad' });
  for (const v of vehicles.every) if (v.unlocked && !v.occupied) out.push({ x: v.position.x, z: v.position.z, color: '#ffffff', kind: 'pad' });
  for (const a of activities) out.push(...a.markers());
  return out;
}

export function gameHint(tycoon: TycoonManager, money: MoneyManager, vehicles: VehicleManager, focus: THREE.Vector3): string {
  const st = tycoon.state;
  if (st.purchased.size === 0) return 'Walk onto the <b>glowing green pad</b> to build your first Cash Dropper.';
  if (!money.autoDeposit && money.pending > 5) return `Your collector holds <b>${formatMoney(money.pending)}</b> — step on the <b>gold pad</b> to bank it.`;
  const pad = tycoon.nearestPad(focus);
  if (pad && money.canAfford(pad.cost)) {
    const d = Math.round(Math.hypot(pad.pad[0] - focus.x, pad.pad[1] - focus.z));
    return `You can afford <b>${pad.label}</b> (${d}m away — green dot on the map).`;
  }
  if (st.vehicleTier('car') >= 0 && !vehicles.active) return 'Hop in a vehicle (<b>E</b>) and chase supply drops, treasure and rings for bonus cash!';
  return 'Saving up… active income from vehicles speeds things up.';
}
