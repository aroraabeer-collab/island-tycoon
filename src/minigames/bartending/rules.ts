// Pure bartending rules: ingredients, recipes, customer pacing, and drink scoring.

export interface Ingredient { id: string; name: string; color: string }
export const INGREDIENTS: Ingredient[] = [
  { id: 'mango', name: 'Mango', color: '#ffb02e' },
  { id: 'pineapple', name: 'Pineapple', color: '#ffe26a' },
  { id: 'coconut', name: 'Coconut', color: '#f6f1e4' },
  { id: 'lime', name: 'Lime', color: '#9be15d' },
  { id: 'strawberry', name: 'Strawberry', color: '#ff5d73' },
  { id: 'orange', name: 'Orange', color: '#ff9f43' },
  { id: 'blue', name: 'Blue Syrup', color: '#3fa9ff' },
  { id: 'soda', name: 'Soda', color: '#dff6ff' },
  { id: 'mint', name: 'Mint', color: '#3fd17f' },
  { id: 'ice', name: 'Ice', color: '#cfefff' },
];

export interface Recipe { id: string; name: string; steps: string[]; difficulty: 1 | 2 | 3; price: number }
export const RECIPES: Recipe[] = [
  { id: 'cooler', name: 'Coconut Cooler', steps: ['coconut', 'pineapple', 'ice'], difficulty: 1, price: 60 },
  { id: 'tango', name: 'Mango Tango', steps: ['mango', 'orange', 'ice'], difficulty: 1, price: 60 },
  { id: 'sunrise', name: 'Island Sunrise', steps: ['orange', 'pineapple', 'strawberry'], difficulty: 1, price: 70 },
  { id: 'lagoon', name: 'Blue Lagoon', steps: ['blue', 'lime', 'soda', 'ice'], difficulty: 2, price: 90 },
  { id: 'splash', name: 'Strawberry Splash', steps: ['strawberry', 'lime', 'soda'], difficulty: 2, price: 85 },
  { id: 'minty', name: 'Minty Fresh', steps: ['lime', 'mint', 'soda', 'ice'], difficulty: 2, price: 95 },
  { id: 'storm', name: 'Tropical Storm', steps: ['mango', 'pineapple', 'coconut', 'lime'], difficulty: 3, price: 130 },
  { id: 'punch', name: 'Paradise Punch', steps: ['strawberry', 'orange', 'mango', 'blue', 'ice'], difficulty: 3, price: 150 },
];

export const ROUND_SECONDS = 120;
export const MAX_WAITING = 4;

/** Seconds between arrivals: 9s at the start down to 4.5s at the end of the round. */
export const arrivalInterval = (elapsed: number) => 9 - Math.min(1, elapsed / ROUND_SECONDS) * 4.5;

/** Customer patience in seconds: generous early, tighter later. */
export const patience = (elapsed: number) => 34 - Math.min(1, elapsed / ROUND_SECONDS) * 12;

/** Pick an order for the round progress (0..1) with a 0..1 random number: harder drinks appear later. */
export function pickRecipe(progress: number, r: number): Recipe {
  const maxDiff = progress < 0.25 ? 1 : progress < 0.6 ? 2 : 3;
  const pool = RECIPES.filter((x) => x.difficulty <= maxDiff);
  return pool[Math.min(pool.length - 1, Math.floor(r * pool.length))];
}

/** Shake quality from the shake meter (0..1): the sweet spot is 0.6..0.85. */
export function shakeQuality(meter: number): 'perfect' | 'ok' | 'bad' {
  if (meter >= 0.6 && meter <= 0.85) return 'perfect';
  if (meter >= 0.35 && meter <= 0.95) return 'ok';
  return 'bad';
}

export interface DrinkScore { correct: boolean; inOrder: boolean; stars: 0 | 1 | 2 | 3; payment: number; tip: number }

/**
 * Score a served drink. The right ingredients (as a set, no extras/missing) are required; serving them
 * in recipe order, a perfect shake and a quick serve each earn a star and a bigger tip.
 */
export function scoreDrink(recipe: Recipe, glass: string[], meter: number, patienceLeft: number): DrinkScore {
  const want = [...recipe.steps].sort().join();
  const got = [...glass].sort().join();
  const correct = want === got;
  if (!correct) return { correct: false, inOrder: false, stars: 0, payment: 0, tip: 0 };
  const inOrder = recipe.steps.every((s, i) => glass[i] === s);
  const shake = shakeQuality(meter);
  const quick = patienceLeft > 0.5;
  const stars = (1 + (inOrder ? 1 : 0) + (shake === 'perfect' && quick ? 1 : 0)) as 1 | 2 | 3;
  const tipRate = (shake === 'perfect' ? 0.35 : shake === 'ok' ? 0.15 : 0) + (inOrder ? 0.2 : 0) + patienceLeft * 0.3;
  return { correct, inOrder, stars, payment: recipe.price, tip: Math.round(recipe.price * tipRate) };
}
