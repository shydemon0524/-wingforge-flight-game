import assert from 'node:assert';
import { BIOMES, AIRCRAFT, MISSIONS, RINGS_PER_COURSE } from './game/src/data.js';
import { stepFlight, ringPass, terrainHeight, gradeFor, mulberry32 } from './game/src/flight.js';
assert.equal(BIOMES.length, 5); assert.equal(MISSIONS.length, 12);
assert.equal(AIRCRAFT.length, 4); assert.equal(RINGS_PER_COURSE, 60);
for (const m of MISSIONS) { assert.ok(BIOMES[m.biome]); assert.ok(m.goal.n > 0); assert.ok(m.time >= 140); }
// flight: boost accelerates, climb bleeds, stall at low speed
const s = { x:0,y:100,z:0,heading:0,pitch:0,roll:0,speed:90,throttle:0.6,fuel:100 };
for (let i=0;i<300;i++) stepFlight(s,{turn:0,climb:0,boost:true},AIRCRAFT[0],1/60);
assert.ok(s.speed > 125 && s.z > 500, 'boost accelerates forward');
const slow = { x:0,y:100,z:0,heading:0,pitch:0,roll:0,speed:20,throttle:0,fuel:100 };
assert.ok(stepFlight(slow,{turn:0,climb:1,brake:true},AIRCRAFT[0],1/60).includes('stall'));
// banking moves laterally
const bank = { x:0,y:100,z:0,heading:0,pitch:0,roll:0,speed:110,throttle:0.6,fuel:100 };
for (let i=0;i<180;i++) stepFlight(bank,{turn:1,climb:0},AIRCRAFT[0],1/60);
assert.ok(bank.x > 40, 'banking turns');
// ring pass classification
const ring = { x:0,y:100,z:500,r:27 };
assert.equal(ringPass({x:0,y:100,z:490},{x:0,y:100,z:510},ring),'bullseye');
assert.equal(ringPass({x:20,y:100,z:490},{x:20,y:100,z:510},ring),'pass');
assert.equal(ringPass({x:34,y:100,z:490},{x:34,y:100,z:510},ring),'near');
assert.equal(ringPass({x:90,y:100,z:490},{x:90,y:100,z:510},ring),'miss');
assert.equal(ringPass({x:0,y:100,z:400},{x:0,y:100,z:450},ring),'none');
// terrain deterministic + walls rise
assert.equal(terrainHeight(BIOMES[1],50,1000), terrainHeight(BIOMES[1],50,1000));
assert.ok(terrainHeight(BIOMES[1],290,1000) > terrainHeight(BIOMES[1],0,1000) + 30);
assert.equal(gradeFor(15000,true,1),'S'); assert.equal(gradeFor(100,false,1),'—');
const r = mulberry32(7); assert.ok(r() !== r());
console.log('engine.test: all assertions passed');
