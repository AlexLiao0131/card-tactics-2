import {VOLCANIC_CONTEST} from "./stage-database.js";
export const BattleObjectiveController=(()=>{
"use strict";
function create(ctx){
 if(!ctx?.state||!ctx?.setMatchResult)throw new Error("BattleObjectiveController requires state/setMatchResult.");
 function hasPendingReinforcement(team){
   const s=ctx.state();
   return !!globalThis.StageEngine?.hasPendingSpawn?.(s.stageState,team);
 }
 function activeObjectives(){
   const s=ctx.state();
   return globalThis.StageEngine?.objectives?.(s.stageState,s.stage)||{victory:s.stage?.victory??null,defeat:s.stage?.defeat??null};
 }
 function objectiveContext(){
   const s=ctx.state(),areas={};
   for(const point of DeploymentEngine.points(s.stage))areas[point.id]=point.area||point.captureTiles||[];
   for(const[id,area]of Object.entries(s.stage.objectiveAreas||{}))areas[id]=area;
   return{escort:s.stageState?.escort,round:s.round,units:s.units,cores:s.cores,cardState:s.cardState,enemyCardState:s.enemyCardState,areas,deploymentPoints:DeploymentEngine.points(s.stage),isCharacterCard:id=>CardDatabase.isCharacter(CardDatabase.get(id)),hasPendingReinforcement};
 }
 function finishMatch(result,reason=null){
   if(ctx.state().matchResult)return true;
   ctx.setMatchResult(result,reason);ctx.onMatchEnd?.(result,reason);return true;
 }
 function checkMatchEnd({allowExhaustion=true}={}){
   const s=ctx.state();
   if(s.matchResult)return true;
   const party=s.stageState?.coopParty;
   if(party){
     if(!party.unitIds.some(id=>s.units.some(u=>u.id===id&&u.alive)))
       return finishMatch("DEFEAT","PARTY_DEFEATED");
     const fallen=s.units.find(u=>u.encounterId===party.goalEncounter&&u.boss&&!u.alive&&u.hp<=0&&!u.hallucination);
     if(!fallen)return false;
     return finishMatch(fallen.boss.defeatedBy==="P"?"VICTORY":"DEFEAT","BOSS_DEFEATED");
   }
   const volcanic=s.stageState?.competitiveObjective===VOLCANIC_CONTEST;
   if(!volcanic){
     const world=objectiveContext(),rules=activeObjectives();
     const pending=ctx.pendingMoveUnitId?.();
     // A provisional move can still be canceled. Only campaign victory
     // waits for it to commit; defeat continues to use the full rule set.
     const result=ObjectiveEngine.evaluateMatch(s.stage?.mode==="CAMPAIGN"&&pending?{...rules,victory:null}:rules,world);
     if(result.ended)return finishMatch(result.result);
   }
   const goal=s.stageState?.bossVictoryEncounter;
   if(!goal)return false;
   const fallen=s.units.find(u=>u.encounterId===goal&&u.boss&&!u.alive&&u.hp<=0&&!u.hallucination);
   const winner=fallen?.boss.defeatedBy;
   if(winner==="P"||winner==="E")
     return finishMatch(winner==="P"?"VICTORY":"DEFEAT","BOSS_DEFEATED");
   if(!volcanic||!allowExhaustion||ctx.canCheckExhaustion?.()===false)return false;
   const world={...objectiveContext(),hasPendingRecovery:ctx.hasPendingRecovery};
   const left=ObjectiveEngine.exhausted(world,"PLAYER",{reinforcementsOnly:true});
   const right=ObjectiveEngine.exhausted(world,"ENEMY",{reinforcementsOnly:true});
   return (left||right)?finishMatch(left&&right?"DRAW":left?"DEFEAT":"VICTORY","BATTLE_EXHAUSTED"):false;
 }
 return Object.freeze({hasPendingReinforcement,activeObjectives,objectiveContext,checkMatchEnd,finishMatch});
}
return Object.freeze({create});
})();
globalThis.BattleObjectiveController=BattleObjectiveController;
