// WINGFORGE — main loop, renderer, HUD, input.
// 60 rings · 12 missions · 5 biomes · 4 aircraft · lock-on dogfights.
import { BIOMES, AIRCRAFT, MISSIONS, RINGS_PER_COURSE, PICKUPS } from './data.js';
import { mulberry32, clamp, lerp, terrainHeight, stepFlight, ringPass, gradeFor } from './flight.js';
import { initAudio, setEngine, toggleMute, sfx } from './audio.js';

const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const W = 1280, H = 720, FOCAL = 640;
const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || 7);
const SHOT = params.get('shot');
const $ = (id) => document.getElementById(id);

const save = JSON.parse(localStorage.getItem('wingforge') || '{"done":{},"best":{}}');
const persist = () => localStorage.setItem('wingforge', JSON.stringify(save));

const G = {
  mode: 'title', missionIdx: 0, craftIdx: 0, free: false,
  plane: null, rings: [], drones: [], pickups: [], missiles: [], particles: [], texts: [], tracers: [],
  score: 0, combo: 0, bestCombo: 0, ringsHit: 0, bullseyes: 0, kills: 0, nearMiss: 0,
  timeLeft: 0, elapsed: 0, lock: null, lockBeep: 0, shake: 0, rollAnim: 0, rollCd: 0,
  biomeIdx: 0, message: '', messageT: 0, demo: true, endReason: '', goalMet: false,
};
const keys = new Set();
let mouse = null;

function biome() { return BIOMES[G.biomeIdx]; }
function craft() { return AIRCRAFT[G.craftIdx]; }
function mission() { return G.free ? null : MISSIONS[G.missionIdx]; }

function buildCourse(seed) {
  const rnd = mulberry32(seed * 7919 + G.missionIdx * 131 + 17);
  G.rings = []; G.drones = []; G.pickups = []; G.missiles = []; G.particles = []; G.texts = []; G.tracers = [];
  let x = 0, y = 95;
  for (let i = 0; i < RINGS_PER_COURSE; i++) {
    x = clamp(x + (rnd() - 0.5) * 150, -150, 150);
    y = clamp(y + (rnd() - 0.5) * 85, 42, 185);
    G.rings.push({ x, y, z: 420 + i * 265, r: 27, hit: false, missed: false, id: i });
  }
  const m = mission();
  const nDrones = G.demo ? 5 : (m ? m.drones : 8);
  for (let i = 0; i < nDrones; i++) {
    G.drones.push({
      x: (rnd() - 0.5) * 260, y: 60 + rnd() * 120, z: 900 + i * (14000 / Math.max(1, nDrones)) + rnd() * 500,
      hp: G.missionIdx >= 7 ? 3 : 2, maxHp: G.missionIdx >= 7 ? 3 : 2,
      phase: rnd() * 6.28, alive: true, shootT: 1.5 + rnd() * 2, vx: (rnd() - 0.5) * 14,
    });
  }
  for (let i = 0; i < 22; i++) {
    const p = PICKUPS[i % PICKUPS.length];
    G.pickups.push({ ...p, x: (rnd() - 0.5) * 240, y: 50 + rnd() * 130, z: 800 + i * 680 + rnd() * 300, taken: false, phase: rnd() * 6.28 });
  }
}

function resetPlane() {
  G.plane = { x: 0, y: 95, z: 0, heading: 0, pitch: 0, roll: 0, speed: 95, throttle: 0.62,
    hull: craft().hull, maxHull: craft().hull, fuel: 100, missiles: craft().missiles, stalled: false };
  G.score = 0; G.combo = 0; G.bestCombo = 0; G.ringsHit = 0; G.bullseyes = 0; G.kills = 0; G.nearMiss = 0;
  G.elapsed = 0; G.lock = null; G.shake = 0; G.rollAnim = 0; G.rollCd = 0; G.goalMet = false;
}

function startMission(idx, free = false) {
  G.missionIdx = idx; G.free = free; G.demo = false;
  G.biomeIdx = free ? 0 : MISSIONS[idx].biome;
  resetPlane(); buildCourse(SEED);
  G.timeLeft = free ? Infinity : MISSIONS[idx].time;
  G.mode = 'fly';
  show(null);
  toast(free ? 'FREE FLIGHT' : MISSIONS[idx].name.toUpperCase());
  initAudio();
}
function startDemo() {
  G.demo = true; G.free = false; G.biomeIdx = SHOT === 'night' ? 3 : 0;
  if (SHOT === 'night') G.missionIdx = 6;
  resetPlane(); buildCourse(SEED);
  G.plane.z = 2600; G.plane.x = -18; G.plane.y = 104; G.plane.roll = 0.55; G.plane.speed = 132;
  G.score = 8450; G.combo = 5; G.bestCombo = 5; G.ringsHit = 6; G.bullseyes = 4; G.kills = 3;
  G.timeLeft = 96;
  // Stage a ring dead ahead and drones in frame for the cover shot.
  const ahead = G.rings.find((r) => r.z > G.plane.z + 200);
  if (ahead) { ahead.x = G.plane.x + 14; ahead.y = G.plane.y + 8; ahead.z = G.plane.z + 330; }
  G.drones.slice(0, 3).forEach((d, i) => {
    d.x = G.plane.x + [-95, 85, 150][i]; d.y = G.plane.y + [26, 40, -6][i];
    d.z = G.plane.z + [430, 560, 820][i]; d.alive = true;
  });
  G.lock = G.drones[1];
}

function show(id) {
  for (const s of ['screen-title', 'screen-how', 'screen-pause', 'screen-end'])
    $(s).classList.toggle('hidden', s !== id);
}
let toastTimer = 0;
function toast(msg, ms = 1900) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}
function floatText(x, y, text, color = '#fde68a', size = 26) {
  G.texts.push({ x, y, text, color, size, t: 0 });
}
function burst(x, y, z, color, n = 26, spread = 26) {
  for (let i = 0; i < n; i++)
    G.particles.push({ x, y, z, vx: (Math.random() - 0.5) * spread, vy: (Math.random() - 0.5) * spread,
      vz: (Math.random() - 0.5) * spread, t: 0, life: 0.7 + Math.random() * 0.8, color, size: 2 + Math.random() * 4 });
}

// ---------- update ----------
function goalProgress() {
  const m = mission(); if (!m) return { cur: G.ringsHit, need: Infinity, label: 'Free flight' };
  const g = m.goal;
  const cur = g.type === 'rings' ? G.ringsHit : g.type === 'drones' ? G.kills :
    g.type === 'score' ? G.score : Math.floor(G.plane.z);
  const label = { rings: `Rings ${cur}/${g.n}`, drones: `Drones down ${cur}/${g.n}`,
    score: `Score ${cur.toLocaleString()}/${g.n.toLocaleString()}`, distance: `Distance ${cur}/${g.n} m` }[g.type];
  return { cur, need: g.n, label };
}

function endRun(met, reason) {
  G.mode = 'end'; G.goalMet = met; G.endReason = reason;
  setEngine(0, 0, false);
  const hullPct = Math.max(0, G.plane.hull / G.plane.maxHull);
  const grade = gradeFor(G.score, met, hullPct);
  if (!G.free) {
    const key = String(G.missionIdx);
    if (met) save.done[key] = grade;
    if (G.score > (save.best[key] || 0)) save.best[key] = G.score;
    persist(); renderHangar();
  }
  $('end-title').textContent = met ? '★ MISSION COMPLETE' : 'MISSION FAILED';
  $('end-grade').textContent = met ? grade : '✕';
  $('end-grade').style.color = met ? '#fbbf24' : '#f87171';
  const rows = [
    ['Result', reason], ['Score', G.score.toLocaleString()],
    ['Rings', `${G.ringsHit}  (${G.bullseyes} bullseye)`], ['Drones down', G.kills],
    ['Best combo', '×' + (1 + G.bestCombo)], ['Near misses', G.nearMiss],
    ['Hull remaining', Math.max(0, Math.round(hullPct * 100)) + '%'],
    ['Time', G.elapsed.toFixed(1) + ' s'], ['Distance', Math.floor(G.plane.z).toLocaleString() + ' m'],
  ];
  $('end-stats').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
  $('btn-next').style.display = !G.free && G.missionIdx < MISSIONS.length - 1 ? '' : 'none';
  show('screen-end');
  if (met) sfx.win(); else sfx.lose();
}

function damage(n, why) {
  if (G.demo) return;
  G.plane.hull -= n; G.shake = Math.min(14, G.shake + n * 0.35);
  sfx.hit();
  if (G.plane.hull <= 0) { burst(G.plane.x, G.plane.y, G.plane.z + 30, '#f97316', 60, 40); sfx.boom(); endRun(false, why || 'Hull destroyed'); }
}

function fireMissile() {
  const p = G.plane;
  if (p.missiles <= 0) { toast('NO MISSILES — find +MSL', 1100); return; }
  if (!G.lock || !G.lock.alive) { toast('NO LOCK — press F', 1100); return; }
  p.missiles--;
  G.missiles.push({ x: p.x, y: p.y - 2, z: p.z + 12, vx: 0, vy: 0, vz: p.speed + 60, target: G.lock, t: 0 });
  sfx.fire();
}
function acquireLock() {
  const p = G.plane;
  const cands = G.drones.filter((d) => d.alive && d.z > p.z + 40 && d.z < p.z + 1500)
    .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  G.lock = cands[0] || null;
  if (G.lock) { sfx.lock(); toast('🎯 LOCKED', 700); } else toast('NO DRONE IN RANGE', 900);
}

function update(dt) {
  const p = G.plane; if (!p) return;
  const prev = { x: p.x, y: p.y, z: p.z };
  let input = { turn: 0, climb: 0, throttleDelta: 0, boost: false, brake: false };
  if (G.demo) {
    // Autopilot: chase the next ring, gently.
    const next = G.rings.find((r) => !r.hit && !r.missed && r.z > p.z);
    if (next) {
      input.turn = clamp((next.x - p.x) / 55, -0.8, 0.8);
      input.climb = clamp((next.y - p.y) / 45, -0.7, 0.7);
    }
    input.boost = SHOT === 'cover' || SHOT === 'night';
    if (SHOT === 'cover' || SHOT === 'night') input.turn = 0.52;
  } else if (G.mode === 'fly') {
    input.turn = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0);
    input.climb = (keys.has('arrowup') || keys.has('w') ? 1 : 0) - (keys.has('arrowdown') || keys.has('s') ? 1 : 0);
    if (mouse) {
      input.turn = clamp((mouse.x - W / 2) / 260, -1, 1);
      input.climb = clamp((H * 0.55 - mouse.y) / 220, -1, 1);
    }
    input.boost = keys.has('shift');
    input.brake = keys.has('control');
    input.throttleDelta = (keys.has('=') || keys.has('+') ? 0.7 : 0) - (keys.has('-') || keys.has('_') ? 0.7 : 0);
  }
  const wind = G.demo ? 0 : Math.sin(G.elapsed * 0.35) * biome().wind;
  const events = stepFlight(p, input, craft(), dt, wind);
  G.windNow = wind;
  if (G.mode === 'fly' && !G.demo) {
    G.elapsed += dt;
    if (G.timeLeft !== Infinity) G.timeLeft -= dt;
    // Grand Tour biome shifts
    if (G.missionIdx === 10 && !G.free) G.biomeIdx = Math.min(4, Math.floor(p.z / 1800));
    if (events.includes('stall') && Math.random() < dt * 2) sfx.alarm();
    // Terrain collision
    const ground = terrainHeight(biome(), p.x, p.z);
    if (p.y < ground + 5) {
      if (p.speed > 150 || p.y < ground - 6) { endRun(false, 'Crashed into terrain'); return; }
      p.y = ground + 5; damage(16 * dt * 4, 'Terrain strike');
      toast('⚠ TERRAIN!', 800);
    }
    if (G.timeLeft <= 0) { const g = goalProgress(); endRun(g.cur >= g.need, g.cur >= g.need ? 'Objective complete' : 'Time expired'); return; }
    const g = goalProgress();
    if (!G.free && g.cur >= g.need) { endRun(true, 'Objective complete'); return; }
    if (p.fuel <= 0 && p.speed < 40 && p.y < ground + 30) { endRun(false, 'Out of fuel — forced landing'); return; }
  }
  if (G.rollAnim > 0) G.rollAnim = Math.max(0, G.rollAnim - dt * 1.7);
  G.rollCd = Math.max(0, G.rollCd - dt);
  G.shake = Math.max(0, G.shake - dt * 26);

  // Rings
  for (const r of G.rings) {
    if (r.hit || r.missed || r.z < prev.z - 5) continue;
    const res = ringPass(prev, p, r);
    if (res === 'none') continue;
    if (res === 'pass' || res === 'bullseye') {
      r.hit = true; if (!G.demo) G.ringsHit++;
      if (!G.demo) { G.combo++; G.bestCombo = Math.max(G.bestCombo, G.combo); }
      const golden = r.id % 5 === 4;
      const pts = (res === 'bullseye' ? 500 : 300) * (1 + Math.min(G.combo, 9) * 0.25) * (golden ? 3 : 1);
      if (!G.demo) G.score += Math.round(pts);
      if (golden) { sfx.bullseye(); floatText(W / 2, H * 0.32, `★ GOLDEN RING +${Math.round(pts)}`, '#fbbf24', 36); }
      else if (res === 'bullseye') { if (!G.demo) G.bullseyes++; sfx.bullseye(); floatText(W / 2, H * 0.34, `BULLSEYE +${Math.round(pts)}`, '#fde68a', 34); }
      else { sfx.ring(G.combo); floatText(W / 2, H * 0.36, `+${Math.round(pts)}  COMBO ×${1 + G.combo}`, '#a7f3d0', 26); }
      burst(r.x, r.y, r.z, golden || res === 'bullseye' ? '#fbbf24' : '#34d399', golden ? 40 : 22, 30);
      p.fuel = Math.min(100, p.fuel + (golden ? 8 : 2));
    } else if (res === 'near') {
      r.missed = true; if (!G.demo) G.nearMiss++;
      if (!G.demo) G.score += 120;
      floatText(W / 2, H * 0.36, 'NEAR MISS +120', '#fca5a5', 24); sfx.miss();
    } else {
      r.missed = true;
      if (G.combo >= 3) floatText(W / 2, H * 0.36, 'COMBO LOST', '#f87171', 24);
      if (!G.demo) G.combo = 0; sfx.miss();
    }
  }
  // Recycle course in free flight / demo so it never ends
  const last = G.rings[G.rings.length - 1];
  if (last && p.z > last.z - 4000 && (G.free || G.demo)) {
    const rnd = Math.random;
    G.rings.push({ x: clamp(last.x + (rnd() - 0.5) * 150, -150, 150),
      y: clamp(last.y + (rnd() - 0.5) * 85, 42, 185), z: last.z + 265, r: 27, hit: false, missed: false, id: last.id + 1 });
  }
  // Drones
  for (const d of G.drones) {
    if (!d.alive) continue;
    d.x += Math.sin(G.elapsed * 0.9 + d.phase) * 9 * dt + d.vx * dt * 0.2;
    d.y += Math.cos(G.elapsed * 1.3 + d.phase) * 6 * dt;
    const dz = d.z - p.z;
    if (!G.demo && G.mode === 'fly' && G.missionIdx >= 3 && dz > 60 && dz < 620) {
      d.shootT -= dt;
      if (d.shootT <= 0) {
        d.shootT = 2.1 + Math.random() * 1.4;
        G.tracers.push({ x: d.x, y: d.y, z: d.z, t: 0, hitRoll: Math.random() });
      }
    }
    if (!G.demo && Math.abs(dz) < 14 && Math.hypot(d.x - p.x, d.y - p.y) < 16) {
      d.alive = false; burst(d.x, d.y, d.z, '#f97316', 40, 36); sfx.boom();
      damage(22, 'Mid-air collision');
    }
  }
  if (G.lock && (!G.lock.alive || G.lock.z < p.z - 30)) G.lock = null;
  if (G.lock) { G.lockBeep -= dt; if (G.lockBeep <= 0) { G.lockBeep = 0.55; if (!G.demo) sfx.lock(); } }
  // Missiles
  for (const ms of G.missiles) {
    ms.t += dt;
    const t = ms.target;
    if (t && t.alive) {
      const dx = t.x - ms.x, dy = t.y - ms.y, dz = t.z - ms.z;
      const dist = Math.hypot(dx, dy, dz) || 1, spd = 330;
      ms.vx = lerp(ms.vx, dx / dist * spd, dt * 4.5);
      ms.vy = lerp(ms.vy, dy / dist * spd, dt * 4.5);
      ms.vz = lerp(ms.vz, dz / dist * spd, dt * 4.5);
      if (dist < 20) {
        ms.dead = true; t.hp--;
        burst(t.x, t.y, t.z, '#fbbf24', 30, 34);
        if (t.hp <= 0) {
          t.alive = false; if (!G.demo) G.kills++;
          if (!G.demo) G.score += 800;
          burst(t.x, t.y, t.z, '#f97316', 55, 44); sfx.boom();
          floatText(W / 2, H * 0.3, 'DRONE DOWN +800', '#fca5a5', 30);
          if (G.lock === t) G.lock = null;
        } else { sfx.hit(); floatText(W / 2, H * 0.32, 'HIT!', '#fde68a', 24); }
      }
    }
    ms.x += ms.vx * dt; ms.y += ms.vy * dt; ms.z += ms.vz * dt;
    if (ms.t > 6) ms.dead = true;
    if (Math.random() < 0.85) G.particles.push({ x: ms.x, y: ms.y, z: ms.z, vx: 0, vy: 0, vz: 0,
      t: 0, life: 0.55, color: '#e2e8f0', size: 3 });
  }
  G.missiles = G.missiles.filter((m) => !m.dead);
  // Tracers (drone fire)
  for (const tr of G.tracers) {
    tr.t += dt;
    tr.x = lerp(tr.x, p.x, dt * 2.6); tr.y = lerp(tr.y, p.y, dt * 2.6); tr.z -= 260 * dt;
    if (tr.z <= p.z + 6 && !tr.done) {
      tr.done = true;
      const dodged = G.rollAnim > 0.15 || tr.hitRoll < 0.42;
      if (!dodged) damage(7, 'Shot down by drones');
      else floatText(W / 2 + 130, H * 0.42, G.rollAnim > 0.15 ? 'ROLLED CLEAR!' : 'missed you', '#a7f3d0', 19);
    }
  }
  G.tracers = G.tracers.filter((t) => !t.done && t.t < 3);
  // Pickups
  for (const pk of G.pickups) {
    if (pk.taken) continue;
    if (Math.abs(pk.z - p.z) < 16 && Math.hypot(pk.x - p.x, pk.y - p.y) < 24) {
      pk.taken = true; sfx.pickup();
      if (pk.kind === 'repair') { p.hull = Math.min(p.maxHull, p.hull + 30); floatText(W / 2, H * 0.4, '+30 HULL', '#6ee7b7', 26); }
      if (pk.kind === 'fuel') { p.fuel = Math.min(100, p.fuel + 45); floatText(W / 2, H * 0.4, '+FUEL', '#fdba74', 26); }
      if (pk.kind === 'missiles') { p.missiles += 4; floatText(W / 2, H * 0.4, '+4 MISSILES', '#93c5fd', 26); }
      if (pk.kind === 'star') { if (!G.demo) G.score += 500; floatText(W / 2, H * 0.4, '★ +500', '#fde68a', 28); }
      burst(pk.x, pk.y, pk.z, pk.color, 18, 22);
    }
  }
  for (const pt of G.particles) { pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt; pt.vy -= 9 * dt; }
  G.particles = G.particles.filter((pt) => pt.t < pt.life);
  for (const t of G.texts) { t.t += dt; t.y -= 34 * dt; }
  G.texts = G.texts.filter((t) => t.t < 1.5);
  setEngine(p.throttle, p.speed, G.mode === 'fly' && !G.demo);
}

// ---------- render ----------
function project(x, y, z) {
  const p = G.plane, dz = z - p.z;
  if (dz < 6) return null;
  const s = FOCAL / dz;
  return {
    x: W / 2 + (x - p.x - p.heading * dz * 0.62) * s,
    y: H * 0.44 + p.pitch * 150 - (y - (p.y + 16)) * s,
    s, dz,
  };
}
function hash(n) { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); }
function mixFog(color, t) {
  // t: 0 near, 1 far. Blend toward biome fog via globalAlpha overlay trick:
  return color;
}

function drawSky(b) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, b.sky[0]); g.addColorStop(0.55, b.sky[1]); g.addColorStop(1, b.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const p = G.plane;
  if (b.night > 0.2) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * b.night})`;
    for (let i = 0; i < 130; i++) {
      const sx = (hash(i * 3.1) * W * 1.4 - p.heading * 160 - p.x * 0.4 + W) % W;
      const sy = hash(i * 7.7) * H * 0.45;
      ctx.globalAlpha = (0.35 + hash(i) * 0.65) * b.night;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
  // Sun / moon
  const sunX = W * 0.76 - p.heading * 220, sunY = H * 0.2 + p.pitch * 120;
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
  sg.addColorStop(0, b.sun); sg.addColorStop(0.25, b.sun + 'cc'); sg.addColorStop(1, 'transparent');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sunX, sunY, 130, 0, 7); ctx.fill();
  ctx.fillStyle = b.sun; ctx.beginPath(); ctx.arc(sunX, sunY, b.night ? 26 : 34, 0, 7); ctx.fill();
  // Distant ridge silhouettes (parallax)
  for (const [layer, alpha, amp, base] of [[0, 0.35, 90, 0.52], [1, 0.55, 60, 0.56]]) {
    ctx.fillStyle = b.rock; ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.moveTo(0, H * base + 80);
    for (let sx = 0; sx <= W; sx += 32) {
      const wx = sx + p.x * (1.2 + layer) + p.heading * 500 + layer * 900;
      const y = H * base - Math.abs(Math.sin(wx * 0.004 + layer * 2)) * amp - Math.sin(wx * 0.013) * 22 + p.pitch * 130;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(W, H * base + 90); ctx.closePath(); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawTerrain(b) {
  const p = G.plane;
  const rows = [];
  for (let dz = 1050; dz > 34; dz *= 0.86) rows.push(dz);
  rows.push(30);
  const cols = [];
  for (let x = -300; x <= 300; x += 37.5) cols.push(x);
  const camY = p.y + 16, horizon = H * 0.44 + p.pitch * 150;
  const pt = (x, dz) => {
    const z = p.z + dz, h = terrainHeight(b, x, z), s = FOCAL / dz;
    return { x: W / 2 + (x - p.x - p.heading * dz * 0.62) * s, y: horizon - (h - camY) * s, h, s };
  };
  for (let ri = 0; ri < rows.length - 1; ri++) {
    const dzFar = rows[ri], dzNear = rows[ri + 1];
    for (let ci = 0; ci < cols.length - 1; ci++) {
      const a = pt(cols[ci], dzFar), bb = pt(cols[ci + 1], dzFar);
      const c = pt(cols[ci + 1], dzNear), d = pt(cols[ci], dzNear);
      const hAvg = (a.h + bb.h + c.h + d.h) / 4;
      let col = hAvg > 68 ? b.high : hAvg > 34 ? b.mid : hAvg > 9 ? b.low : b.water;
      if (b.id === 'neon') col = (ci + ri) % 2 ? '#1b1440' : '#221a52';
      ctx.fillStyle = col; ctx.globalAlpha = 0.86 + hash(ri * 17.3 + ci * 3.1 + Math.floor(p.z / 265)) * 0.14;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(bb.x, bb.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      // fog wash on far rows
      const fogA = clamp((dzFar - 520) / 650, 0, 0.8);
      if (fogA > 0.02) { ctx.fillStyle = b.fog; ctx.globalAlpha = fogA; ctx.fill(); ctx.globalAlpha = 1; }
      if (b.id === 'neon' && ci % 3 === 0) {
        ctx.strokeStyle = 'rgba(34,211,238,0.35)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(d.x, d.y); ctx.stroke();
      }
    }
    // Decorations on this row: trees or neon towers
    const dz = dzNear, zRow = Math.floor((p.z + dz) / 55);
    for (let ci = 0; ci < cols.length; ci++) {
      const x = cols[ci], hsh = hash(zRow * 31 + ci * 7.3);
      if (Math.abs(x) < 55) continue; // keep the flight corridor clear
      const base = pt(x, dz);
      if (base.x < -80 || base.x > W + 80) continue;
      if (b.id === 'neon') {
        if (hsh < 0.42) continue;
        const bh = (24 + hsh * 58) * base.s, bw = 14 * base.s;
        ctx.fillStyle = hsh > 0.8 ? '#34256e' : '#241a52';
        ctx.fillRect(base.x - bw / 2, base.y - bh, bw, bh);
        ctx.fillStyle = hsh > 0.65 ? '#22d3ee' : '#f0abfc';
        ctx.fillRect(base.x - bw / 2, base.y - bh, bw, Math.max(1.5, 2.2 * base.s));
        if (base.s > 0.55) {
          ctx.fillStyle = 'rgba(253,224,71,0.9)';
          for (let wy = 0; wy < 6; wy++) for (let wx = 0; wx < 3; wx++)
            if (hash(zRow + ci * 13 + wy * 3 + wx) > 0.45)
              ctx.fillRect(base.x - bw / 2 + 2 + wx * bw / 3, base.y - bh + 6 + wy * bh / 7, Math.max(1.4, 2 * base.s), Math.max(1.4, 2.6 * base.s));
        }
      } else if (hsh > 0.55 && base.h < 90) {
        const th = (13 + hsh * 12) * base.s, tw = 7 * base.s;
        ctx.fillStyle = b.tree;
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - th); ctx.lineTo(base.x - tw / 2, base.y); ctx.lineTo(base.x + tw / 2, base.y);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(base.x, base.y - th * 1.35); ctx.lineTo(base.x - tw / 3, base.y - th * 0.45); ctx.lineTo(base.x + tw / 3, base.y - th * 0.45);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  // Clouds
  for (let i = 0; i < 14; i++) {
    const cz = ((i * 613 + 400 - p.z % 8600) + 8600) % 8600;
    if (cz < 120 || cz > 2400) continue;
    const cx = (hash(i * 9.1) - 0.5) * 700, cy = 190 + hash(i * 4.3) * 130;
    const pr = project(cx, cy, p.z + cz); if (!pr) continue;
    const r = 46 * pr.s * 2.2;
    ctx.fillStyle = b.night ? 'rgba(76,60,140,0.5)' : 'rgba(255,255,255,0.75)';
    for (const [ox, oy, rr] of [[0, 0, 1], [-0.7, 0.15, 0.7], [0.7, 0.12, 0.75], [0.1, -0.3, 0.65]]) {
      ctx.beginPath(); ctx.ellipse(pr.x + ox * r, pr.y + oy * r * 0.4, r * rr, r * rr * 0.36, 0, 0, 7); ctx.fill();
    }
  }
}

function drawRing(r, isNext) {
  const pr = project(r.x, r.y, r.z); if (!pr || pr.dz > 1600) return;
  const rad = r.r * pr.s;
  const pulse = 1 + Math.sin(performance.now() / 240) * 0.045;
  ctx.save();
  ctx.globalAlpha = clamp(1.25 - pr.dz / 1500, 0.25, 1);
  const golden = r.id % 5 === 4;
  ctx.shadowColor = golden ? '#f59e0b' : isNext ? '#fbbf24' : '#34d399'; ctx.shadowBlur = golden || isNext ? 30 : 12;
  ctx.strokeStyle = golden ? '#f59e0b' : isNext ? '#fbbf24' : 'rgba(52,211,153,0.85)';
  ctx.lineWidth = Math.max(2, rad * 0.14);
  ctx.beginPath(); ctx.arc(pr.x, pr.y, rad * pulse, 0, 7); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1, rad * 0.045);
  ctx.beginPath(); ctx.arc(pr.x, pr.y, rad * pulse * 0.86, 0, 7); ctx.stroke();
  // chevrons pointing in
  ctx.fillStyle = isNext ? '#fde68a' : '#a7f3d0';
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + performance.now() / 900;
    const cx = pr.x + Math.cos(a) * rad * 1.18, cy = pr.y + Math.sin(a) * rad * 1.18;
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.6, rad * 0.07), 0, 7); ctx.fill();
  }
  if (isNext && pr.dz > 60) {
    ctx.fillStyle = '#fff'; ctx.font = `800 ${clamp(rad * 0.42, 12, 30)}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillText(golden ? `★ GOLDEN ${Math.round(pr.dz)}m` : `${Math.round(pr.dz)}m`, pr.x, pr.y - rad - 12);
  }
  ctx.restore();
}

function drawDrone(d) {
  const pr = project(d.x, d.y, d.z); if (!pr || pr.dz > 1700) return;
  const s = clamp(pr.s, 0.12, 3.2), bob = Math.sin(performance.now() / 300 + d.phase) * 3 * s;
  ctx.save(); ctx.translate(pr.x, pr.y + bob);
  // rotor blur
  ctx.strokeStyle = 'rgba(226,232,240,0.55)'; ctx.lineWidth = 2 * s;
  for (const ox of [-26, 26]) { ctx.beginPath(); ctx.ellipse(ox * s, -12 * s, 17 * s, 3.4 * s, 0, 0, 7); ctx.stroke(); }
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 3.4 * s;
  ctx.beginPath(); ctx.moveTo(-26 * s, -10 * s); ctx.lineTo(26 * s, -10 * s); ctx.stroke();
  // body
  const bg = ctx.createLinearGradient(0, -14 * s, 0, 16 * s);
  bg.addColorStop(0, '#64748b'); bg.addColorStop(0.5, '#334155'); bg.addColorStop(1, '#0f172a');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(0, 0, 21 * s, 14 * s, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.4 * s; ctx.stroke();
  // angry eye
  const blink = Math.sin(performance.now() / 160 + d.phase) > -0.6;
  ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
  ctx.shadowColor = '#ef4444'; ctx.shadowBlur = blink ? 16 * s : 0;
  ctx.beginPath(); ctx.arc(0, 1 * s, 6.4 * s, 0, 7); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(-2 * s, -1 * s, 2 * s, 0, 7); ctx.fill();
  // gun pods
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(-19 * s, 8 * s, 7 * s, 12 * s); ctx.fillRect(12 * s, 8 * s, 7 * s, 12 * s);
  ctx.restore();
  // hp pips + lock box
  if (pr.dz < 1100) {
    const wdt = 44 * s;
    ctx.fillStyle = 'rgba(15,23,42,0.7)'; ctx.fillRect(pr.x - wdt / 2, pr.y - 34 * s, wdt, 5 * s + 2);
    ctx.fillStyle = '#f87171'; ctx.fillRect(pr.x - wdt / 2, pr.y - 34 * s, wdt * d.hp / d.maxHp, 5 * s + 2);
  }
  if (G.lock === d) {
    const r = 46 * s, t = performance.now() / 200;
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.6;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4 + Math.sin(t) * 0.08;
      const cx = pr.x + Math.cos(a) * r, cy = pr.y + Math.sin(a) * r;
      ctx.beginPath();
      ctx.moveTo(cx - Math.sign(Math.cos(a)) * 13, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - Math.sign(Math.sin(a)) * 13);
      ctx.stroke();
    }
    ctx.fillStyle = '#fca5a5'; ctx.font = '800 13px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`LOCK ${Math.round(pr.dz)}m`, pr.x, pr.y + r + 18);
  }
}

function drawPickup(pk) {
  const pr = project(pk.x, pk.y + Math.sin(performance.now() / 380 + pk.phase) * 3, pk.z);
  if (!pr || pr.dz > 1400) return;
  const s = clamp(pr.s, 0.15, 2.6);
  ctx.save(); ctx.translate(pr.x, pr.y);
  ctx.shadowColor = pk.color; ctx.shadowBlur = 20 * s;
  ctx.fillStyle = 'rgba(10,15,34,0.85)';
  ctx.strokeStyle = pk.color; ctx.lineWidth = 2.4 * s;
  const wdt = 34 * s, hgt = 22 * s;
  ctx.beginPath(); ctx.roundRect(-wdt / 2, -hgt / 2, wdt, hgt, 6 * s); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0; ctx.fillStyle = pk.color;
  ctx.font = `900 ${clamp(11 * s, 8, 26)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(pk.label, 0, 1);
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}

function drawPlane() {
  const p = G.plane, c = craft();
  const cx = W / 2 + p.roll * 46, cy = H * 0.74 - p.pitch * 66;
  const scale = 1 + clamp((p.speed - 95) / 500, -0.06, 0.16);
  ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale);
  const barrel = G.rollAnim > 0 ? (1 - G.rollAnim) * Math.PI * 2 * G.rollDir : 0;
  ctx.rotate(-p.roll * 0.72 + barrel);
  // engine flames
  const boost = keys.has('shift') || (G.demo && SHOT);
  for (const ox of [-13, 13]) {
    const fl = (boost ? 66 : 30) + Math.random() * 16 + p.throttle * 14;
    const fg = ctx.createLinearGradient(0, 34, 0, 34 + fl);
    fg.addColorStop(0, 'rgba(255,255,255,0.95)'); fg.addColorStop(0.3, boost ? 'rgba(56,189,248,0.9)' : 'rgba(251,191,36,0.9)');
    fg.addColorStop(1, 'transparent');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(ox - 6, 34); ctx.lineTo(ox + 6, 34); ctx.lineTo(ox, 34 + fl); ctx.closePath(); ctx.fill();
  }
  // wings (swept, seen from behind-above)
  for (const dir of [-1, 1]) {
    const wg = ctx.createLinearGradient(0, 0, dir * 150, 30);
    wg.addColorStop(0, c.trim); wg.addColorStop(0.55, c.color); wg.addColorStop(1, '#1e293b');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(dir * 12, -6); ctx.lineTo(dir * 148, 34); ctx.lineTo(dir * 152, 46);
    ctx.lineTo(dir * 58, 30); ctx.lineTo(dir * 16, 34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
    // wingtip light
    ctx.fillStyle = dir < 0 ? '#ef4444' : '#22c55e';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(dir * 149, 40, 4.4, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    // tail fins
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.moveTo(dir * 8, 26); ctx.lineTo(dir * 52, 48); ctx.lineTo(dir * 54, 56); ctx.lineTo(dir * 10, 42); ctx.closePath(); ctx.fill();
  }
  // fuselage
  const fg2 = ctx.createLinearGradient(-24, 0, 24, 0);
  fg2.addColorStop(0, '#334155'); fg2.addColorStop(0.32, c.trim); fg2.addColorStop(0.55, '#f8fafc'); fg2.addColorStop(1, '#334155');
  ctx.fillStyle = fg2;
  ctx.beginPath(); ctx.ellipse(0, 2, 23, 52, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  // racing stripe + canopy
  ctx.fillStyle = c.color; ctx.fillRect(-4.5, -48, 9, 88);
  const cg = ctx.createRadialGradient(-4, -26, 2, 0, -20, 24);
  cg.addColorStop(0, '#e0f2fe'); cg.addColorStop(0.5, '#38bdf8'); cg.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.ellipse(0, -20, 12.5, 23, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.4; ctx.stroke();
  // vertical stabiliser
  ctx.fillStyle = c.color;
  ctx.beginPath(); ctx.moveTo(0, 18); ctx.lineTo(0, 52); ctx.lineTo(13, 58); ctx.lineTo(4, 30); ctx.closePath(); ctx.fill();
  ctx.restore();
  // contrails
  if (Math.random() < 0.75 && G.mode !== 'end')
    for (const dir of [-1, 1])
      G.particles.push({ x: p.x + dir * 13, y: p.y - 1, z: p.z - 4, vx: 0, vy: -1.5, vz: 0,
        t: 0, life: 0.8, color: 'rgba(255,255,255,0.8)', size: 2.6 });
}

function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(8,13,30,0.62)';
  ctx.strokeStyle = 'rgba(125,211,252,0.5)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
}
function bar(x, y, w, frac, color, label, val) {
  ctx.fillStyle = '#cbd5e1'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
  ctx.fillStyle = 'rgba(30,41,59,0.9)'; ctx.beginPath(); ctx.roundRect(x, y, w, 13, 6); ctx.fill();
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), 13, 6); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '800 12px system-ui'; ctx.textAlign = 'right';
  ctx.fillText(val, x + w, y - 4); ctx.textAlign = 'left';
}

function drawHUD() {
  const p = G.plane, m = mission();
  ctx.textBaseline = 'alphabetic';
  // top-left: mission objective
  panel(16, 14, 300, 74);
  ctx.fillStyle = '#7dd3fc'; ctx.font = '800 13px system-ui';
  ctx.fillText(G.free ? 'FREE FLIGHT' : `MISSION ${G.missionIdx + 1} · ${m.name.toUpperCase()}`, 30, 38);
  ctx.fillStyle = '#fde68a'; ctx.font = '900 21px system-ui';
  ctx.fillText(goalProgress().label, 30, 64);
  ctx.fillStyle = '#94a3b8'; ctx.font = '600 12px system-ui';
  ctx.fillText(`${biome().name} · ${craft().name}`, 30, 81);
  // top-right: score / combo / time
  panel(W - 316, 14, 300, 74);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff'; ctx.font = '900 30px system-ui';
  ctx.fillText(G.score.toLocaleString(), W - 32, 48);
  ctx.fillStyle = G.combo >= 3 ? '#fbbf24' : '#94a3b8'; ctx.font = '800 15px system-ui';
  ctx.fillText(`COMBO ×${1 + G.combo}`, W - 32, 70);
  ctx.fillStyle = G.timeLeft < 20 ? '#f87171' : '#a7f3d0'; ctx.font = '800 15px system-ui'; ctx.textAlign = 'left';
  ctx.fillText(G.timeLeft === Infinity ? '∞' : `⏱ ${Math.max(0, Math.ceil(G.timeLeft))}s`, W - 300, 70);
  ctx.textAlign = 'left';
  // compass
  panel(W / 2 - 190, 14, 380, 40);
  const headingDeg = ((p.heading * 57.3 + 360) % 360);
  ctx.save(); ctx.beginPath(); ctx.roundRect(W / 2 - 190, 14, 380, 40, 10); ctx.clip();
  ctx.font = '800 14px system-ui'; ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = Math.round((headingDeg + d + 360) % 360);
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg);
    ctx.fillStyle = deg % 90 === 0 ? '#fbbf24' : '#cbd5e1';
    ctx.fillText(label, W / 2 + d * 3.1, 40);
    ctx.fillRect(W / 2 + d * 3.1 - 1, 44, 2, 6);
  }
  ctx.restore();
  ctx.fillStyle = '#f87171';
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 14); ctx.lineTo(W / 2 + 7, 14); ctx.lineTo(W / 2, 24); ctx.closePath(); ctx.fill();
  ctx.textAlign = 'left';
  // speed tape (left) & altitude tape (right)
  const tape = (x, value, unit, label, color) => {
    panel(x, H / 2 - 130, 86, 260);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, H / 2 - 130, 86, 260, 10); ctx.clip();
    ctx.font = '700 13px system-ui'; ctx.textAlign = 'center';
    for (let v = Math.floor((value - 90) / 20) * 20; v < value + 110; v += 20) {
      const y = H / 2 + (value - v) * 1.35;
      ctx.fillStyle = '#94a3b8'; ctx.fillText(String(v), x + 43, y + 4);
      ctx.fillRect(x + 8, y - 1, 12, 2); ctx.fillRect(x + 66, y - 1, 12, 2);
    }
    ctx.restore();
    ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x + 6, H / 2 - 19, 74, 38, 8); ctx.fill();
    ctx.fillStyle = '#0b1020'; ctx.font = '900 21px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(value)), x + 43, H / 2 + 7);
    ctx.fillStyle = '#cbd5e1'; ctx.font = '700 11px system-ui';
    ctx.fillText(`${label} ${unit}`, x + 43, H / 2 - 108);
    ctx.textAlign = 'left';
  };
  tape(16, p.speed * 3.6, 'km/h', 'SPEED', p.stalled ? '#f87171' : '#7dd3fc');
  tape(W - 102, p.y * 3, 'm', 'ALT', '#a7f3d0');
  // artificial horizon mini
  ctx.save(); ctx.translate(W / 2 - 310, H - 82);
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, 7); ctx.clip();
  ctx.rotate(-p.roll * 0.8);
  ctx.fillStyle = '#2563eb'; ctx.fillRect(-60, -60 + p.pitch * 55, 120, 60);
  ctx.fillStyle = '#92400e'; ctx.fillRect(-60, p.pitch * 55, 120, 60);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-60, p.pitch * 55); ctx.lineTo(60, p.pitch * 55); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(125,211,252,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(W / 2 - 310, H - 82, 44, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(W / 2 - 336, H - 82); ctx.lineTo(W / 2 - 318, H - 82);
  ctx.moveTo(W / 2 - 302, H - 82); ctx.lineTo(W / 2 - 284, H - 82); ctx.stroke();
  // bottom-left bars
  panel(16, H - 128, 262, 112);
  bar(30, H - 96, 234, p.hull / p.maxHull, p.hull / p.maxHull < 0.3 ? '#ef4444' : '#22c55e', 'HULL', Math.max(0, Math.round(p.hull)));
  bar(30, H - 62, 234, p.fuel / 100, p.fuel < 25 ? '#ef4444' : '#f59e0b', 'FUEL', Math.round(p.fuel) + '%');
  ctx.fillStyle = '#cbd5e1'; ctx.font = '700 12px system-ui';
  ctx.fillText('MISSILES', 30, H - 30);
  ctx.font = '15px system-ui';
  ctx.fillText('🚀'.repeat(Math.min(p.missiles, 10)) + (p.missiles > 10 ? ` +${p.missiles - 10}` : ''), 108, H - 30);
  // radar
  const rx = W - 118, ry = H - 118, rr = 92;
  ctx.fillStyle = 'rgba(8,20,16,0.72)'; ctx.strokeStyle = 'rgba(74,222,128,0.6)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(rx, ry, rr, 0, 7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(74,222,128,0.28)';
  for (const f of [0.33, 0.66]) { ctx.beginPath(); ctx.arc(rx, ry, rr * f, 0, 7); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(rx - rr, ry); ctx.lineTo(rx + rr, ry); ctx.moveTo(rx, ry - rr); ctx.lineTo(rx, ry + rr); ctx.stroke();
  const sweep = (performance.now() / 1400) % (Math.PI * 2);
  ctx.strokeStyle = 'rgba(74,222,128,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + Math.cos(sweep) * rr, ry + Math.sin(sweep) * rr); ctx.stroke();
  const blip = (x, z, color, r = 3.4) => {
    const dx = (x - p.x) / 260 * rr, dy = -(z - p.z) / 1600 * rr;
    if (Math.hypot(dx, dy) > rr - 4) return;
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(rx + dx, ry + dy, r, 0, 7); ctx.fill();
  };
  const nextRing = G.rings.find((r) => !r.hit && !r.missed && r.z > p.z);
  if (nextRing) blip(nextRing.x, nextRing.z, '#fbbf24', 4.6);
  for (const d of G.drones) if (d.alive) blip(d.x, d.z, '#ef4444');
  for (const pk of G.pickups) if (!pk.taken) blip(pk.x, pk.z, pk.color, 2.6);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(rx, ry - 8); ctx.lineTo(rx - 5.5, ry + 6); ctx.lineTo(rx + 5.5, ry + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#86efac'; ctx.font = '700 10px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('RADAR', rx, ry + rr + 14); ctx.textAlign = 'left';
  // centre reticle + objective arrow
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.47, 17, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 30, H * 0.47); ctx.lineTo(W / 2 - 20, H * 0.47);
  ctx.moveTo(W / 2 + 20, H * 0.47); ctx.lineTo(W / 2 + 30, H * 0.47);
  ctx.moveTo(W / 2, H * 0.47 - 30); ctx.lineTo(W / 2, H * 0.47 - 20);
  ctx.stroke();
  ctx.fillStyle = '#f87171'; ctx.beginPath(); ctx.arc(W / 2, H * 0.47, 2.6, 0, 7); ctx.fill();
  if (nextRing) {
    const pr = project(nextRing.x, nextRing.y, nextRing.z);
    if (pr && (pr.x < 60 || pr.x > W - 60 || pr.y < 60 || pr.y > H - 60)) {
      const ax = clamp(pr.x, 70, W - 70), ay = clamp(pr.y, 90, H - 110);
      const ang = Math.atan2(pr.y - H / 2, pr.x - W / 2);
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -13); ctx.lineTo(-12, 13); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  // warnings
  ctx.textAlign = 'center';
  if (p.stalled && G.mode === 'fly') {
    ctx.fillStyle = Math.sin(performance.now() / 120) > 0 ? '#ef4444' : '#fca5a5';
    ctx.font = '900 34px system-ui'; ctx.fillText('⚠ STALL — DIVE!', W / 2, H * 0.24);
  } else if (p.fuel < 18 && G.mode === 'fly') {
    ctx.fillStyle = '#f59e0b'; ctx.font = '900 26px system-ui';
    ctx.fillText('⚠ LOW FUEL', W / 2, H * 0.24);
  } else if (Math.abs(G.windNow || 0) > 7 && G.mode === 'fly') {
    ctx.fillStyle = '#bae6fd'; ctx.font = '800 19px system-ui';
    ctx.fillText(`🌬 CROSSWIND ${G.windNow > 0 ? '→' : '←'} ${Math.abs(G.windNow).toFixed(0)} m/s`, W / 2, H * 0.24);
  }
  ctx.textAlign = 'left';
  // floating texts
  for (const t of G.texts) {
    ctx.globalAlpha = clamp(1.5 - t.t, 0, 1);
    ctx.fillStyle = t.color; ctx.font = `900 ${t.size}px system-ui`; ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 8;
    ctx.fillText(t.text, t.x, t.y);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'left';
  // low-hull vignette
  if (p.hull / p.maxHull < 0.32 && G.mode === 'fly') {
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.75);
    vg.addColorStop(0, 'transparent');
    vg.addColorStop(1, `rgba(220,38,38,${0.34 + Math.sin(performance.now() / 220) * 0.12})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }
}

function render() {
  const b = biome();
  ctx.save();
  if (G.shake > 0.2) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  drawSky(b);
  drawTerrain(b);
  // world objects far → near
  const objs = [];
  const nextRing = G.rings.find((r) => !r.hit && !r.missed && r.z > G.plane.z);
  for (const r of G.rings) if (!r.hit && !r.missed && r.z > G.plane.z) objs.push({ z: r.z, f: () => drawRing(r, r === nextRing) });
  for (const d of G.drones) if (d.alive && d.z > G.plane.z - 20) objs.push({ z: d.z, f: () => drawDrone(d) });
  for (const pk of G.pickups) if (!pk.taken && pk.z > G.plane.z) objs.push({ z: pk.z, f: () => drawPickup(pk) });
  objs.sort((a, c) => c.z - a.z).forEach((o) => o.f());
  // missiles + tracers + particles
  for (const ms of G.missiles) {
    const pr = project(ms.x, ms.y, ms.z); if (!pr) continue;
    ctx.fillStyle = '#f8fafc'; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, clamp(4.5 * pr.s, 2, 9), 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  }
  for (const tr of G.tracers) {
    const pr = project(tr.x, tr.y, tr.z); if (!pr) continue;
    ctx.strokeStyle = '#f87171'; ctx.lineWidth = 2.6; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(pr.x + (W / 2 - pr.x) * 0.06, pr.y + (H * 0.66 - pr.y) * 0.06); ctx.stroke();
    ctx.shadowBlur = 0;
  }
  for (const pt of G.particles) {
    const pr = project(pt.x, pt.y, pt.z); if (!pr) continue;
    ctx.globalAlpha = clamp(1 - pt.t / pt.life, 0, 1) * 0.9;
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pr.x, pr.y, clamp(pt.size * pr.s, 0.8, 11), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // boost speed lines
  if ((keys.has('shift') && G.mode === 'fly') || (G.demo && SHOT)) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const a = hash(i * 3.7 + Math.floor(performance.now() / 90)) * Math.PI * 2;
      const r0 = 240 + hash(i * 9.2) * 260;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0 * 0.62);
      ctx.lineTo(W / 2 + Math.cos(a) * (r0 + 64), H / 2 + Math.sin(a) * (r0 + 64) * 0.62);
      ctx.stroke();
    }
  }
  drawPlane();
  ctx.restore();
  if (G.mode === 'fly') drawHUD();
}

// ---------- hangar UI ----------
function renderHangar() {
  $('craft-row').innerHTML = AIRCRAFT.map((c, i) => `
    <div class="craft ${i === G.craftIdx ? 'sel' : ''}" data-craft="${i}">
      <div class="plane" style="color:${c.color}">✈</div>
      <div class="name">${c.name}</div><div class="role">${c.role}</div>
      <div class="desc">${c.desc}</div>
      <div class="bars">SPEED<div class="bar"><i style="width:${c.speed / 1.4 * 100}%"></i></div>
      AGILITY<div class="bar"><i style="width:${c.agility / 1.45 * 100}%"></i></div>
      HULL<div class="bar"><i style="width:${c.hull / 1.55}%"></i></div></div>
    </div>`).join('');
  $('mission-grid').innerHTML = MISSIONS.map((m, i) => `
    <div class="mission ${i === G.missionIdx ? 'sel' : ''}" data-mission="${i}">
      <div class="num">MISSION ${i + 1} ${save.done[i] ? `<span class="done">✓ ${save.done[i]}</span>` : ''}</div>
      <b>${m.name}</b><div class="best">${BIOMES[m.biome].name}${save.best[i] ? ' · best ' + save.best[i].toLocaleString() : ''}</div>
    </div>`).join('');
  $('mission-brief').textContent = `🎯 ${MISSIONS[G.missionIdx].brief}  (${MISSIONS[G.missionIdx].time}s)`;
  const doneCount = Object.keys(save.done).length;
  $('campaign-line').textContent = doneCount ? `Campaign: ${doneCount}/12 missions complete` : '';
  document.querySelectorAll('[data-craft]').forEach((el) =>
    el.addEventListener('click', () => { G.craftIdx = Number(el.dataset.craft); initAudio(); renderHangar(); }));
  document.querySelectorAll('[data-mission]').forEach((el) =>
    el.addEventListener('click', () => { G.missionIdx = Number(el.dataset.mission); renderHangar(); }));
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k === ' ' ? 'space' : k);
  if (k === 'm') toast(toggleMute() ? '🔇 MUTED' : '🔊 SOUND ON', 900);
  if (G.mode === 'fly') {
    if (k === 'f') acquireLock();
    if (k === ' ') fireMissile();
    if (k === 'r' && G.rollCd <= 0) {
      G.rollAnim = 1; G.rollDir = keys.has('a') || keys.has('arrowleft') ? -1 : 1; G.rollCd = 1.6;
      G.score += 25; floatText(W / 2, H * 0.42, 'BARREL ROLL +25', '#bae6fd', 21);
    }
    if (k === 'p' || k === 'escape') { G.mode = 'pause'; show('screen-pause'); setEngine(0, 0, false); }
  } else if (G.mode === 'pause' && (k === 'p' || k === 'escape')) {
    G.mode = 'fly'; show(null);
  } else if (G.mode === 'title' && k === 'enter') startMission(G.missionIdx);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase() === ' ' ? 'space' : e.key.toLowerCase()));
cv.addEventListener('pointerdown', (e) => {
  initAudio();
  if (G.mode === 'fly') mouse = { x: e.clientX / innerWidth * W, y: e.clientY / innerHeight * H };
});
addEventListener('pointermove', (e) => {
  if (mouse) mouse = { x: e.clientX / innerWidth * W, y: e.clientY / innerHeight * H };
});
addEventListener('pointerup', () => { mouse = null; });

$('btn-launch').addEventListener('click', () => startMission(G.missionIdx));
$('btn-free').addEventListener('click', () => startMission(0, true));
$('btn-how').addEventListener('click', () => show('screen-how'));
$('btn-close-how').addEventListener('click', () => show('screen-title'));
$('btn-resume').addEventListener('click', () => { G.mode = 'fly'; show(null); });
$('btn-restart').addEventListener('click', () => startMission(G.missionIdx, G.free));
$('btn-quit').addEventListener('click', () => { G.mode = 'title'; startDemo(); show('screen-title'); renderHangar(); });
$('btn-retry').addEventListener('click', () => startMission(G.missionIdx, G.free));
$('btn-next').addEventListener('click', () => startMission(Math.min(MISSIONS.length - 1, G.missionIdx + 1)));
$('btn-hangar').addEventListener('click', () => { G.mode = 'title'; startDemo(); show('screen-title'); renderHangar(); });

// ---------- boot / shots ----------
renderHangar();
startDemo();
if (SHOT === 'cover' || SHOT === 'night') { G.mode = 'fly'; show(null); }
else if (SHOT === 'victory') {
  G.mode = 'fly'; show(null);
  G.plane.z = 5600; G.score = 12480; G.ringsHit = 16; G.bullseyes = 7; G.kills = 6; G.bestCombo = 8; G.elapsed = 118.4;
  endRun(true, 'Objective complete');
} else { G.mode = 'title'; show('screen-title'); }

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0.001, 0.05);
  last = now;
  if (G.mode === 'fly' || G.mode === 'title') update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hooks (headless smoke tests drive the real game through these).
window.__wingforge = { G, startMission, acquireLock, fireMissile, goalProgress };
