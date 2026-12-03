import { describe, it, expect } from 'vitest';
import { CIRCUIT, CIRCUIT_HALF, CIRCUIT_LENGTH, circuitQuery, START_INDEX, TUNNEL } from '../src/world/circuit';
import { terrainHeight, SPORTS, sportsDist, roadQuery, spurQuery } from '../src/world/heights';
import { STADIUM_AT } from '../src/world/layout';

describe('street circuit', () => {
  it('is a closed lap of a sensible length with evenly spaced samples', () => {
    expect(CIRCUIT_LENGTH).toBeGreaterThan(800);
    expect(CIRCUIT_LENGTH).toBeLessThan(1300);
    for (let i = 0; i < CIRCUIT.length; i++) {
      const a = CIRCUIT[i], b = CIRCUIT[(i + 1) % CIRCUIT.length];
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(4);
    }
  });

  it('stays on the isle, clear of the stadium, and off the main island loop road', () => {
    const st = { hx: 75, hz: 55 };
    for (const p of CIRCUIT) {
      expect(sportsDist(p.x, p.z), `${p.x.toFixed(0)},${p.z.toFixed(0)} near the shore`).toBeLessThan(-(CIRCUIT_HALF + 4));
      const out = Math.max(Math.abs(p.x - STADIUM_AT.x) - st.hx, Math.abs(p.z - STADIUM_AT.z) - st.hz);
      expect(out, 'track inside the stadium').toBeGreaterThan(CIRCUIT_HALF + 2);
      expect(roadQuery(p.x, p.z).dist).toBeGreaterThan(20);
    }
  });

  it('the road surface is the track height, and climbs are drivable (< 12%)', () => {
    for (let i = 0; i < CIRCUIT.length; i += 3) {
      const p = CIRCUIT[i], nx = -p.dirZ, nz = p.dirX;
      for (const k of [-0.8, 0, 0.8]) {
        const x = p.x + nx * CIRCUIT_HALF * k, z = p.z + nz * CIRCUIT_HALF * k;
        if (spurQuery(x, z).dist < 6) continue; // the bridge road crossing owns its own surface
        expect(Math.abs(terrainHeight(x, z) - (SPORTS.height + circuitQuery(x, z)!.h)), `${x.toFixed(0)},${z.toFixed(0)}`).toBeLessThan(0.12);
      }
      const q = CIRCUIT[(i + 3) % CIRCUIT.length];
      const run = Math.hypot(q.x - p.x, q.z - p.z);
      expect(Math.abs(q.h - p.h) / run).toBeLessThan(0.12);
    }
  });

  it('has a hillside climb, a tunnel at sea level and the start on the flat harbour straight', () => {
    expect(Math.max(...CIRCUIT.map((p) => p.h))).toBeGreaterThan(5);
    for (let i = TUNNEL.from; i <= TUNNEL.to; i++) expect(CIRCUIT[i].h).toBeLessThan(0.5);
    expect(TUNNEL.to - TUNNEL.from).toBeGreaterThan(20);
    expect(CIRCUIT[START_INDEX].h).toBe(0);
    expect(Math.abs(CIRCUIT[START_INDEX].dirX)).toBeGreaterThan(0.95);
  });
});
