// What each cheat code does to the running game (codes and validation live in Cheats.ts).
import { bus } from './EventBus';
import { lookupCheat, type CheatId } from './Cheats';
import { BUTTONS } from '../tycoon/progression';
import type { MoneyManager } from '../economy/MoneyManager';
import type { TycoonManager } from '../tycoon/TycoonManager';
import type { VehicleManager } from '../vehicles/VehicleManager';
import { VEHICLE_MODELS } from '../world/models/vehicles';

export interface CheatTargets {
  money: MoneyManager;
  tycoon: TycoonManager;
  vehicles: VehicleManager;
  /** Called after BUILDITALL revealed everything (zones, shader warm-up, confetti, save). */
  rebuilt(): void;
}

export function runCheat(input: string, active: Set<CheatId>, t: CheatTargets): { ok: boolean; message: string } {
  const def = lookupCheat(input);
  if (!def) return { ok: false, message: 'Unknown code.' };
  const on = def.toggle ? !active.has(def.id) : true;
  if (def.toggle) { if (on) active.add(def.id); else active.delete(def.id); }
  switch (def.id) {
    case 'infinite':
      t.money.infinite = on;
      t.tycoon.pads.forEach((p) => p.setAffordable(true));
      break;
    case 'turbo':
      t.money.judgeMultiplier = on ? 10 : 1;
      break;
    case 'rich':
      t.money.money += 1_000_000;
      break;
    case 'buildall':
      for (const b of BUTTONS) t.tycoon.restore(b.id);
      t.tycoon.syncPads();
      t.rebuilt();
      break;
    case 'garage':
      for (const kind of ['car', 'boat', 'air'] as const) {
        const top = VEHICLE_MODELS[kind].length - 1;
        t.tycoon.state.vehicleOverride.set(kind, top);
        t.vehicles.byKind(kind).setTier(top, true);
      }
      t.tycoon.state.vehicleOverride.set('plane', 1);
      t.vehicles.unlock('plane', 0);
      t.vehicles.unlock('plane', 1);
      break;
  }
  const verb = def.toggle ? (on ? 'ON' : 'OFF') : 'applied';
  bus.emit('toast', { text: `Cheat ${def.code} ${verb}`, kind: 'unlock' });
  return { ok: true, message: `${def.description} — ${verb}` };
}
