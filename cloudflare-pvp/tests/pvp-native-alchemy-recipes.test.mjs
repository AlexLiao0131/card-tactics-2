import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningGame,openingGameCore} from '../src/pvp-match-core.mjs';
import {beginCanonicalPlayerCardPhase,resolveCanonicalPlayerCommand,tacticalDebugProjection,
  experimentalTacticalCore} from '../src/pvp-headless-tactical.mjs';
import {withCanonicalEngines} from '../src/pvp-engine-context.mjs';
import {createAuthoritySession,commitAuthorityCommand} from '../src/battle-authority.mjs';
import {PVP_COMMAND_PROTOCOL} from '../../shared/pvp-command-contract.mjs';
import {ResourceEngine} from '../../js/resource-engine.js';
import {SkillDatabase} from '../../js/skill-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';

const deck=['alchemist_card',...Array(19).fill('imperial_swordsman_card')];
function fixture(){
 let game=createOpeningGame({decks:[deck,deck],serverSeed:123});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 beginCanonicalPlayerCardPhase(game);
 const map=game.battlefield.map,center={x:6,y:5};
 map.objects=map.objects.filter(o=>Math.abs(o.x-center.x)+Math.abs(o.y-center.y)>4);
 for(const tile of map.tiles.filter(t=>Math.abs(t.x-center.x)+Math.abs(t.y-center.y)<=4)){
   Object.assign(tile,{terrain:'PLAIN',elevation:0,height:0,waterDepth:0,iceThickness:0,snowDepth:0,river:false,ford:false});
 }
 game.units=[];
 let caster,ally,enemy;
 withCanonicalEngines(game,e=>{
   const spawn=(id,characterId,team,x,y)=>{
     const u=e.unitRuntime.create({id,characterId,team,x,y,map,cores:game.battlefield.cores});
     assert.ok(u);delete u._runtimeMap;game.units.push(u);return u;
   };
   caster=spawn('chemist','alchemist','P',5,5);
   ally=spawn('wounded','imperial_swordsman','P',6,4);
   enemy=spawn('foe','imperial_swordsman','E',8,5);
   ally.hp-=100;
 });
 resolveCanonicalPlayerCommand(game,{type:'END_CARD_PHASE'},0);
 return {game,map,caster,ally,enemy,center};
}
const owned=game=>tacticalDebugProjection(game,0).units.find(u=>u.id==='chemist');
const heal=(variantId='NORMAL',targetId='wounded')=>({type:'CAST_EFFECT_SKILL',unitId:'chemist',
  skillId:'alchemy_healing_potion',variantId,targetId});
const material=(kind,quality='NORMAL',affinity='NONE')=>({kind,quality,affinity,amount:1});
const execute=(g,a)=>resolveCanonicalPlayerCommand(g,a,0);

test('PvP move harvest opens the authored recipe, cancel removes it, and casting pays once',()=>{
 const {game,map,caster,ally,center}=fixture();
 map.objects.push({id:'pvp-test-herbs',type:'BUSH',x:center.x,y:center.y,blocksMovement:false});
 assert.equal(owned(game).effectSkills.some(s=>s.id==='alchemy_healing_potion'),false);
 const move={type:'MOVE_UNIT',unitId:'chemist',...center};
 execute(game,move);
 assert.equal(ResourceEngine.materialCount(caster,'HERB'),1);
 let projection=owned(game);
 const potion=projection.effectSkills.find(s=>s.id==='alchemy_healing_potion'&&s.variantId==='NORMAL');
 assert.ok(potion?.usable);
 assert.ok(projection.aimOptions.some(a=>a.skillId===potion.id&&a.variantId==='NORMAL'&&
   a.actionableTiles.some(t=>t.x===ally.x&&t.y===ally.y)));
 const other=tacticalDebugProjection(game,1).units.find(u=>u.id==='chemist');
 assert.equal(other?.effectSkills,undefined);
 assert.equal(other?.aimOptions,undefined);
 execute(game,{type:'CANCEL_MOVE',unitId:'chemist'});
 assert.equal(ResourceEngine.materialCount(caster,'HERB'),0);
 assert.equal(owned(game).effectSkills.some(s=>s.id==='alchemy_healing_potion'),false);
 execute(game,move);
 assert.equal(ResourceEngine.materialCount(caster,'HERB'),1);

 // The official enclosing authority keeps the pending move/inventory intact
 // after an invalid cast, rather than committing a partially applied draft.
 let session=createAuthoritySession({initialState:game,core:experimentalTacticalCore});
 const send=(id,action)=>commitAuthorityCommand({session,seat:0,envelope:{
   protocol:PVP_COMMAND_PROTOCOL,baseRevision:session.revision,commandId:id,action},
   core:experimentalTacticalCore});
 assert.throws(()=>send('alchemy-illegal-one',heal('NOT_A_RECIPE')),{code:'FULL_SKILL_ORCHESTRATION_REQUIRED'});
 assert.throws(()=>send('alchemy-illegal-two',heal('NORMAL','foe')),{code:'ILLEGAL_EFFECT_TARGET'});
 assert.throws(()=>send('alchemy-illegal-three',heal('NORMAL','chemist')),{code:'ALCHEMY_HP_FULL'});
 assert.equal(ResourceEngine.materialCount(session.state.units.find(u=>u.id==='chemist'),'HERB'),1);
 assert.equal(session.state.pendingMove.unitId,'chemist');
 const previousHp=session.state.units.find(u=>u.id==='wounded').hp;
 const {nextSession}=send('alchemy-normal-heal',heal());session=nextSession;
 const after=session.state.units.find(u=>u.id==='chemist');
 assert.ok(session.state.units.find(u=>u.id==='wounded').hp>previousHp);
 assert.equal(ResourceEngine.materialCount(after,'HERB'),0);
 assert.equal(ResourceEngine.value(after,'alchemyRune'),1);
 assert.equal(after.mana,0);
 assert.equal(after.acted,true);
 assert.equal(after._alchemyHarvestUndo,undefined);
 assert.equal(session.state.pendingMove,null);
});

test('PvP explosion uses the selected elemental material; full rune exposes real terrain conversion',()=>{
 const {game,map,caster,enemy}=fixture();
 const basic=SkillDatabase.get('alchemy_explosion');
 const fire=SkillDatabase.resolveVariant(basic,'HIGH_FIRE');
 ResourceEngine.changeMaterial(caster,fire.materialCost);
 ResourceEngine.changeMaterial(caster,material('MINERAL'));
 ResourceEngine.change(caster,'alchemyRune',2);
 let projection=owned(game);
 assert.equal(projection.mapSkills.some(s=>s.id==='alchemy_world_transmutation'),false);
 assert.ok(projection.mapSkills.some(s=>s.id===basic.id&&s.variantId===fire.variantId));
 assert.equal(projection.mapSkills.some(s=>s.id===basic.id&&s.variantId==='HIGH_THUNDER'),false);
 const aim=projection.aimOptions.find(a=>a.skillId===basic.id&&a.variantId===fire.variantId);
 const target=aim.actionableTiles.find(t=>t.x===enemy.x&&t.y===enemy.y);
 assert.ok(target);
 const hp=enemy.hp;
 execute(game,{type:'CAST_MAP_SKILL',unitId:caster.id,skillId:basic.id,variantId:fire.variantId,...target});
 assert.equal(ResourceEngine.hasMaterial(caster,fire.materialCost),false);
 assert.equal(ResourceEngine.materialCount(caster,'MINERAL'),1);
 assert.equal(ResourceEngine.value(caster,'alchemyRune'),3);
 assert.ok(enemy.hp<hp||!enemy.alive);
 caster.moved=false;caster.acted=false;caster.waited=false;
 projection=owned(game);
 const mud=projection.aimOptions.find(a=>a.skillId==='alchemy_world_transmutation'&&a.variantId==='MUD');
 assert.ok(mud?.actionableTiles.length);
 const chosen=mud.actionableTiles.find(t=>TacticalEngine.tile(map,t.x,t.y)?.terrain==='PLAIN');
 assert.ok(chosen);
 assert.throws(()=>execute(game,{type:'CAST_MAP_SKILL',unitId:caster.id,
   skillId:'alchemy_world_transmutation',variantId:'MUD',x:9999,y:9999}),{code:'ILLEGAL_MAP_SKILL_TARGET'});
 assert.equal(ResourceEngine.value(caster,'alchemyRune'),3);
 execute(game,{type:'CAST_MAP_SKILL',unitId:caster.id,skillId:'alchemy_world_transmutation',variantId:'MUD',...chosen});
 assert.equal(TacticalEngine.tile(map,chosen.x,chosen.y).terrain,'MUD');
 assert.equal(ResourceEngine.value(caster,'alchemyRune'),0);
 assert.equal(ResourceEngine.materialCount(caster,'MINERAL'),1);
});

test('PvP skill UI uses the shared variant menu and preserves the selected recipe in map confirmation',async()=>{
 const {PvpTacticalUI}=await import('../../js/pvp-tactical-ui.js');
 const {game,caster,enemy}=fixture();
 const skill=SkillDatabase.get('alchemy_explosion');
 const fire=SkillDatabase.resolveVariant(skill,'HIGH_FIRE');
 ResourceEngine.changeMaterial(caster,material('MINERAL'));
 ResourceEngine.changeMaterial(caster,fire.materialCost);
 const view=tacticalDebugProjection(game,0),unit=view.units.find(u=>u.id==='chemist');
 const commands=[],buttons=[];
 const ui=new PvpTacticalUI({root:{id:'skillBar',appendChild(){}},canvas:{},seat:0,
   sendCommand:action=>(commands.push(action),true),createBridge(){},ensureBabylon(){}});
 ui.match={revision:2,view:{...view,seat:0}};ui.selectedUnitId=unit.id;
 ui.update=()=>{};ui.refreshNativePresentation=()=>{};
 ui.add=(label,callback,options)=>{const row={label,callback,options};buttons.push(row);return row;};
 ui.menuUI.heading=()=>{};
 const flow=ui.projectedSkillFlow(unit);
 flow.options.get(skill.id).choose();
 assert.equal(ui.menu,'skill-variants');assert.deepEqual(commands,[]);
 assert.deepEqual(flow.variants.get(skill.id).map(v=>v.id),['NORMAL','HIGH_FIRE']);
 flow.variants.get(skill.id).find(v=>v.id==='HIGH_FIRE').choose();
 assert.equal(ui.target.variantId,'HIGH_FIRE');
 assert.equal(ui.activeSkillAim(unit,'CAST_MAP_SKILL',skill.id).variantId,'HIGH_FIRE');
 ui.renderTargetPrompt();
 buttons.find(b=>b.label==='取消施放').callback();
 assert.equal(ui.menu,'skill-variants');assert.deepEqual(commands,[]);
 flow.variants.get(skill.id).find(v=>v.id==='HIGH_FIRE').choose();
 ui.renderTargetPrompt();
 assert.equal(ui.tilePicked({seat:0,x:enemy.x,y:enemy.y}),true);
 assert.deepEqual(commands,[],'setting the aimed tile spends nothing');
 ui.areaAimConfirmButton.callback();
 assert.deepEqual(commands,[{type:'CAST_MAP_SKILL',unitId:'chemist',
   skillId:skill.id,x:enemy.x,y:enemy.y,variantId:'HIGH_FIRE'}]);
});

test('the real volcano lets a visible lava cell receive a blast but not the caster',()=>{
 let game=createOpeningGame({decks:[deck,deck],serverSeed:42,scenario:{mode:'PVPVE',mapSize:'LARGE'}});
 for(const seat of [0,1])game=openingGameCore.reduce(game,{type:'KEEP_OPENING_HAND'},{seat}).state;
 const map=game.battlefield.map;
 const caster=withCanonicalEngines(game,e=>e.unitRuntime.create({
   id:'chemist',characterId:'alchemist',team:'P',x:0,y:0,map
 }));
 game.units.push(caster);
 beginCanonicalPlayerCardPhase(game);
 execute(game,{type:'END_CARD_PHASE'});
 const skill=SkillDatabase.resolveVariant('alchemy_explosion','NORMAL');
 ResourceEngine.changeMaterial(caster,skill.materialCost);
 const aimContext=TacticalActionController.create({actionState:()=>({
   map,units:game.units,environmentState:game.environmentState
 })});
 const lake=new Set(map.volcano.lake.map(({x,y})=>x+','+y));
 let target;
 for(const t of map.tiles){
  if(t.lavaDepth||!TacticalEngine.canOccupyFootprint(map,game.units,caster,t.x,t.y,{ignoreElevation:true}))continue;
  if(!map.volcano.lake.some(p=>Math.abs(p.x-t.x)+Math.abs(p.y-t.y)<=skill.range.max))continue;
  Object.assign(caster,{x:t.x,y:t.y});
  VerticalMobilityEngine.syncUnit(caster,t);
  target=aimContext.mapTargetTiles(caster,skill).find(p=>
    lake.has(p.x+','+p.y)&&!TacticalEngine.canOccupyTerrain(caster,p));
  if(target)break;
 }
 assert.ok(target,'a real visible crater tile is legal at throw range');
 const aim=owned(game).aimOptions.find(a=>a.skillId===skill.id&&a.variantId===skill.variantId);
 assert.ok(aim?.actionableTiles.some(t=>t.x===target.x&&t.y===target.y));
 assert.equal(execute(game,{type:'CAST_MAP_SKILL',unitId:caster.id,skillId:skill.id,
   variantId:skill.variantId,x:target.x,y:target.y}).accepted,true);
 assert.equal(ResourceEngine.hasMaterial(caster,skill.materialCost),false);
});
