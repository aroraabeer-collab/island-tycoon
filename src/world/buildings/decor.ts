// Mansion customisation data (pure, no three/DOM): wall paint, flooring, exterior paint, roof colour
// and the interior lighting mood. The decorating panel (minigames/decor) edits it, Meta saves it,
// Island.applyDecor paints the mansion. Unit-tested (tests/decor.test.ts).

export interface Decor { walls: string; floor: string; exterior: string; roof: string; lights: string }
export interface Swatch { id: string; label: string; color: number }
export interface FloorOption { id: string; label: string; tex: string; tile: number; swatch: number }

export const WALLS: Swatch[] = [
  { id: 'ivory', label: 'Ivory', color: 0xf2eee8 },
  { id: 'sage', label: 'Sage', color: 0xcfdcc4 },
  { id: 'sky', label: 'Sky', color: 0xcde3f2 },
  { id: 'blush', label: 'Blush', color: 0xf4d6d0 },
  { id: 'sand', label: 'Sand', color: 0xe9d6b4 },
  { id: 'lavender', label: 'Lavender', color: 0xddd3ef },
  { id: 'mint', label: 'Mint', color: 0xcdeee0 },
  { id: 'charcoal', label: 'Charcoal', color: 0x5a5e64 },
];

export const FLOORS: FloorOption[] = [
  { id: 'marble', label: 'Marble', tex: 'marble_01', tile: 2.5, swatch: 0xe9e6e1 },
  { id: 'oak', label: 'Oak', tex: 'wood_floor', tile: 2, swatch: 0xb98a5a },
  { id: 'walnut', label: 'Walnut', tex: 'brown_planks_07', tile: 2, swatch: 0x6e4a32 },
  { id: 'tiles', label: 'White tiles', tex: 'long_white_tiles', tile: 2, swatch: 0xf1f0ec },
  { id: 'terrazzo', label: 'Terrazzo', tex: 'terrazzo_tiles', tile: 2, swatch: 0xd8d2c8 },
  { id: 'sandstone', label: 'Sandstone', tex: 'red_sandstone_pavement', tile: 2, swatch: 0xc58a68 },
];

/** Exterior paint multiplies the stucco texture (white = natural). */
export const EXTERIORS: Swatch[] = [
  { id: 'natural', label: 'Natural', color: 0xffffff },
  { id: 'coral', label: 'Coral', color: 0xffc8b6 },
  { id: 'sky', label: 'Sky', color: 0xc2dcf4 },
  { id: 'mint', label: 'Mint', color: 0xc9f0da },
  { id: 'sunshine', label: 'Sunshine', color: 0xfff0a6 },
  { id: 'lilac', label: 'Lilac', color: 0xe3d4f6 },
];

export const ROOFS: Swatch[] = [
  { id: 'natural', label: 'Natural', color: 0xffffff },
  { id: 'slate', label: 'Slate', color: 0x8794a3 },
  { id: 'terracotta', label: 'Terracotta', color: 0xd98a62 },
  { id: 'forest', label: 'Forest', color: 0x86ad8c },
  { id: 'royal', label: 'Royal blue', color: 0x8aa3df },
];

export const LIGHTS: Swatch[] = [
  { id: 'warm', label: 'Warm', color: 0xffd9a8 },
  { id: 'daylight', label: 'Daylight', color: 0xf2f5ff },
  { id: 'sunset', label: 'Sunset', color: 0xffad73 },
  { id: 'party', label: 'Party', color: 0xff79d6 },
  { id: 'ocean', label: 'Ocean', color: 0x7ad4ff },
];

export const DEFAULT_DECOR: Decor = { walls: 'ivory', floor: 'marble', exterior: 'natural', roof: 'natural', lights: 'warm' };

export const DECOR_GROUPS = [
  { key: 'walls', label: 'Wall paint', options: WALLS },
  { key: 'floor', label: 'Flooring', options: FLOORS.map((f) => ({ id: f.id, label: f.label, color: f.swatch })) },
  { key: 'lights', label: 'Lighting mood', options: LIGHTS },
  { key: 'exterior', label: 'Outside walls', options: EXTERIORS },
  { key: 'roof', label: 'Roof', options: ROOFS },
] as const satisfies readonly { key: keyof Decor; label: string; options: readonly Swatch[] }[];

/** Validate untrusted decor data (unknown ids fall back to the defaults). */
export function parseDecor(o: unknown): Decor {
  const d = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  const pick = (key: keyof Decor, ids: { id: string }[]) => (typeof d[key] === 'string' && ids.some((x) => x.id === d[key]) ? d[key] as string : DEFAULT_DECOR[key]);
  return { walls: pick('walls', WALLS), floor: pick('floor', FLOORS), exterior: pick('exterior', EXTERIORS), roof: pick('roof', ROOFS), lights: pick('lights', LIGHTS) };
}

export const swatch = (list: Swatch[], id: string) => (list.find((s) => s.id === id) ?? list[0]).color;
export const floorOf = (id: string) => FLOORS.find((f) => f.id === id) ?? FLOORS[0];
