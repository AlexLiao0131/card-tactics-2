import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';import {writeFileSync} from 'node:fs';
const mode='hammer';const root=process.cwd();
const imp=p=>import(pathToFileURL(root+'/'+p));
const {createOpeningGame,openingGameCore}=await imp('cloudflare-pvp/src/pvp-match-core.mjs');
const {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand}=await imp('cloudflare-pvp/src/pvp-headless-tactical.mjs');
const {withCanonicalEngines}=await imp('cloudflare-pvp/src/pvp-engine-context.mjs');
const {projectCanonicalRendererSnapshot}=await imp('cloudflare-pvp/src/pvp-headless-presentation.mjs');
const {pvpAuthoritativeMatchCore:core}=await imp('cloudflare-pvp/src/pvp-authoritative-match-core.mjs');
const {MODEL_ROUTES,GROUND_GAIT,selectMotion,sampleMotionPhase}=await imp('js/roster-battle-routes.js');

const player='imperial_hammer';
const deck=Array(20).fill('imperial_swordsman_card');
const routes={smash:'Imperial_Hammer_TwoHandHorizontal'};
const results=[];
for(const [skillId,clip] of Object.entries(routes)){
 let g=createOpeningGame({decks:[deck,deck],serverSeed:1234});
 for(const seat of [0,1])openingGameCore.reduce(g,{type:'KEEP_OPENING_HAND'},{seat});
 beginCanonicalPlayerCardPhase(g);resolveCanonicalPlayerCommand(g,{type:'END_CARD_PHASE'},0);
 const map=g.battlefield.map;map.objects=[];g.units.length=0;
 for(const t of map.tiles)Object.assign(t,{terrain:'PLAIN',dryTerrain:'PLAIN',elevation:0,waterDepth:0,waterSurfaceZ:null,snowDepth:0,iceThickness:0});
 withCanonicalEngines(g,e=>{
  for(const [id,team,char,x,y] of [['actor','P',player,5,5],['ally','P','imperial_archer',4,5],['target','E','imperial_swordsman',6,5]]){
   const u=e.unitRuntime.create({id,team,characterId:char,x,y,map,cores:g.battlefield.cores});
   assert.ok(u);delete u._runtimeMap;g.units.push(u);Object.assign(u,{z:0,facing:'E',acted:false,moved:false,waited:false});
  }
 });
 const before=projectCanonicalRendererSnapshot(g,0,1);
 let rev=2;const actor=g.units[0],target=g.units[2],hp=target.hp,mana=actor.mana;
 const cast={type:'DECLARE_ATTACK',attackerId:'actor',targetId:'target',skillId};
 core.reduce(g,cast,{seat:0,revision:rev++});
 if(g.phase==='PVP_REACTION_PENDING')core.reduce(g,{type:'REACT_ATTACK',reaction:'ACCEPT'},{seat:1,revision:rev++});
 const event=g.lastPresentation.events.find(e=>e.type==='UNIT_ANIMATION'&&e.unitId==='actor'&&e.skillId===skillId);
 assert.ok(event,skillId+' actual event not emitted; '+JSON.stringify(g.lastPresentation.events));
 const after=projectCanonicalRendererSnapshot(g,0,rev);
 const visible=after.presentation.battleEvents.find(e=>e.sequence===event.sequence);
 assert.ok(visible,skillId+' actual seat receipt missing');
 const rendered=after.units.find(x=>x.id==='actor');
 assert.equal(selectMotion(MODEL_ROUTES[player],rendered,event.state,event,GROUND_GAIT[player]),clip);
 assert.equal(sampleMotionPhase(MODEL_ROUTES[player],event.state,event,.5,rendered),.57);
 results.push({id:'actor',skillId,clip,beforeSnapshot:before,afterSnapshot:after,event,before:{hp,mana},after:{hp:g.units[2]?.hp,mana:g.units[0].mana}});
 console.log(mode,skillId,clip,event.sequence,hp,g.units[2]?.hp,mana,g.units[0].mana);
}
writeFileSync(process.argv[2]||'hammer-fixtures.json',JSON.stringify(results));

