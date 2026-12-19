// Pure flight model + world math. No DOM: unit-tested headlessly in Node.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// Deterministic heightfield. x: lateral metres (-260..260), z: along course.
export function terrainHeight(biome, x, z) {
  const ax = Math.abs(x);
  // Valley walls rise at the edges so the course reads as a corridor.
  const wall = Math.pow(Math.max(0, ax - 130) / 170, 2) * 52;
  const hills =
    Math.sin(z * 0.004 + x * 0.006) * biome.amp * 0.55 +
    Math.sin(z * 0.011 - x * 0.013) * biome.amp * 0.3 * biome.rough +
    Math.sin((z + x) * 0.027) * biome.amp * 0.12;
  const floor = biome.id === 'neon' ? 0 : 6;
  return Math.min(86, Math.max(floor, floor + hills + wall - biome.amp * 0.35));
}

// One physics step. state: {x,y,z,heading,pitch,roll,speed,throttle,hull,fuel}
// input: {turn:-1..1, climb:-1..1, throttleDelta, boost, brake}
// Returns events: ['stall'] etc.
export function stepFlight(state, input, craft, dt, wind = 0) {
  const events = [];
  state.throttle = clamp(state.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  const targetSpeed = (38 + state.throttle * 95) * craft.speed *
    (input.boost ? 1.45 : 1) * (input.brake ? 0.55 : 1);
  // Climbing bleeds speed, diving gains it: energy management matters.
  const pitchEffect = -state.pitch * 26;
  state.speed += ((targetSpeed + pitchEffect) - state.speed) * Math.min(1, dt * 0.9);
  state.speed = clamp(state.speed, 12, 260);

  const agility = craft.agility * clamp(state.speed / 90, 0.45, 1.25);
  state.roll = lerp(state.roll, (input.turn || 0) * 1.05, Math.min(1, dt * 5));
  state.heading = clamp(state.heading + Math.sin(state.roll) * agility * dt * 0.85, -1.15, 1.15);
  if (!input.turn) state.heading = lerp(state.heading, 0, Math.min(1, dt * 1.6));

  const stallSpeed = 34 * (2 - craft.agility) * 0.62 + 16;
  const stalled = state.speed < stallSpeed;
  if (stalled) events.push('stall');
  const climbAuthority = stalled ? -0.55 : 1;
  state.pitch = lerp(state.pitch, (input.climb || 0) * 0.62 * climbAuthority, Math.min(1, dt * 4));

  state.x += (Math.sin(state.heading) * state.speed + wind) * dt;
  state.x = clamp(state.x, -245, 245);
  state.y += Math.sin(state.pitch) * state.speed * dt * 0.92 + (stalled ? -14 * dt : 0);
  state.y = clamp(state.y, 4, 320);
  state.z += Math.cos(state.heading) * state.speed * dt;
  state.fuel = Math.max(0, state.fuel - dt * (0.55 + state.throttle * 0.9 + (input.boost ? 1.6 : 0)));
  if (state.fuel <= 0) { state.throttle = Math.max(0, state.throttle - dt * 0.4); events.push('fuel-empty'); }
  state.stalled = stalled;
  return events;
}

// Did the plane pass through a ring this step? Ring at (rx,ry,rz) radius r,
// plane crossed rz between prevZ and z.
export function ringPass(prev, now, ring) {
  if (prev.z >= ring.z || now.z < ring.z) return 'none';
  const t = (ring.z - prev.z) / Math.max(0.001, now.z - prev.z);
  const x = lerp(prev.x, now.x, t), y = lerp(prev.y, now.y, t);
  const d = Math.hypot(x - ring.x, y - ring.y);
  if (d <= ring.r * 0.55) return 'bullseye';
  if (d <= ring.r) return 'pass';
  if (d <= ring.r * 1.45) return 'near';
  return 'miss';
}

export function gradeFor(score, goalMet, hullPct) {
  if (!goalMet) return '—';
  const s = score + hullPct * 2000;
  return s >= 14000 ? 'S' : s >= 10000 ? 'A' : s >= 7000 ? 'B' : s >= 4500 ? 'C' : 'D';
}
