import {createOpeningGame,openingGameCore} from "../src/pvp-match-core.mjs";
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand} from "../src/pvp-headless-tactical.mjs";
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {CHARACTERS} from '../../js/character-database.js';
import {UnitRuntimeEngine} from '../../js/unit-runtime-engine.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {MODEL_ROUTES,GROUND_GAIT,selectMotion} from '../../js/roster-battle-routes.js';
const base=new URL('../../assets/actors/pilot/',import.meta.url);
function parse(id,suffix){const b=readFileSync(new URL(id+suffix+'.glb',base));assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);return JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));}
function stats(j){const p=j.nodes.filter(n=>Number.isInteger(n.mesh)).flatMap(n=>j.meshes[n.mesh].primitives);return{tris:p.reduce((n,p)=>n+j.accessors[p.indices].count/3,0),vertices:p.reduce((n,p)=>n+j.accessors[p.attributes.POSITION].count,0),prims:p.length};}
test('mounted guard is mobile tank not an imperial charge unit; actual six-cell reach, unchanged weapon and guard',()=>{
 const map={width:15,height:15,objects:[],tiles:Array.from({length:225},(_,i)=>({x:i%15,y:Math.floor(i/15),terrain:'PLAIN',elevation:0,waterDepth:0}))};
 globalThis.SkillDatabase=SkillDatabase;
 const u=UnitRuntimeEngine.create({id:'mounted-guard',characterId:'church_heavy_knight',team:'P',x:7,y:7,map});
 assert.equal(u.character.combat.move,6);assert.equal(u.character.combat.hp,300);assert.equal(u.character.combat.def,96);
 assert.equal(u.character.combat.atk,82);
 assert.ok(CHARACTERS.church_heavy_knight.passives.includes('CHURCH_OATH_GUARD'));
 assert.ok(!CHARACTERS.church_heavy_knight.passives.includes('RIDING'));
 assert.equal(TacticalEngine.chargeFormationRule(u),null);
 const cells=TacticalEngine.reachable(map,[u],u);assert.ok(cells.has('13,7'));assert.ok(!cells.has('14,7'));
 map.tiles.find(t=>t.x===12&&t.y===7).terrain='WALL';assert.ok(!TacticalEngine.reachable(map,[u],u).has('13,7'));
});
test('mounted route uses existing locomotion and new mounted attack guard; no biped gait',()=>{
 const spec=MODEL_ROUTES.church_heavy_knight;assert.equal(GROUND_GAIT.church_heavy_knight,undefined);assert.equal(spec.quadrupedWater,'mount');assert.ok(spec.keepModelOnUnsupportedCombat);
 const u={characterId:'church_heavy_knight',verticalMode:'GROUND'};
 assert.equal(selectMotion(spec,u,'IDLE'),'Idle');assert.equal(selectMotion(spec,u,'WALK'),'Gallop');assert.equal(selectMotion(spec,u,'ATTACK',{skillId:'church_heavy_slash',type:'UNIT_ANIMATION',sequence:1}),'MountedGreatsword');assert.equal(selectMotion(spec,u,'BLOCK'),'MountedGuard');
 assert.equal(selectMotion(spec,u,'DEATH'),null); // shared procedural death preserves mounted actor
});
for(const suffix of ['','-mobile512','-mobile512-rgba','-uastc'])test('same mounted hierarchy and lower geometry budget: '+(suffix||'desktop'),()=>{
 const j=parse('church_heavy_knight',suffix),i=parse('imperial_cavalry',suffix),a=stats(j),b=stats(i);
 assert.equal(j.skins.length,2);assert.equal(j.skins.reduce((n,s)=>n+s.joints.length,0),i.skins.reduce((n,s)=>n+s.joints.length,0));
 assert.ok(a.tris<b.tris,JSON.stringify({a,b}));assert.ok(a.vertices<b.vertices,JSON.stringify({a,b}));assert.ok(a.prims<=b.prims,JSON.stringify({a,b}));
 assert.ok(j.nodes.some(n=>n.name==='mounted-seat-on-Torso2'));assert.ok(j.nodes.some(n=>n.name==='rider:greatsword'&&Number.isInteger(n.mesh)));assert.ok(j.materials.some(m=>m.name==='CT2_Barding_ForgedSteel'));
 for(const clip of ['Idle','Gallop','MountedGreatsword','MountedGuard'])assert.ok(j.animations.some(a=>a.name===clip));
 for(const a of j.animations.filter(a=>a.name.startsWith('Mounted'))){
  assert.ok(a.channels.some(c=>j.nodes[c.target.node].name.startsWith('rider:hand_')));
  assert.ok(!a.channels.some(c=>/^rider:(thigh|calf|foot|pelvis|root)/.test(j.nodes[c.target.node].name)));
 }
 for(const im of j.images){if(im.uri)assert.ok(existsSync(new URL(im.uri,base)),im.uri);}
 if(suffix==='-mobile512-rgba')for(const im of j.images){assert.match(im.uri,/^shared-512-rgba\/[0-9a-f]{32}\.png$/);const p=readFileSync(new URL(im.uri,base));assert.ok(Math.max(p.readUInt32BE(16),p.readUInt32BE(20))<=512);}
});

test('real canonical PVP deployment and next-round mounted movement use server authority',()=>{
 let g=createOpeningGame({decks:[Array(20).fill('church_heavy_knight_card'),Array(20).fill('imperial_swordsman_card')],serverSeed:1234});
 for(const seat of [0,1])g=openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(g);
 const p=g.battlefield.deploymentPoints.find(p=>p.owner==='PLAYER').area[0];
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'DEPLOY_CARD',cardId:'church_heavy_knight_card',x:p.x,y:p.y},0).accepted,true);
 const u=g.units.find(u=>u.character?.id==='church_heavy_knight');assert.ok(u);
 resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 assert.throws(()=>resolveCanonicalPlayerCommand(g,{type:'MOVE_UNIT',unitId:u.id,x:p.x+1,y:p.y},0),{code:'UNIT_CANNOT_MOVE'});
 for(const [type,seat] of [['END_TACTICAL_PHASE',0],['END_CARD_PHASE',1],['END_TACTICAL_PHASE',1],['END_CARD_PHASE',0]])resolveCanonicalPlayerCommand(g,{type},seat);
 const dest=[...TacticalEngine.reachable(g.battlefield.map,g.units,u)].find(([k,c])=>c>3);
 assert.ok(dest,'at least one legal move exceeds former MOV 3 budget');
 const [x,y]=dest[0].split(',').map(Number);
 assert.equal(resolveCanonicalPlayerCommand(g,{type:'MOVE_UNIT',unitId:u.id,x,y},0).accepted,true);
 assert.equal(u.moved,true);
 assert.deepEqual([u.x,u.y],[x,y]);
});
