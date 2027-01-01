import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';import {writeFileSync} from 'node:fs';
const root=process.cwd(),imp=p=>import(pathToFileURL(root+'/'+p));
const {createOpeningGame,openingGameCore}=await imp('cloudflare-pvp/src/pvp-match-core.mjs');
const {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand}=await imp('cloudflare-pvp/src/pvp-headless-tactical.mjs');
const {withCanonicalEngines}=await imp('cloudflare-pvp/src/pvp-engine-context.mjs');
const {pvpAuthoritativeMatchCore:core}=await imp('cloudflare-pvp/src/pvp-authoritative-match-core.mjs');
const deck=Array(20).fill('imperial_swordsman_card'),out=[];
for(const [source,skill,target,seat] of [
 ['imperial_spearman','thrust','imperial_swordsman',0],
 ['imperial_hammer','smash','imperial_heavy_guard',1],
 ['imperial_spearman','thrust','imperial_mage',1]
]){
 const g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const s of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat:s});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 const team=seat===0?'P':'E',other=seat===0?'E':'P';
 withCanonicalEngines(g,e=>{
  for(const [id,t,char,x,y,face] of [['actor',team,source,5,5,'E'],['target',other,target,6,5,'W']]){
   const u=e.unitRuntime.create({id,team:t,characterId:char,x,y,map,cores:g.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;g.units.push(u);Object.assign(u,{z:0,facing:face,acted:false,moved:false,waited:false});
  }
 });
 if(seat===1){
  const change=resolveCanonicalPlayerCommand(g,{type:'END_TACTICAL_PHASE'},0);assert.ok(change?.accepted!==false);
  const end=resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},1);assert.ok(end?.accepted!==false);
 }
 const before=core.project(g,seat),actor=before.units.find(u=>u.id==='actor');
 assert.ok(actor.aimOptions.some(a=>a.type==='DECLARE_ATTACK'&&a.skillId===skill&&a.attackForecasts?.target));
 const attack=core.reduce(g,{type:'DECLARE_ATTACK',attackerId:'actor',targetId:'target',skillId:skill},{seat,revision:2});
 assert.equal(attack.accepted,true);assert.equal(g.phase,'PVP_REACTION_PENDING');
 const defender=core.project(g,1-seat);assert.ok(defender.reactionOptions);assert.equal(defender.reactionOptions.attackerId,'actor');
 const observer=core.project(g,seat);assert.equal(observer.reactionOptions,null);
 out.push({seat,source,skill,target,attack:actor.aimOptions.find(a=>a.skillId===skill&&a.type==='DECLARE_ATTACK').attackForecasts.target,reaction:defender.reactionOptions.forecast});
 console.log('CANONICAL',seat,before.phase,defender.phase,defender.reactionOptions.choices);
}
writeFileSync(process.argv[2],JSON.stringify(out,null,2));
