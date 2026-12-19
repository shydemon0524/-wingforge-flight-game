// WINGFORGE data: 5 biomes, 12 missions, 4 aircraft. Pure data, no DOM.

export const BIOMES = [
  { id:'coast', name:'Dawn Coast', sky:['#2b6cb0','#f6ad55','#fed7aa'], sun:'#fff3c4', fog:'#fbd9a8',
    low:'#2f855a', mid:'#48bb78', high:'#9ae6b4', rock:'#744210', water:'#2b6cb0', accent:'#f6e05e',
    amp:26, rough:1.0, tree:'#276749', building:'#4a5568', night:0, wind:2 },
  { id:'canyon', name:'Ember Canyon', sky:['#7b341e','#dd6b20','#fbd38d'], sun:'#fffaf0', fog:'#f6c48b',
    low:'#9c4221', mid:'#c05621', high:'#ed8936', rock:'#652b19', water:'#b7791f', accent:'#faf089',
    amp:44, rough:1.5, tree:'#744210', building:'#744210', night:0, wind:5 },
  { id:'peaks', name:'Frost Peaks', sky:['#2a4365','#90cdf4','#ebf8ff'], sun:'#ffffff', fog:'#dbeafe',
    low:'#4a6b8a', mid:'#a0c4e8', high:'#ffffff', rock:'#2d3748', water:'#63b3ed', accent:'#90cdf4',
    amp:58, rough:1.8, tree:'#2f5233', building:'#4a5568', night:0, wind:8 },
  { id:'neon', name:'Neon Night City', sky:['#0b0620','#2d1b69','#6b21a8'], sun:'#f0abfc', fog:'#3b2a6d',
    low:'#171233', mid:'#241a4d', high:'#372a6e', rock:'#120c2e', water:'#1e3a8a', accent:'#22d3ee',
    amp:10, rough:0.6, tree:'#134e4a', building:'#1e1b4b', night:1, wind:3 },
  { id:'storm', name:'Storm Isles', sky:['#1a202c','#4a5568','#a0aec0'], sun:'#e2e8f0', fog:'#8fa3b8',
    low:'#285e61', mid:'#319795', high:'#81e6d9', rock:'#2d3748', water:'#2c5282', accent:'#f6e05e',
    amp:34, rough:1.3, tree:'#234e52', building:'#2d3748', night:0.35, wind:13 },
];

export const AIRCRAFT = [
  { id:'kestrel', name:'KESTREL', role:'Trainer · forgiving', speed:1.0, agility:1.0, hull:100, missiles:8,  color:'#e53e3e', trim:'#fed7d7', desc:'Balanced starter. Wide stall margin.' },
  { id:'falcon',  name:'FALCON',  role:'Interceptor · fast',  speed:1.22, agility:1.15, hull:80,  missiles:12, color:'#2b6cb0', trim:'#bee3f8', desc:'+22% cruise, sharper turns, thinner hull.' },
  { id:'albatross',name:'ALBATROSS',role:'Hauler · tough',    speed:0.88, agility:0.82, hull:150, missiles:6,  color:'#b7791f', trim:'#fefcbf', desc:'Armoured cargo frame. Shrugs off hits.' },
  { id:'wraith',  name:'WRAITH',  role:'Prototype · wild',    speed:1.35, agility:1.4,  hull:65,  missiles:16, color:'#6b21a8', trim:'#e9d5ff', desc:'Blistering and twitchy. Experts only.' },
];

// 12 missions. goal: {type:'rings'|'drones'|'score'|'distance', n}
export const MISSIONS = [
  { name:'First Light',        biome:0, goal:{type:'rings',n:8},    time:150, drones:0,  brief:'Thread 8 checkpoint rings over Dawn Coast.' },
  { name:'Coast Patrol',       biome:0, goal:{type:'drones',n:4},   time:150, drones:6,  brief:'Down 4 rogue drones. Lock on with F, fire with Space.' },
  { name:'Canyon Run',         biome:1, goal:{type:'rings',n:12},   time:140, drones:2,  brief:'12 rings through Ember Canyon. Mind the walls.' },
  { name:'Ember Ambush',       biome:1, goal:{type:'drones',n:7},   time:150, drones:10, brief:'7 drones in the canyon. They shoot back now.' },
  { name:'Thin Air',           biome:2, goal:{type:'rings',n:14},   time:150, drones:3,  brief:'14 rings among Frost Peaks. Wind is real here.' },
  { name:'Peak Interception',  biome:2, goal:{type:'score',n:6000}, time:150, drones:12, brief:'Score 6,000 any way you can: rings, drones, near misses.' },
  { name:'Neon Slalom',        biome:3, goal:{type:'rings',n:16},   time:140, drones:4,  brief:'16 rings between the towers of Neon Night City.' },
  { name:'City Defence',       biome:3, goal:{type:'drones',n:10},  time:160, drones:14, brief:'10 drones over the city. Watch the rooftops.' },
  { name:'Storm Breaker',      biome:4, goal:{type:'rings',n:16},   time:150, drones:6,  brief:'16 rings through the Storm Isles crosswind.' },
  { name:'Eye of the Storm',   biome:4, goal:{type:'drones',n:12},  time:170, drones:16, brief:'12 drones in the storm. Hull management is the game.' },
  { name:'Grand Tour',         biome:0, goal:{type:'distance',n:9000}, time:180, drones:10, brief:'Fly 9,000 m. The biome shifts every 1,800 m.' },
  { name:'Wingforge Crown',     biome:3, goal:{type:'score',n:12000}, time:180, drones:18, brief:'12,000 points in Neon Night City. The final exam.' },
];

export const RINGS_PER_COURSE = 60;
export const PICKUPS = [
  { kind:'repair', label:'+HULL', color:'#48bb78' },
  { kind:'fuel',   label:'+FUEL', color:'#ed8936' },
  { kind:'missiles',label:'+MSL', color:'#4299e1' },
  { kind:'star',   label:'★ 500', color:'#f6e05e' },
];
