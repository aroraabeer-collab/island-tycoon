import { describe, it, expect } from 'vitest';
import { waveHeight, wavesGLSL, WAVE_PARAMS } from '../src/render/waves';
import { terrainHeight, baseHeight, ROAD, ATOLL, SPORTS, SPUR, BRIDGE_DECK, DECK_FROM, DECK_TO, spurQuery } from '../src/world/heights';

describe('waves', () => {
  it('is deterministic and bounded by the sum of amplitudes', () => {
    const max = WAVE_PARAMS.reduce((s, w) => s + w.a, 0);
    for (let i = 0; i < 200; i++) {
      const x = i * 7.3 - 500, z = i * 3.1 - 300, t = i * 0.37;
      const h = waveHeight(x, z, t);
      expect(h).toBe(waveHeight(x, z, t));
      expect(Math.abs(h)).toBeLessThanOrEqual(max + 1e-9);
    }
    expect(max).toBeLessThan(1.2);
  });

  it('emits GLSL with one gerstner call per wave', () => {
    expect(wavesGLSL().match(/gerstner\(vec2\(/g)?.length).toBe(WAVE_PARAMS.length);
  });
});

describe('terrain', () => {
  it('has an island in the middle, ocean around and an atoll', () => {
    expect(baseHeight(0, 0)).toBeGreaterThan(2);
    expect(baseHeight(200, -60)).toBeLessThan(-5);
    expect(baseHeight(0, 300)).toBeLessThan(-5);
    expect(baseHeight(ATOLL.x, ATOLL.z)).toBeGreaterThan(1);
  });

  it('has a flat Sports Isle linked by a bridge spur', () => {
    // Flat away from the street circuit (which shapes its own hillside).
    for (const [dx, dz] of [[0, 0], [-60, 40], [60, -40], [-40, -10], [70, 50]]) {
      expect(Math.abs(baseHeight(SPORTS.x + dx, SPORTS.z + dz) - SPORTS.height - 0.4), `${dx},${dz}`).toBeLessThan(0.05);
    }
    const deck = SPUR.filter((s) => { const t = spurQuery(s.x, s.z).t; return t > DECK_FROM && t < DECK_TO; });
    expect(deck.length).toBeGreaterThan(30);
    for (const s of deck) expect(s.y).toBe(BRIDGE_DECK);
    expect(baseHeight(180, -25)).toBeLessThan(-3); // open water under the span
    for (const s of SPUR) expect(s.y).toBeGreaterThan(1.2);
    // Ramps are drivable (< 15% grade).
    for (let i = 1; i < SPUR.length; i++) expect(Math.abs(SPUR[i].y - SPUR[i - 1].y) / 2).toBeLessThan(0.15);
  });

  it('keeps the whole road above water', () => {
    for (const s of ROAD) {
      expect(s.y).toBeGreaterThan(1);
      expect(Math.abs(terrainHeight(s.x, s.z) - (s.y - 0.08))).toBeLessThan(0.05);
    }
  });
});

describe('elevated airport', () => {
  it('sits on a flat plateau well above the loop road, reached by a drivable access road', async () => {
    const h = await import('../src/world/heights');
    const { AIRFIELD, AIRPORT_ROAD, AIRPORT_ROAD_A, roadQuery, terrainHeight, airportRoadQuery } = h;
    for (const [dx, dz] of [[0, 0], [-15, 40], [15, -50], [10, 30]]) expect(Math.abs(terrainHeight(AIRFIELD.x + dx, AIRFIELD.z + dz) - AIRFIELD.height)).toBeLessThan(0.4);
    expect(AIRFIELD.height - roadQuery(-70, 0).y).toBeGreaterThan(5);
    // Starts at the loop road's height, ends level with the airfield, never steeper than 14%.
    expect(Math.abs(AIRPORT_ROAD[0].y - roadQuery(...AIRPORT_ROAD_A).y)).toBeLessThan(0.05);
    expect(Math.abs(AIRPORT_ROAD[AIRPORT_ROAD.length - 1].y - AIRFIELD.height)).toBeLessThan(0.2);
    for (let i = 1; i < AIRPORT_ROAD.length; i++) expect((AIRPORT_ROAD[i].y - AIRPORT_ROAD[i - 1].y) / 2).toBeLessThan(0.14);
    // The terrain follows the road (cut + fill) away from the junction.
    for (const s of AIRPORT_ROAD) if (roadQuery(s.x, s.z).dist > 4.8) expect(Math.abs(terrainHeight(s.x, s.z) - (s.y - 0.08)), `t=${airportRoadQuery(s.x, s.z).t.toFixed(0)}`).toBeLessThan(0.15);
  });
});
