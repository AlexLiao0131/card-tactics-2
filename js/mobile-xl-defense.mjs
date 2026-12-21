// V14B opt-in QA policy only. The official Runtime owns all state and commands.
// No rule overrides, debug writes, synthetic spawns, timer acceleration or reset.
import {canonicalSpawnRoster} from './mobile-xl-lab.mjs';
const PLAYER='PLAYER_TURN', fail=(ok,msg)=>{if(!ok)throw Error(msg)};
const key=p=>`${p.x},${p.y}`, dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y), order=(a,b)=>a.y-b.y||a.x-b.x;
const own=u=>u?.team==='P'||u?.team==='PLAYER';
const enemy=u=>u?.team==='E'||u?.team==='ENEMY';
const ready=u=>u?.alive===true&&own(u)&&u.participatesInTurn!==false&&u.acted===false&&u.waited===false;
const onPoint=(u,p)=>p.captureTiles?.some(t=>t.x===u.x&&t.y===u.y);
const holder=(u,p)=>own(u)&&u.alive&&u.countsForObjectives!==false&&u.canCapture!==false&&onPoint(u,p);
const nearest=(a,ps)=>Math.min(...ps.map(b=>dist(a,b)));
const coord=u=>({x:u.x,y:u.y});
const actorState=u=>u?{id:u.id,x:u.x,y:u.y,hp:u.hp,alive:u.alive,acted:u.acted,waited:u.waited,moved:u.moved,mana:u.mana}:null;
const safeButtons=(w)=>[...w.document.querySelectorAll('#skillBar button')].filter(b=>!b.disabled&&b.getAttribute?.('aria-disabled')!=='true');
const menuButton=(w,label)=>safeButtons(w).find(b=>b.textContent.trim()===label);
const skillButton=(w,skill)=>{const b=safeButtons(w).filter(b=>b.textContent.trim()===skill.name||b.textContent.trim().startsWith(skill.name+'｜射程 '));return b.length===1?b[0]:null};
function readWorld(w){const rt=w.CardTacticsRuntime,{units,missing}=canonicalSpawnRoster(w);fail(!missing.length,'DEFENSE_CANONICAL_ROSTER_MISSING');return {rt,units,map:rt.getBattleMap(),stage:rt.getStage(),cores:rt.getCores(),te:w.TacticalEngine};}
export function objectiveFacts(w,units){const rt=w.CardTacticsRuntime;return (rt.getStage()?.deploymentPoints??[]).filter(p=>p.capturable!==false&&p.captureTiles?.length).map(p=>({id:p.id,name:p.name,owner:p.owner,captureTiles:p.captureTiles.map(coord),defenders:units.filter(u=>u.alive&&u.countsForObjectives!==false&&u.canCapture!==false&&onPoint(u,p)).map(u=>({id:u.id,team:u.team}))}));}
// Receives the original synchronous public logs. No raw full log/session copied.
// Attribute damage only to an exact core name, and capture artillery only to an
// exact official point label. Missing or filtered events remain unattributed.
export class CoreEvidence{
 constructor(cores=[],points=[]){this.cores=new Map(cores.map(c=>[c.name,c.owner]));this.points=new Map(points.map(p=>[p.name,p.id]));this.sequence=0;this.lastRound=null;this.events=[];}
 observe(detail){if(!detail||typeof detail.text!=='string')return;const {type,text}=detail;
  const r=/^Round (\d+)｜/.exec(text);if(type==='SYSTEM'&&r)this.lastRound=Number(r[1]);
  let entry=null;
  if(type==='SYSTEM'){const m=/^(.+) 佔領「(.+)」｜(PLAYER|ENEMY|NEUTRAL) → (PLAYER|ENEMY|NEUTRAL)。$/.exec(text);if(m&&this.points.has(m[2]))entry={kind:'CAPTURE',actorName:m[1],pointId:this.points.get(m[2]),from:m[3],to:m[4]};}
  if(type==='BATTLE'){const m=/^(.+) → (.+?)｜(\d+) 傷害(?:（護盾吸收 (\d+)）)?｜CORE HP (\d+)\/(\d+)(?:｜SHIELD (\d+)\/(\d+))?。$/.exec(text);if(m&&this.cores.has(m[2])){const point=[...this.points].find(([name])=>m[1]===name+' Core 砲擊');entry={kind:'CORE_DAMAGE',owner:this.cores.get(m[2]),source:point?'CAPTURE_ARTILLERY':/^.+【.+】$/.test(m[1])?'DIRECT_SKILL_CORE_DAMAGE':'OTHER_OFFICIAL_CORE_DAMAGE',pointId:point?.[1]??null,sourceLabel:m[1].slice(0,100),damage:Number(m[3]),absorbed:Number(m[4]??0),hp:Number(m[5]),maxHp:Number(m[6])};}}
  if(entry)this.events.push({sequence:++this.sequence,lastPublishedRound:this.lastRound,...entry});
 }
}
// Strategy preferences are QA inputs, not game rules. Guard an owned point,
// claim unguarded points, or intercept published threats near the player's core.
// The official canCapture/selected reachable set remains the execution gate.
export function chooseObjective(world,actor,snap,assigned=new Map()){
 const {units,stage,cores}=world,points=(stage?.deploymentPoints??[]).filter(p=>p.capturable!==false&&p.captureTiles?.length);
 const core=cores.find(c=>c.owner==='PLAYER');if(!core||!Number.isFinite(core.x)||!Number.isFinite(core.y))return null;
 const current=points.find(p=>onPoint(actor,p));
 if(current&&actor.canCapture!==false&&actor.countsForObjectives!==false){if(current.owner==='PLAYER'&&!units.some(u=>u.id!==actor.id&&holder(u,current)))return {kind:'HOLD_POINT',point:current,goals:current.captureTiles};if(current.owner!=='PLAYER')return {kind:'CLAIM_POINT',point:current,goals:current.captureTiles};}
 const visible=new Set((snap.units??[]).map(u=>u.id));
 const threats=units.filter(u=>enemy(u)&&u.alive&&visible.has(u.id)&&dist(u,core)<=7).sort((a,b)=>dist(a,core)-dist(b,core)||String(a.id).localeCompare(String(b.id)));
 // Do not move the last defender from a captured point. Other units contest
 // empty or enemy points, and when a threat is close, defend the home core.
 if(threats.length&&dist(actor,core)<=10)return {kind:'INTERCEPT',targetId:threats[0].id,goals:[coord(threats[0])],radius:1};
 const choices=actor.canCapture!==false&&actor.countsForObjectives!==false?points.filter(p=>!units.some(u=>u.id!==actor.id&&holder(u,p))).map(p=>({p,score:nearest(actor,p.captureTiles)+8*(assigned.get(p.id)??0)+(p.owner==='PLAYER'?2:0)})).sort((a,b)=>a.score-b.score||String(a.p.id).localeCompare(String(b.p.id))):[];
 if(choices.length){const p=choices[0].p;assigned.set(p.id,(assigned.get(p.id)??0)+1);return {kind:p.owner==='PLAYER'?'REINFORCE_POINT':'CLAIM_POINT',point:p,goals:p.captureTiles};}
 // Remain in a defensive band on the field-facing side of the home core.
 const enemyCore=cores.find(c=>c.owner==='ENEMY');const dir=enemyCore&&enemyCore.x<core.x?-1:1;
 return {kind:'CORE_SCREEN',goals:[{x:core.x+dir*2,y:core.y},{x:core.x+dir*2,y:core.y-1},{x:core.x+dir*2,y:core.y+1}],radius:1};
}
export function movementPlan(world,actor,snap,objective){
 if(!objective||objective.kind==='HOLD_POINT'||actor.moved||nearest(actor,objective.goals)<=(objective.radius??0))return null;
 const {te,map,units}=world;const legal=te.reachable(map,units,actor);
 const shown=new Set(snap.map.tiles.filter(t=>t.reachable===true).map(key));const admitted=new Map([...legal].filter(([k])=>shown.has(k)));
 if(!admitted.size)return null;const direct=snap.map.tiles.filter(t=>admitted.has(key(t))&&nearest(t,objective.goals)<=(objective.radius??0)).sort((a,b)=>nearest(a,objective.goals)-nearest(b,objective.goals)||order(a,b))[0];if(direct)return coord(direct);
 // Existing strategic route helper is read-only; unlike pathTo it does not
 // write facing. It returns a prefix already in the normal reachable set.
 const p=te.strategicDestination(map,units,actor,objective.goals,admitted,{goalRadius:objective.radius??0});
 if(!p){const startDistance=nearest(actor,objective.goals);const best=snap.map.tiles.filter(t=>admitted.has(key(t))&&nearest(t,objective.goals)<startDistance).sort((a,b)=>nearest(a,objective.goals)-nearest(b,objective.goals)||order(a,b))[0];return best?coord(best):null;}fail(admitted.has(key(p)),'DEFENSE_NONLEGAL_ROUTE');return coord(p);
}
// Conservative, known single-target skills only. No guessing variants, area
// confirmations, enchantments, transformations, copied skills or summon flows.
const HEALS=new Set(['saint_hero_heal','saint_hero_dispel','church_bishop_heal','templar_healing','angel_heal','avreshi_rejuvenation']);
const CONTROL=new Set(['colin_shield_bash','viola_slow_curse','ophi_forest_entangle']);
const ATTACKS=new Set(['demon_ember_bolt','demon_axe_strike','bow_shot','black_slash','slash','blessed_slash','imperial_bow_shot','leon_slash','leon_thrust','leon_strike','kahn_precision','kahn_snipe','kahn_knife','reina_blessed_slash','reina_blessed_bow','colin_armor_breaking_strike','saint_judgement']);
export function chooseSkill(w,world,actor,snap){
 const {rt,units,map,te}=world, visible=new Set((snap.units??[]).map(u=>u.id));const core=world.cores.find(c=>c.owner==='PLAYER');
 const raw=w.EffectEngine.skillIds(actor);const skills=w.SkillDatabase.list(raw).map(s=>w.UnitRuntimeEngine.skillForUnit(actor,s));const found=[];
 for(const s of skills){if(!s||s.utilityAction||s.variants?.length||s.approach||s.channel||s.areaDamage||s.aoeDamage||s.persistentArea||s.danceSequence||s.terrainTargeting||s.bloodShadow||s.enchantment||s.targetType&&s.targetType!=='SINGLE'||!w.UnitRuntimeEngine.canUseSkill(actor,s))continue;
  const heal=HEALS.has(s.id)&&s.target==='ALLY',control=CONTROL.has(s.id)&&s.target==='ENEMY',attack=ATTACKS.has(s.id)&&s.target==='ENEMY';
  if(s.id==='colin_full_shield_defense'&&s.target==='SELF'&&units.some(u=>enemy(u)&&u.alive&&visible.has(u.id)&&dist(u,actor)<=4)&&!(actor.effects??[]).some(e=>e.id==='FULL_SHIELD_DEFENSE')){found.push({s,target:actor,kind:'SHIELD_STANCE',score:65});continue;}
  if(!heal&&!control&&!attack)continue;
  for(const u of units){if(!u.alive||!visible.has(u.id)||te.occupantAt(units,u.x,u.y)?.id!==u.id||!te.canTarget(map,actor,u,s,rt.getEnvironmentState()))continue;
   if(heal&&own(u)&&u.hp<Number(u.character?.combat?.hp||u.hp)*0.8){const missing=Number(u.character.combat.hp)-u.hp;found.push({s,target:u,kind:'HEAL',score:100+missing});}
   else if((control||attack)&&enemy(u)){const near=core?dist(core,u):99;found.push({s,target:u,kind:control?'CONTROL':'INTERCEPT_ATTACK',score:(control?80:30)+(near<=7?40-near:0)+Math.max(0,6-dist(actor,u))});}
  }
 }
 return found.sort((a,b)=>b.score-a.score||String(a.s.id).localeCompare(String(b.s.id))||String(a.target.id).localeCompare(String(b.target.id)))[0]??null;
}
// All actions enter the same input methods/buttons as normal play. The current
// official snapshot/DOM is re-read before each command. No failed command replay.
export async function defendPlayerTurn(w,{round,record,draw,wait,check}){
 const rt=w.CardTacticsRuntime,assigned=new Map();let world=readWorld(w);
 const actors=world.units.filter(ready).sort((a,b)=>String(a.id).localeCompare(String(b.id))).map(u=>u.id);
 const same=()=>rt.getPhase()===PLAYER&&rt.debug.state().round===round;
 const live=id=>w.UnitRuntimeEngine.getLiveUnit(id);
 const report=(kind,detail)=>record({kind,...detail});
 const snapshot=()=>rt.getBattleSnapshot();
 const select=async actor=>{fail(same(),'DEFENSE_SELECT_PHASE');const prior=snapshot();fail(['idle','command','inspect'].includes(prior.mode),'DEFENSE_SELECTION_MODE '+prior.mode);const ok=rt.clickBattleTile(actor.x,actor.y,{friendlyUnitId:actor.id});fail(ok===true,'DEFENSE_SELECT_REJECTED '+actor.id);await wait(()=>{const s=snapshot();return s.units.some(x=>x.id===actor.id&&x.selected)&&s.mode==='command'},'選擇正式戰棋角色');};
 const acted=id=>!same()||!live(id)?.alive||live(id)?.acted===true||live(id)?.waited===true;
 const completion=id=>{const u=live(id);return {consumed:!!u&&(u.acted===true||u.waited===true),phaseAdvanced:!same(),actorDefeated:!!u&&u.alive===false};};
 const waitAction=async(id,label)=>{await wait(()=>acted(id)&&(!same()||(!rt.getEngagementPresentation?.()&&snapshot().mode!=='engagement-playback'&&w.document.getElementById('skillBar')?.style?.display!=='none')),label,120000);if(same())await draw();};
 for(const id of actors){if(!same())break;check();let actor=live(id);if(!ready(actor))continue;world=readWorld(w);await select(actor);let snap=snapshot();
  const objective=chooseObjective(world,actor,snap,assigned);report('OBJECTIVE',{unitId:id,objective:objective?.kind??'NO_OBJECTIVE',pointId:objective?.point?.id??null,targetId:objective?.targetId??null,from:coord(actor)});
  const planStart=(w.performance??globalThis.performance).now();const target=movementPlan(world,actor,snap,objective);report('ROUTE_PLAN',{unitId:id,planMs:Math.max(0,(w.performance??globalThis.performance).now()-planStart),target});
  if(target){const before=actorState(actor);fail(snapshot().map.tiles.some(t=>key(t)===key(target)&&t.reachable===true),'DEFENSE_MOVE_NOT_HIGHLIGHTED');report('MOVE_REQUEST',{unitId:id,from:coord(actor),to:target});fail(rt.clickBattleTile(target.x,target.y)===true,'DEFENSE_MOVE_COMMAND_REJECTED');
   await wait(()=>{const u=live(id);return !same()||!u?.alive||u.moved===true||u.x!==before.x||u.y!==before.y},'正式移動提交',30000);actor=live(id);
   const reached=!!actor&&actor.x===target.x&&actor.y===target.y;report('MOVE_RESULT',{unitId:id,requested:target,before,after:actorState(actor),reached,interrupted:!reached});
   if(same())await draw();if(!same()||!ready(actor))continue;await select(actor);
  }
  world=readWorld(w);actor=live(id);if(!ready(actor))continue;
  const point=w.DeploymentEngine.pointAt(world.stage,actor.x,actor.y);
  if(point&&w.DeploymentEngine.canCapture({stage:world.stage,units:world.units,unit:actor,point})){
   const b=menuButton(w,'佔領｜'+point.name);fail(b,'DEFENSE_CAPTURE_MENU_MISSING '+point.id);const before=point.owner,coresBefore=rt.getCores();report('CAPTURE_REQUEST',{unitId:id,pointId:point.id,owner:before});b.click();
   await wait(()=>rt.getStage().deploymentPoints.find(p=>p.id===point.id)?.owner==='PLAYER','正式據點占領');const after=rt.getStage().deploymentPoints.find(p=>p.id===point.id);report('CAPTURE_RESULT',{unitId:id,pointId:point.id,before,after:after.owner,coresBefore:coresBefore.map(c=>({owner:c.owner,hp:c.hp})),coresAfter:rt.getCores().map(c=>({owner:c.owner,hp:c.hp}))});await waitAction(id,'占領收尾');continue;
  }
  if(point?.owner==='PLAYER'&&holder(actor,point))report('HOLD_POINT',{unitId:id,pointId:point.id,owner:point.owner,at:coord(actor),captureTiles:point.captureTiles.map(coord),countsForObjectives:actor.countsForObjectives!==false,canCapture:actor.canCapture!==false});
  snap=snapshot();const skillStart=(w.performance??globalThis.performance).now();const plan=chooseSkill(w,world,actor,snap);report('SKILL_PLAN',{unitId:id,planMs:Math.max(0,(w.performance??globalThis.performance).now()-skillStart),skillId:plan?.s.id??null,targetId:plan?.target.id??null});
  if(plan){const {s,target,kind}=plan,b=menuButton(w,s.category==='ATTACK'?'攻擊':'魔法／特殊技能');
   if(b){b.click();const choose=skillButton(w,s);if(choose){report('SKILL_REQUEST',{unitId:id,skillId:s.id,targetId:target.id,purpose:kind,before:actorState(actor),targetBefore:actorState(target)});choose.click();
     if(kind==='SHIELD_STANCE'){await waitAction(id,'大盾防禦收尾');report('SKILL_RESULT',{unitId:id,skillId:s.id,targetId:target.id,purpose:kind,after:actorState(live(id)),targetAfter:actorState(live(target.id)),...completion(id)});continue;}
     const aimed=snapshot();const selected=aimed.map.tiles.find(t=>t.x===target.x&&t.y===target.y&&t.attackable===true&&world.te.occupantAt(world.units,t.x,t.y)?.id===target.id);
     if(aimed.mode==='attack'&&selected){report('SKILL_TARGET',{unitId:id,skillId:s.id,targetId:target.id,x:target.x,y:target.y,highlighted:true});fail(rt.clickBattleTile(target.x,target.y)===true,'DEFENSE_SKILL_TILE_REJECTED');const model=rt.getEngagementPresentation?.();if(model?.mode==='support-select'){const confirm=model.actions.find(a=>a.id==='CONFIRM_ENGAGEMENT'&&!a.disabled);fail(confirm,'DEFENSE_ENGAGEMENT_CONFIRM_MISSING');rt.handleEngagementUIAction(confirm.id,confirm.payload??{});}
      await waitAction(id,'技能及交戰收尾');report('SKILL_RESULT',{unitId:id,skillId:s.id,targetId:target.id,purpose:kind,after:actorState(live(id)),targetAfter:actorState(live(target.id)),...completion(id)});continue;
     }
     // No target accepted; use the official cancel/return UI, never commit a
     // speculative target or switch actors in a targeting mode.
     const cancel=menuButton(w,'取消施放');fail(cancel,'DEFENSE_UNSUPPORTED_SKILL_MODE '+aimed.mode);cancel.click();report('SKILL_NOT_TARGETABLE',{unitId:id,skillId:s.id,targetId:target.id});
    }
    const back=menuButton(w,'返回');fail(back,'DEFENSE_SKILL_BACK_MISSING');back.click();
   }
  }
  if(!same()||!ready(live(id)))continue;const waitButton=menuButton(w,'待機');fail(waitButton,'DEFENSE_WAIT_MENU_MISSING');report('WAIT_REQUEST',{unitId:id});waitButton.click();await waitAction(id,'正式待機收尾');report('WAIT_RESULT',{unitId:id,after:actorState(live(id)),...completion(id)});
 }
}

export function preferGuardReaction(w,model){const u=w.UnitRuntimeEngine?.getLiveUnit?.(model?.defenderId);if(!u||!own(u))return null;const points=w.CardTacticsRuntime.getStage()?.deploymentPoints??[];const critical=points.some(p=>p.owner==='PLAYER'&&holder(u,p))||Number(u.hp)<Number(u.character?.combat?.hp||0)*0.5;if(!critical)return null;return (model.actions??[]).find(a=>a.id==='REACTION_DEFENSE'&&!a.disabled)??null;}

export function reconcileCoreStates(states,events){const intervals=[];for(let i=1;i<states.length;i++){const a=states[i-1],b=states[i];for(const before of a.cores){const after=b.cores.find(c=>c.owner===before.owner);if(!after||!Number.isFinite(before.hp)||!Number.isFinite(after.hp)||before.hp===after.hp)continue;const observed=events.filter(e=>e.kind==='CORE_DAMAGE'&&e.owner===before.owner&&e.sequence>a.eventSequence&&e.sequence<=b.eventSequence);const known=observed.reduce((n,e)=>n+Math.max(0,e.damage-e.absorbed),0);intervals.push({owner:before.owner,fromRound:a.round,toRound:b.round,fromHp:before.hp,toHp:after.hp,observedHpDelta:before.hp-after.hp,loggedHpDamage:known,unreconciledHpDelta:before.hp-after.hp-known,sourceSequences:observed.map(e=>e.sequence)});}}return intervals;}
