import test from 'node:test';
import assert from 'node:assert/strict';
import {UnitAnimationEngine as Anim} from '../../js/unit-animation-engine.js';
import {UnitRenderer} from '../../js/unit-renderer.js';
const a={id:'a',x:1,y:1,z:0,hp:100,alive:true,facing:'E'},b={id:'b',x:2,y:1,z:0,hp:100,alive:true,facing:'W'};
const renderer=()=>Object.assign(Object.create(UnitRenderer.prototype),{activeAnimations:new Map(),animationQueues:new Map(),animationDebug:false});
const vec=()=>({x:0,y:0,z:0,set(x,y,z){Object.assign(this,{x,y,z});},copyFrom(p){this.set(p.x,p.y,p.z);}});
const node=()=>({rotation:vec(),position:vec(),scaling:vec(),metadata:{figurePivot:[.2,1,0]}});
function figure(twoHanded=false){return{kind:'FIGURE',root:node(),facingMarker:{root:node()},definition:{height:1.74,figure:{twoHanded,armingSword:true}},figureParts:Object.fromEntries(['rightArm','leftArm','rightLeg','leftLeg','body','head','weapon','shield','cape'].map(k=>[k,node()]))};}

test('authoritative defense outcomes produce distinct receipts; an ordinary miss does not dodge',()=>{
  Anim.clear();const attack=Anim.emit(a,'ATTACK');
  for(const kind of ['DODGE','BLOCK','PARRY','MISS','GRAZE'])Anim.emitOutcome(b,kind,{action:attack});
  const events=Anim.drain();assert.deepEqual(events.filter(e=>e.type==='UNIT_ANIMATION').map(e=>e.state),['ATTACK','DODGE','BLOCK','PARRY']);
  for(const e of events.filter(e=>['DODGE','BLOCK','PARRY'].includes(e.state))){assert.equal(e.afterSequence,attack.sequence);assert.equal(e.afterProgress,.5);}
  assert.equal(events.filter(e=>e.type==='UNIT_FLOAT_TEXT').length,5);
});
test('weapon parry pose preserves canonical BLOCK floating result',()=>{
  Anim.clear();const attack=Anim.emit(a,'ATTACK');const result=Anim.emitOutcome(b,'BLOCK',{action:attack,defenseMethod:'PARRY'});
  assert.equal(result.kind,'BLOCK');assert.equal(Anim.drain().find(e=>e.unitId==='b'&&e.type==='UNIT_ANIMATION').state,'PARRY');
});
test('Ganfan sequence waits for incoming counter then parries before follow-up',()=>{
  Anim.clear();const opening=Anim.emit(a,'ATTACK',{duration:400,targetId:'b'});
  const incoming=Anim.emit(b,'ATTACK',{duration:400,targetId:'a',afterSequence:opening.sequence,afterProgress:1});
  Anim.emitOutcome(a,'PARRY',{action:incoming,skillId:'ganfan'});
  Anim.emit(a,'ATTACK',{skillId:'ganfan',role:'GANFAN_FOLLOWUP',targetId:'b'});
  const r=renderer();r.enqueueEvents(Anim.drain(),new Set(['a','b']),new Set(['a','b']));
  assert.equal(r.startNext('b',0),null);assert.equal(r.startNext('a',0).event.sequence,opening.sequence);
  assert.equal(r.startNext('b',399),null);r.activeAnimations.delete('a');
  assert.equal(r.startNext('a',400),null);assert.equal(r.startNext('b',400).event.sequence,incoming.sequence);
  assert.equal(r.startNext('a',599),null);assert.equal(r.startNext('a',600).event.state,'PARRY');
  r.activeAnimations.delete('a');assert.equal(r.startNext('a',900).event.role,'GANFAN_FOLLOWUP');
});
test('multi-contact dependency uses actual contact index; missing receipt cannot deadlock',()=>{
  Anim.clear();const attack=Anim.emit(a,'ATTACK',{duration:400});
  assert.deepEqual(Anim.contactLink(attack,2,4),{afterSequence:attack.sequence,afterProgress:.625});
  Anim.emitOutcome(b,'DODGE',{action:attack,index:2,count:4});
  const r=renderer();r.enqueueEvents(Anim.drain(),new Set(['b']),new Set(['b']));
  assert.equal(r.startNext('b',0).event.state,'DODGE');
});
test('visible same-cell lethal combat retains preceding counter but not hidden routes or hidden targets',()=>{
  Anim.clear();const strike=Anim.emit(a,'ATTACK',{targetId:'b'});
  const counter=Anim.emit(b,'ATTACK',{targetId:'a'});
  Anim.emit(b,'ATTACK',{targetId:'hidden'});Anim.emit(b,'ATTACK',{x:8,targetId:'a'});
  Anim.emit(b,'WALK',{path:[b,a]});
  Anim.emitDeath({...b,hp:0,alive:false});Anim.markDeathContact(b,strike);
  const r=renderer();r.enqueueEvents(Anim.drain(),new Set(['a']),new Set(['a','b']));
  assert.deepEqual(r.animationQueues.get('b').map(e=>e.state),['ATTACK','DEATH']);assert.equal(r.animationQueues.get('b')[0].sequence,counter.sequence);
});
test('committed lion route does not also generate an inferred WALK',()=>{
  Anim.clear();Anim.observe({units:[a]});
  Anim.emit(a,'ATTACK',{skillId:'lion_flash',transitCommitted:true,path:[a,{x:4,y:1,z:0}]});
  Anim.observe({units:[{...a,x:4}]});assert.deepEqual(Anim.drain().map(e=>e.state),['ATTACK']);
  Anim.observe({units:[{...a,x:5}]});assert.equal(Anim.drain().find(e=>e.type==='UNIT_ANIMATION').state,'WALK');
});
test('hurt receipt with sword skill ID does not swing the victim weapon',()=>{
  const r=renderer(),entry=figure();r.figureAttackType=()=> 'SLASH';r.applyFigureAttack=()=>{throw Error('Victim must not attack');};
  r.applyFigureAquaticPose=()=>false;r.applyFigureWingPose=()=>{};
  r.applyProcedural(entry,b,'HURT',.5,100,{skillId:'ganfan',facing:'W'},{procedural:'RECOIL'});
  assert.notEqual(entry.figureParts.body.rotation.x,0);
});
test('two-handed sword drives left arm while ordinary one-handed swing does not',()=>{
  const r=renderer();r.figureAttackType=()=> 'SLASH';const single=figure(),dual=figure(true);
  assert.equal(r.applyFigureAttack(single,a,{skillId:'swing'},.4),true);assert.equal(r.applyFigureAttack(dual,a,{skillId:'swing'},.4),true);
  assert.equal(single.figureParts.leftArm.rotation.x,0);assert.notEqual(dual.figureParts.leftArm.rotation.x,0);
  assert.notEqual(single.figureParts.rightLeg.rotation.x,dual.figureParts.rightLeg.rotation.x);
});
test('lion motion ends exactly at committed destination',()=>{
  const r=renderer();r.figureAttackType=()=> 'SLASH';r.positionFor=(_,p)=>({x:p.x*2,y:p.z*.8,z:p.y*2});r.markerPositionFor=p=>r.positionFor(null,p);
  const entry=figure(true),event={skillId:'lion_flash',transitCommitted:true,path:[a,{x:2,y:1,z:1},{x:4,y:1,z:1}]};
  assert.equal(r.applyFigureAttack(entry,a,event,1),true);assert.equal(entry.root.position.x,8);assert.equal(entry.root.position.y,.8);assert.equal(entry.root.position.z,2);
});
test('Ophi backstep fires first without speculative relocation and the one committed leap keeps original facing',()=>{
 Anim.clear();Anim.observe({units:[a]});
 const shot=Anim.emit(a,'ATTACK',{skillId:'ophi_backstep_shot',backstepLanding:{x:0,y:1,z:0},targetId:'b'});
 Anim.emitMove({...a,x:0},{from:a,kind:'BACKSTEP',duration:500,arcHeight:.525});
 Anim.observe({units:[{...a,x:0}]});
 const receipts=Anim.drain().filter(e=>e.type==='UNIT_ANIMATION');
 assert.deepEqual(receipts.map(e=>e.state),['ATTACK','WALK']);
 const walk=receipts[1];assert.equal(walk.kind,'BACKSTEP');assert.equal(walk.duration,500);
 const r=renderer();r.positionFor=(_,p)=>({x:p.x*2,y:(p.z??p.renderZ??0)*.8,z:p.y*2});r.markerPositionFor=p=>r.positionFor(null,p);r.applyFigureAquaticPose=()=>false;r.applyFigureWingPose=()=>{};r.applyFigureAttack=()=>true;r.figureAttackType=()=> 'SHOT';
 let facing;r.applyFacing=(_,__,___,f)=>{facing=f;};
 const entry=figure();entry.root.position.copyFrom(r.positionFor(entry,a));
 r.applyProcedural(entry,a,'ATTACK',1,100,shot,{procedural:'ATTACK'});
 assert.equal(entry.root.position.x,2,'proposed landing does not move attack body');
 r.applyWalk(entry,a,walk,.5);assert.equal(entry.root.position.x,1);assert.ok(Math.abs(entry.root.position.y-.42)<1e-7);assert.equal(facing,'E');
 r.applyWalk(entry,a,walk,1);assert.equal(entry.root.position.x,0);assert.ok(Math.abs(entry.root.position.y)<1e-7);assert.equal(facing,'E');
});

test('verified melee routes use distinct contact beats and keep one-shot travel out of permanent mobility',async()=>{
 const {MODEL_ROUTES,selectMotion,sampleMotionPhase}=await import('../../js/roster-battle-routes.js');
 const {NATIVE_ROUTES}=await import('../../js/roster-native-factories.js');
 const {SkillDatabase}=await import('../../js/skill-database.js');
 const {UnitAnimationEngine}=await import('../../js/unit-animation-engine.js');
 const u={id:'u',x:1,y:1,z:0,verticalMode:'GROUND'},target={id:'t',x:2,y:1};
 const make=(id,detail={})=>UnitAnimationEngine.emitAction(u,target,SkillDatabase.get(id),detail);
 assert.equal(selectMotion(MODEL_ROUTES.imperial_cavalry,u,'ATTACK',make('cavalry_slash')),'MountedCut');
 const magda=MODEL_ROUTES.magda,livia=NATIVE_ROUTES.livia;
 assert.equal(magda.mobility,undefined);assert.equal(livia.mobility,undefined);
 const jump={kind:'LEAP'},teleport={kind:'TELEPORT'};
 assert.equal(selectMotion(magda,u,'WALK',jump),'GroundSmash');
 assert.equal(sampleMotionPhase(magda,'WALK',jump,1),.34);
 const quake=make('magda_leap_quake');
 assert.equal(selectMotion(magda,u,quake.state,quake),'GroundSmash');
 assert.deepEqual([0,.5,1].map(p=>sampleMotionPhase(magda,quake.state,quake,p)),[.34,.5,1]);
 assert.equal(selectMotion(livia,u,'WALK',teleport),'Dodge');
 assert.equal(selectMotion(livia,u,'WALK',{kind:'FORCED_MOVE'}),null);
 const shadow=make('nether_slash',{hitCount:4,performedContacts:4});
 assert.equal(selectMotion(livia,u,shadow.state,shadow),'Slash');
 assert.deepEqual([.125,.375,.625,.875].map(p=>sampleMotionPhase(livia,shadow.state,shadow,p)),[.5,.5,.5,.5]);
 assert.equal(sampleMotionPhase(livia,shadow.state,{...shadow,performedContacts:2},.625),1);
 const cat=MODEL_ROUTES.cat_thief_hero,feast=make('cat_feral_feast',{performedContacts:4});
 assert.equal(selectMotion(cat,u,feast.state,feast),'CT2_Mila_DualDagger_CrossCut');
 assert.deepEqual([.125,.375,.625,.875].map(p=>sampleMotionPhase(cat,feast.state,feast,p)),[.20,.54,.20,.54]);
 assert.equal(sampleMotionPhase(cat,feast.state,{...feast,performedContacts:1},.375),1);
 const smoke=make('cat_smoke_bomb');assert.equal(selectMotion(cat,u,smoke.state,smoke),'SmokeRelease');
 const knife=make('cat_poison_knife');assert.equal(selectMotion(cat,u,knife.state,knife),'KnifeRelease');
 const safiya=MODEL_ROUTES.safiya;for(let i=1;i<=6;i++){
  const e=make('safiya_dance_of_death',{deathDanceStep:i});
  assert.equal(selectMotion(safiya,u,e.state,e),'CT2_Safiya_SwordDance_ThreeBeat');
  assert.equal(sampleMotionPhase(safiya,e.state,e,.5),[.193,.512,.928][(i-1)%3]);
 }
 UnitAnimationEngine.clear();
});
test('Colin integrated stance holds actual shield pose while canonical effect exists, never in shield travel',async()=>{
 const {NATIVE_ROUTES}=await import('../../js/roster-native-factories.js');
 const {selectMotion,sampleMotionPhase}=await import('../../js/roster-battle-routes.js');
 const r=NATIVE_ROUTES.colin, spec={...r,skills:{...r.skills,...r.integratedSkills},stanceEffects:r.integratedStanceEffects};
 const u={verticalMode:'GROUND',effects:[{id:'FULL_SHIELD_DEFENSE'}]};
 assert.equal(selectMotion(spec,u,'IDLE'), 'TowerShield');
 assert.equal(sampleMotionPhase(spec,'IDLE',{},0,u),.94);
 assert.equal(selectMotion(spec,{...u,effects:[]},'IDLE'),'Idle');
 assert.equal(selectMotion(spec,{...u,shieldMobilityMode:'BOAT'},'IDLE'),'ShieldBoat');
 assert.equal(selectMotion(spec,u,'WALK',{kind:'SHIELD_BOAT'}),'ShieldBoat');
 const e={type:'UNIT_ANIMATION',skillId:'colin_full_shield_defense',sequence:1};
 assert.equal(selectMotion(spec,u,'CAST',e),'TowerShield');
 assert.equal(sampleMotionPhase(spec,'CAST',e,1),.94);
});

test('authored action durations remain exact unless debug timing is explicitly enabled',()=>{
 const r=renderer();
 for(const [state,duration] of [['WALK',180],['ATTACK',240],['CAST',520],['HURT',200]]){
  assert.equal(r.debugDuration({state,duration}),duration);
  r.setAnimationDebug(true);
  assert.ok(r.debugDuration({state,duration})>duration);
  assert.equal(r.debugDuration({state,duration,preview:true}),duration);
  r.entries=new Map();r.setAnimationDebug(false);
 }
});

test('production only allocates loading notice when needed and releases it after model ready',()=>{
 const r=renderer(),entry={root:node(),height:1.6,kind:'FIGURE',animationBadge:null};
 let created=0,disposed=0,shown=false,text='';
 r.entries=new Map([['a',entry]]);
 r.createAnimationBadge=()=>{created++;return {plane:node(),root:{position:vec(),setEnabled:v=>shown=v},dispose:()=>disposed++,texture:{drawText:t=>text=t}}};
 r.updateAnimationBadge(entry,a,'ATTACK');assert.equal(created,0);
 entry.deployModelPending=true;r.updateAnimationBadge(entry,{...a,name:'A'},'IDLE');
 assert.equal(created,1);assert.equal(shown,true);assert.equal(text,'A');
 r.setAnimationDebug(false);assert.equal(disposed,0,'pending notice stays intact');
 entry.deployModelPending=false;r.updateAnimationBadge(entry,a,'ATTACK');
 assert.equal(disposed,1);assert.equal(entry.animationBadge,null);
 r.setAnimationDebug(true);r.updateAnimationBadge(entry,a,'ATTACK');
 assert.equal(created,2);assert.equal(text,'ATTACK');
 r.setAnimationDebug(false);assert.equal(disposed,2);assert.equal(entry.animationBadge,null);
});

test('committed forced movement holds visible victim at hit origin until contact, then follows path once',()=>{
 Anim.clear();
 const attacker={...a,x:0,y:1},victim={...b,x:2,y:1};
 const strike=Anim.emit(attacker,'ATTACK',{duration:400,targetId:'b'});
 Anim.emitHit(victim,{duration:100,...Anim.contactLink(strike)});
 const end={...victim,x:4};
 const motion=Anim.emitMove(end,{from:victim,path:[{x:3,y:1,z:0},end],kind:'FORCED_MOVE',duration:400,...Anim.contactLink(strike)});
 const r=renderer(),entry={kind:'FIGURE',root:node(),facingMarker:{root:node()},figureParts:{leftArm:node(),rightArm:node(),leftLeg:node(),rightLeg:node()},basePosition:vec(),baseMarkerPosition:vec(),lastUnit:victim,definition:{},signature:'stable',baseScale:1};
 entry.root.position.set(2,0,1);entry.facingMarker.root.position.set(2,0,1);
 Object.assign(r,{entries:new Map([['b',entry]]),groundHealthTarget:null,formMorphs:new Map(),
  battleVisual:()=>({}),visualSignature:()=>'stable',syncGroundMarkerSurface(){},applyFacing(){},setVisibility(){},
  syncGroundMarker(){},updateVerticalCue(){},syncNightReadability(){},retireInvisibleEntries(){},
  positionFor:(_,p)=>({x:p.x,y:p.z,z:p.y}),markerPositionFor:p=>({x:p.x,y:p.z,z:p.y}),
  resetPose(e){e.root.position.copyFrom(e.basePosition);e.facingMarker.root.position.copyFrom(e.baseMarkerPosition);e.root.rotation.x=0;e.root.rotation.z=0;},
  animationDefinition:()=>({}),setBillboardAsset(){},applyDrawnSword(){},
  applyProcedural(e,u,state,progress,now,event){if(state==='WALK')this.applyWalk(e,u,event,progress)},
  applyColinShieldPose:()=>null,syncShieldPassengers(){},syncShieldStepContact(){},refreshGroundMarker(){},updateFormMorphs(){},updateAnimationBadge(){}});
 const attackerEntry={...entry,root:node(),facingMarker:{root:node()},basePosition:vec(),baseMarkerPosition:vec(),lastUnit:attacker,figureParts:{}};r.entries.set('a',attackerEntry);
 r.enqueueEvents(Anim.drain(),new Set(['a','b']),new Set(['a','b']));r.animationQueues.delete('a');
 r.activeAnimations.set('a',{event:strike,startedAt:0,duration:400});
 r.sync({units:[attacker,end]},[]);assert.equal(entry.basePosition.x,4);assert.equal(entry.root.position.x,2,'sync must not snap to final position');
 r.updateFrame(0);assert.equal(entry.root.position.x,2);
 r.updateFrame(199);assert.equal(entry.root.position.x,2,'await actual hit');
 r.updateFrame(200);assert.equal(r.activeAnimations.get('b').event.state,'HURT');assert.equal(entry.root.position.x,2);
 r.updateFrame(300);assert.equal(r.activeAnimations.get('b').event.sequence,motion.sequence);assert.equal(entry.root.position.x,2);
 r.updateFrame(500);assert.equal(entry.root.position.x,3);assert.notEqual(entry.figureParts.leftArm.rotation.z,0);
 r.updateFrame(699);assert.ok(entry.root.position.x>3.9&&entry.root.position.x<4);
 r.updateFrame(700);assert.equal(entry.root.position.x,4);assert.equal(r.animationQueues.has('b'),false);
});
test('state observation does not append a second hit or inferred movement after an actual forced receipt',()=>{
 Anim.clear();const before={...b,x:2,y:1,z:0,hp:100};Anim.observe({units:[before]});
 const after={...before,x:4,hp:70};
 Anim.emitMove(after,{from:before,path:[after],kind:'AIRBORNE_FORCE',duration:400});
 Anim.observe({units:[after]});const e=Anim.drain().filter(e=>e.type==='UNIT_ANIMATION');
 assert.equal(e.length,1);assert.equal(e[0].kind,'AIRBORNE_FORCE');assert.deepEqual(e[0].path.map(p=>p.x),[2,4]);Anim.clear();
});


test('lethal forced displacement retains the committed path ahead of its own landing death',()=>{
 Anim.clear();const before={...b,x:2,y:1,z:0,hp:30,alive:true};const after={...before,x:4,hp:0,alive:false};
 const move=Anim.emitMove(after,{from:before,path:[{x:3,y:1,z:3},after],kind:'AIRBORNE_FORCE',duration:400});
 const death=Anim.emitDeath(after);
 assert.equal(death.afterSequence,move.sequence);assert.equal(death.afterProgress,1);
 const r=renderer();r.enqueueEvents(Anim.drain(),new Set(),new Set(['b']));assert.deepEqual(r.animationQueues.get('b').map(e=>e.state),['WALK','DEATH']);
 assert.equal(r.startNext('b',0).event.sequence,move.sequence);r.activeAnimations.delete('b');
 assert.equal(r.startNext('b',400).event.sequence,death.sequence);
});
