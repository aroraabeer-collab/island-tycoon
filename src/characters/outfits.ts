// DATA: avatar outfits for the mansion wardrobe. Each outfit is a CC0 animated character model plus
// recolourable clothing slots (material names in that model). Some are earned: rebirths unlock the
// special suits, the 60-minute daily gift unlocks the yacht captain.

export type Slot = 'top' | 'bottom' | 'accent';
export type Style = 'Casual' | 'Beach' | 'Sporty' | 'Work' | 'Professional' | 'Special';

export interface Outfit {
  id: string;
  label: string;
  style: Style;
  model: string;
  /** Material names per recolourable slot. */
  slots: Partial<Record<Slot, string[]>>;
  /** Fixed colours (special outfits). */
  preset?: Partial<Record<Slot, string>>;
  /** How it's earned; absent = available from the start. */
  unlock?: { by: 'rebirth' | 'gift'; text: string };
}

export const OUTFITS: Outfit[] = [
  { id: 'beach', label: 'Beach Bum', style: 'Beach', model: 'char_beach', slots: { top: ['LightBrown'], bottom: ['Red_Dark'] } },
  { id: 'sundress', label: 'Sundress', style: 'Beach', model: 'char_woman', slots: { top: ['LimeGreen'], accent: ['Red'] } },
  { id: 'casual', label: 'Weekend Casual', style: 'Casual', model: 'char_casual', slots: { top: ['LightBrown'], bottom: ['LightBlue'], accent: ['Red_Dark'] } },
  { id: 'summer', label: 'Summer Casual', style: 'Casual', model: 'char_woman2', slots: { top: ['White'], bottom: ['Orange'], accent: ['Grey'] } },
  { id: 'hoodie', label: 'Streetwear Hoodie', style: 'Sporty', model: 'char_hoodie', slots: { top: ['Purple'], bottom: ['LightBlue'] } },
  { id: 'worker', label: 'Island Builder', style: 'Work', model: 'char_worker', slots: { top: ['Worker_Vest'], bottom: ['Brown'] } },
  { id: 'business', label: 'Business', style: 'Professional', model: 'char_business', slots: { top: ['Suit'], accent: ['Tie'] } },
  { id: 'executive', label: 'Executive Suit', style: 'Professional', model: 'char_suit', slots: { top: ['Shirt'], bottom: ['Pants'] } },
  { id: 'captain', label: 'Yacht Captain', style: 'Special', model: 'char_suit', slots: {}, preset: { top: '#f4f4f0', bottom: '#1c2f57' }, unlock: { by: 'gift', text: 'Claim the 60-minute daily gift' } },
  { id: 'gold', label: 'Golden Tycoon', style: 'Special', model: 'char_suit', slots: {}, preset: { top: '#e8b923', bottom: '#7a5a10' }, unlock: { by: 'rebirth', text: 'Rebirth once' } },
  { id: 'royal', label: 'Royal Purple', style: 'Special', model: 'char_suit', slots: {}, preset: { top: '#6a2c91', bottom: '#2b1640' }, unlock: { by: 'rebirth', text: 'Rebirth 3 times' } },
  { id: 'diamond', label: 'Diamond Legend', style: 'Special', model: 'char_suit', slots: {}, preset: { top: '#bdf4ff', bottom: '#e6f7ff' }, unlock: { by: 'rebirth', text: 'Rebirth 5 times' } },
];

export const OUTFIT_BY_ID = new Map(OUTFITS.map((o) => [o.id, o]));
export const STYLES: Style[] = ['Casual', 'Beach', 'Sporty', 'Work', 'Professional', 'Special'];

/** Swatches offered for recolourable slots. */
export const PALETTE = ['#f4f4f0', '#1c1d21', '#d33a2c', '#f28c28', '#f2d03a', '#2e9e5b', '#3ee6d2', '#2a6fdb', '#1c2f57', '#7b4fd6', '#ff6fae', '#8b5a2b', '#c9b48a', '#9aa3ad'];

export const DEFAULT_AVATAR = { outfit: 'beach', colors: {} as Record<string, string> };

export const isOwned = (o: Outfit, owned: readonly string[]) => !o.unlock || owned.includes(o.id);

/** Material-name → colour map for an outfit with the player's chosen slot colours. */
export function tintsFor(o: Outfit, colors: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (o.preset) for (const [slot, hex] of Object.entries(o.preset) as [Slot, string][]) for (const m of SUIT_SLOTS[slot] ?? []) out[m] = hex;
  for (const [slot, mats] of Object.entries(o.slots) as [Slot, string[]][]) {
    const hex = colors[slot];
    if (hex && PALETTE.includes(hex)) for (const m of mats) out[m] = hex;
  }
  return out;
}

/** Materials of the suit model that the special presets recolour. */
const SUIT_SLOTS: Partial<Record<Slot, string[]>> = { top: ['Shirt'], bottom: ['Pants'] };

/** Resolve a saved avatar into a wearable outfit (falls back to the default if locked/unknown). */
export function resolveAvatar(a: { outfit: string; colors: Record<string, string> }, owned: readonly string[]) {
  const o = OUTFIT_BY_ID.get(a.outfit);
  if (!o || !isOwned(o, owned)) return { outfit: OUTFIT_BY_ID.get(DEFAULT_AVATAR.outfit)!, colors: {} };
  return { outfit: o, colors: a.colors };
}
