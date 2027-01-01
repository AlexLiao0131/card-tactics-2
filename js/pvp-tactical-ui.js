/**
 * Network input adapter for the ORIGINAL tactical UI.
 * All modes use #battleScreen, #skillBar, the same BattleCommandMenuUI
 * button presenter and CardHandUI. Only command source differs: PvP submits
 * identifiers published by the canonical server, never local rule outcomes.
 */
import { CardDatabase } from './card-database.js';
import './terrain-database.js';
import { DeploymentEngine } from './deployment-engine.js';
import './card-phase-controller.js';
import { SkillDatabase } from './skill-database.js';
import { focusRenderedEngagement } from './battle-camera.js';
import { TacticalEngine } from './tactical-engine.js';
import { TILE_SIZE,ELEVATION_HEIGHT,UNIT_VISUAL_HEIGHT } from './coordinate-system.js';
import { BattleCommandMenuUI, battleCommandEntries, battleSkillCategory, battleSkillStep, battleSkillFolders, renderBattleSkillFlow, renderBattleSkillVariants, renderBattleSkillAim, battleAreaAimLabel, battleItemMenuEntries, enchantmentRecipientGroups, enchantRecipientMark, enchantWeaponIcon, createEnchantmentRecipientMarker } from './battle-command-menu-ui.js';

const GAME_PHASES=new Set(['BATTLEFIELD_READY','PLAYER_CARD_PHASE','PLAYER_TACTICAL_PHASE',
  'ENEMY_CARD_PHASE','ENEMY_TACTICAL_PHASE','PVP_REACTION_PENDING','MATCH_ENDED']);
const UNIT_TEAM=['P','E'];
const CARD_PHASE=['PLAYER_CARD_PHASE','ENEMY_CARD_PHASE'];
const TACTICAL_PHASE=['PLAYER_TACTICAL_PHASE','ENEMY_TACTICAL_PHASE'];
// MATCH_STATE proves that the deployed Worker implements the same private
// tactical projection contract as this client; an old Worker cannot silently
// turn missing move/skill options into empty arrays.
const PVP_TACTICAL_PROJECTION_CONTRACT='CT2_NATIVE_TACTICAL_V4';
const nameOf=unit=>unit?.name||unit?.character?.name||unit?.characterId||unit?.id||'角色';
const skillChoices=(unit,followup)=>{
  const skills=unit?.attackSkills||[];
  return followup?.unitId===unit?.id
    ?skills.filter(skill=>skill.weaponSlot===followup.weaponSlot):skills;
};
const knownSkill=id=>{try{return SkillDatabase.get(id);}catch{return null;}};
const chosenSkill=(choice,unit)=>{
  const base=knownSkill(choice?.skillId);
  if(choice?.variantId)return SkillDatabase.resolveVariant(base,choice.variantId)||base;
  const live=unit?.skillCatalog?.find(entry=>entry.id===choice?.skillId);
  // Display the current form without deriving aim or damage locally.
  if(base&&live?.inspection)return {...base,name:live.inspection.title||live.name||base.name,_inspection:live.inspection,...(live.semanticIconId?{semanticIconId:live.semanticIconId}:{})};
  return base&&live?.naturalAttackProfile?{...base,_naturalAttackProfile:live.naturalAttackProfile}:base;
};
const selectedVariant=choice=>choice?.variantId?{variantId:choice.variantId}:{};
const supportedSkillsForSection=(unit,section)=>skillChoices(unit)
  .filter(entry=>battleSkillCategory(knownSkill(entry.id))===section);

export class PvpTacticalUI {
  constructor({root,canvas,seat,sendCommand,isConnected=()=>true,createBridge,ensureBabylon,
    onRendered=()=>{},onInspect=()=>{},onSelection=()=>{},onRenderFailure=()=>{},onOpenGeneratedCards=()=>{},
    renderOfficialEngagement=null}={}){
    if(!root||root.id!=='skillBar'||!canvas||(!Number.isInteger(seat)||seat<0||seat>3)||
       typeof sendCommand!=='function'||typeof createBridge!=='function'||typeof ensureBabylon!=='function')
      throw Error('NATIVE_TACTICAL_MENU_REQUIRED');
    this.root=root;this.menuUI=new BattleCommandMenuUI(root);
    this.canvas=canvas;this.seat=seat;this.sendCommand=sendCommand;
    this.isConnected=isConnected;this.createBridge=createBridge;this.ensureBabylon=ensureBabylon;
    this.onRendered=onRendered;this.onInspect=onInspect;this.onSelection=onSelection;
    this.onRenderFailure=onRenderFailure;this.onOpenGeneratedCards=onOpenGeneratedCards;
    this.renderOfficialEngagement=typeof renderOfficialEngagement==='function'?renderOfficialEngagement:null;
    this.match=null;this.bridge=null;this.closed=false;this.presented=false;
    this.selectedUnitId=null;this.mode='SELECT';this.menu='command';this.target=null;this.areaAim=null;
    this.renderToken=0;this.newestRender=null;this.serverSnapshot=null;
    this.enchantIdentities=new Map();this.enchantCounters=new Map();
    this.enchantMarkers=new Map();this.enchantMarkerRoot=null;
    this.enchantMarkerScene=null;this.enchantMarkerObserver=null;this.enchantCandidates=[];
    this.lastProjectionWarningRevision=null;this.lastEventAuditRevision=null;this.lastAimAuditKey=null;
    this.reactionStage='overview';this.reactionGuard=null;this.reactionMethod=null;this.reactionAttackKey=null;
    // Await authoritative MATCH_STATE before treating a WebSocket card send
    // as committed. Retain the original card selection on a rejected command.
    this.pendingCardCommit=null;
    this.attackPreview=null;this.engagementFocusKey=null;
  }
  isActive(){return GAME_PHASES.has(this.match?.view?.phase);}
  isCoop(){return this.match?.view?.coop===true;}
  teamIndex(){return this.isCoop()?0:this.seat;}
  owns(unit){return !!unit&&(this.isCoop()?unit.controlled===true:unit.team===UNIT_TEAM[this.teamIndex()]);}
  myTurn(){return this.match?.view?.activeSeat===this.seat;}
  isCardPhase(){return this.match?.view?.phase===CARD_PHASE[this.teamIndex()];}
  canDeployCards(){return this.isCardPhase()||(this.isCoop()&&this.isTacticalPhase());}
  isTacticalPhase(){return this.match?.view?.phase===TACTICAL_PHASE[this.teamIndex()];}
  selectedUnit(){return this.match?.view?.units?.find(unit=>unit.id===this.selectedUnitId)||null;}
  setPresented(value){
    this.presented=!!value;
    if(!this.presented){this.clearEngagementFocus('PVP_BATTLE_HIDDEN');this.clearEnchantmentMarkers();this.menuUI.clear();this.onSelection(null,{canAct:false});return;}
    this.update();this.publishSelection();this.refreshNativePresentation();
  }
  receiveMatch(match){
    if(this.closed||match?.view?.seat!==this.seat||!Number.isSafeInteger(match.revision))return false;
    if(this.match&&match.revision<this.match.revision)return false;
    const previous=this.match?.view?.phase,previousSeat=this.match?.view?.activeSeat;
    this.match=match;
    const cardReaction=match.view?.cardReaction;
    const reactionCardKey=cardReaction?`${cardReaction.cardId}:${cardReaction.x},${cardReaction.y}:${cardReaction.attackingSeat}`:null;
    if(reactionCardKey!==this.reactionCardKey){this.cardReactionSelection=null;this.reactionCardKey=reactionCardKey;}
    const pendingAttack=match.view?.pendingAttack;
    const reactionKey=pendingAttack?`${match.revision}:${pendingAttack.attackerId}:${pendingAttack.defenderId??pendingAttack.targetId}:${pendingAttack.skillId}`:null;
    if(reactionKey!==this.reactionAttackKey){
      this.reactionStage='overview';this.reactionGuard=null;this.reactionMethod=null;
      this.reactionAttackKey=reactionKey;
    }
    const pending=this.pendingCardCommit;
    if(pending&&match.revision>pending.revision){
      const remaining=(match.view.own?.hand||[]).filter(card=>card.id===pending.cardId).length;
      this.pendingCardCommit=null;
      if(remaining<pending.handCount)this.cancelTarget();
    }
    const selected=this.selectedUnit();
    if(previous!==match.view.phase || previousSeat!==match.view.activeSeat || (this.selectedUnitId&&!selected))this.cancelTarget({clearSelection:!selected});
    if(selected?.acted&&!match.view.enchantmentFollowup && this.mode!=='SELECT')this.cancelTarget();
    this.verifyTacticalProjection();
    this.update();this.publishSelection();this.refreshNativePresentation();return true;
  }
  verifyTacticalProjection(){
    if(!this.myTurn()||!this.isTacticalPhase())return true;
    const view=this.match.view;
    const own=(view.units||[]).filter(unit=>this.owns(unit));
    const missing=['reachableTiles','skillCatalog','enchantmentOptions','aimOptions'].filter(key=>
      own.some(unit=>!Array.isArray(unit[key])));
    if(view.tacticalProjectionContract!==PVP_TACTICAL_PROJECTION_CONTRACT)
      missing.unshift('tacticalProjectionContract');
    if(!missing.length)return true;
    if(this.lastProjectionWarningRevision!==this.match.revision){
      this.lastProjectionWarningRevision=this.match.revision;
      globalThis.CardTacticsDiagnostics?.push?.('PVP_TACTICAL_PROJECTION_MISMATCH',{
        seat:this.seat,revision:this.match.revision,phase:view.phase,
        serverContract:view.tacticalProjectionContract??null,
        expectedContract:PVP_TACTICAL_PROJECTION_CONTRACT,missing
      });
    }
    const status=document.getElementById('turnStatus');
    if(status)status.textContent=`PVP 伺服器版本／技能投影未同步（${missing.join('、')}）；請重新部署 Cloudflare PVP Worker。`;
    return false;
  }
  cancelTarget({clearSelection=false}={}){
    this.mode='SELECT';this.menu='command';this.target=null;this.areaAim=null;this.attackPreview=null;
    // Cancelling target mode must clear native attack markers on the next publish.
    if(this.presented&&this.serverSnapshot)this.refreshNativePresentation();
    this.pendingCardCommit=null;
    if(clearSelection)this.selectedUnitId=null;
  }
  chooseCard(cardId,graveyardCardId=null){
    if(this.match?.view?.cardReaction||!this.canDeployCards()||!this.myTurn()||!this.isConnected())return false;
    const available=this.match.view.own?.hand||[];
    if(!available.some(card=>card.id===cardId))return false;
    const playable=this.match.view.own?.playableCardIds;
    if(Array.isArray(playable)&&!playable.includes(cardId))return false;
    this.pendingCardCommit=null;
    const card=CardDatabase.get(cardId);
    if(CardDatabase.isCharacter(card)){
      if(this.isCoop())this.selectedUnitId=null;
      this.mode='DEPLOY';this.target={cardId};this.update();
      if(!this.refreshNativePresentation()&&this.presented&&
         (!this.bridge?.renderer||!this.serverSnapshot||!this.samePublicBattlefield(this.serverSnapshot)))
        this.reportRenderFailure('PVP_DEPLOYMENT_RENDER_NOT_READY');
      return 'TARGET';
    }
    const commandKind=globalThis.CardPhaseController?.commandKind?.(card);
    if(commandKind==='GRAVEYARD'){
      const choices=this.match.view.own?.graveyardCardIds||[];
      if(!choices.length)return false;
      if(graveyardCardId===null)return 'TARGET';
      if(!choices.includes(graveyardCardId))return false;
      return this.request({type:'PLAY_INSTANT_CARD',cardId,graveyardCardId})?'SENT':false;
    }
    if(commandKind==='INSTANT')
      return this.request({type:'PLAY_INSTANT_CARD',cardId})?'SENT':false;
    if(commandKind==='TARGETED'){
      this.mode='TARGET_CARD';this.target={cardId};this.update();return 'TARGET';
    }
    // Unknown types fail closed; the server owns its allowed card actions.
    return false;
  }
  cancelCardTarget(){this.cancelTarget();this.update();this.refreshNativePresentation();}
  /** The seat-private server projection is authoritative. Older Workers that
   * predate deployableTiles can be shown via the SAME official DeploymentEngine,
   * using only server-published map/ownership. The server still validates each
   * command, so this read-only compatibility path grants no gameplay authority.
   */
  deploymentTiles(cardId=this.target?.cardId){
    const v=this.match?.view;
    if(cardId&&Array.isArray(v?.deployableTilesByCard?.[cardId]))return v.deployableTilesByCard[cardId];
    if(cardId&&Array.isArray(v?.normalDeployableTiles))return v.normalDeployableTiles;
    if(Array.isArray(v?.deployableTiles))return v.deployableTiles;
    const battlefield=v?.battlefield;
    const map=battlefield?.map||this.serverSnapshot?.map;
    const stage={deploymentPoints:battlefield?.deploymentPoints};
    if(!Array.isArray(map?.tiles)||!Array.isArray(stage.deploymentPoints))return null;
    const owner=this.seat===0?'PLAYER':'ENEMY';
    return DeploymentEngine.area(stage,owner).filter(tile=>
      DeploymentEngine.canDeploy({stage,map,units:v?.units||[],owner,x:tile.x,y:tile.y}));
  }

  request(action){
    if(!this.isConnected())return false;
    const reaction=this.match?.view?.cardReaction;
    if(reaction)return reaction.defendingSeat===this.seat&&action?.type==='REACT_CARD'&&this.sendCommand(action);
    if(!this.myTurn()&&!(action?.type==='BEGIN_BATTLE'&&
       this.match?.view?.phase==='BATTLEFIELD_READY'&&this.seat===0))return false;
    return this.sendCommand(action);
  }
  nextUnit(){
    if(!this.isTacticalPhase()||!this.myTurn())return false;
    const units=(this.match?.view?.units||[]).filter(unit=>unit.alive!==false&&
      this.owns(unit)&&!unit.acted&&!unit.waited);
    if(!units.length)return false;
    const index=units.findIndex(unit=>unit.id===this.selectedUnitId);
    this.selectedUnitId=units[(index+1)%units.length].id;
    this.cancelTarget();this.clearEnchantmentMarkers();this.update();this.publishSelection();this.refreshNativePresentation();return true;
  }
  endPhase(){
    if(this.isTacticalPhase()&&this.myTurn())return this.request({type:'END_TACTICAL_PHASE'});
    return false; // CardHandUI owns the original card phase's end button.
  }
  selectUnit(unitId){
    const unit=this.match?.view?.units?.find(candidate=>candidate.id===unitId);
    if(!unit||unit.alive===false||!this.owns(unit))return false;
    this.selectedUnitId=unit.id;this.cancelTarget();this.update();this.publishSelection();
    // Log the server-owned action flags alongside the render revision. If
    // movement is absent, the exported diagnostics now identify whether the
    // authority locked this unit or Babylon failed to publish its overlay.
    globalThis.CardTacticsDiagnostics?.push?.('PVP_MOVE_SELECTION',{
      seat:this.seat,revision:this.match.revision,phase:this.match.view.phase,
      unitId:unit.id,moved:!!unit.moved,acted:!!unit.acted,waited:!!unit.waited,
      reachableTiles:Array.isArray(unit.reachableTiles)?unit.reachableTiles.length:null,
      projectionContract:this.match.view.tacticalProjectionContract??null,
      renderRevision:this.serverSnapshot?.revision??null
    });
    this.verifyTacticalProjection();
    if(!this.refreshNativePresentation()&&this.presented&&
       (!this.bridge?.renderer||!this.serverSnapshot||!this.samePublicBattlefield(this.serverSnapshot)))
      this.reportRenderFailure('PVP_SELECTION_RENDER_NOT_READY');
    return true;
  }
  reportRenderFailure(reason){
    const revision=this.match?.revision;
    if(!this.presented||!Number.isSafeInteger(revision))return false;
    globalThis.CardTacticsDiagnostics?.push?.('PVP_RENDER_REJECTED',{
      seat:this.seat,revision,reason,
      rendererStages:[...(this.bridge?.renderer?.presentationCommitHistory?.at(-1)?.failedStages||[])]
    });
    this.onRenderFailure({seat:this.seat,revision},new Error(reason));
    return true;
  }
  publishSelection(){
    const unit=this.presented&&this.isTacticalPhase()?this.selectedUnit():null;
    this.onSelection(unit,{canAct:!!(unit&&!unit.acted&&!unit.waited&&this.myTurn()&&this.isConnected())});
  }
  // The ORIGINAL HighlightRenderer and UnitHudOverlay consume the official
  // Babylon snapshot. Selection is a local view choice; reachability is
  // computed by the SERVER's own TacticalEngine and never guessed here.
  // The smaller MATCH_STATE is intentionally delivered before the expensive
  // 3D render. The existing geometry can still show the NEW authority's
  // reachable/owned cells while the corresponding full snapshot is in flight.
  samePublicBattlefield(snapshot){
    const expected=this.match?.view?.battlefield?.map,actual=snapshot?.map;
    return !!(expected&&actual&&typeof expected.id==='string'&&
      actual.id===expected.id&&actual.width===expected.width&&
      actual.height===expected.height);
  }
  clearEngagementFocus(reason){
    if(!this.engagementFocusKey)return;
    this.bridge?.renderer?.camera?.cancelEngagementFocus?.(reason);
    this.engagementFocusKey=null;
  }
  syncEngagementFocus(renderer,source){
    const cardReaction=this.match?.view?.cardReaction;
    if(cardReaction?.defendingSeat===this.seat&&Array.isArray(cardReaction.impact)){
      if(source.revision!==this.match.revision)return false;
      const key="pvp:card-reaction:"+this.reactionCardKey;
      if(this.engagementFocusKey===key)return true;
      const tiles=new Map((source.map?.tiles||[]).map(t=>[t.x+','+t.y,t]));
      const points=cardReaction.impact.map(p=>tiles.get(p.x+','+p.y)).filter(Boolean).map(t=>({...t,renderZ:t.elevation}));
      if(!points.length||renderer?.camera?.focusEngagement?.(points,key,{minZoom:1.0,maxZoom:1.5,screenLift:.13})!==true)return false;
      this.engagementFocusKey=key;return true;
    }
    const pending=this.match?.view?.phase==='PVP_REACTION_PENDING'?this.match.view.pendingAttack:null;
    const preview=this.mode==='DECLARE_ATTACK'?this.attackPreview:null;
    const engagement=pending||preview;
    if(!engagement){this.clearEngagementFocus('PVP_ENGAGEMENT_EXIT');return false;}
    // Wait until the matching render stream is committed; older snapshots may
    // contain a participant that the new revision no longer authorizes.
    if(source.revision!==this.match.revision)return false;
    const ids=[engagement.attackerId,engagement.defenderId??engagement.targetId];
    const allowed=new Set((this.match.view.units||[]).map(unit=>unit.id));
    const points=ids.map(id=>allowed.has(id)?source.units.find(unit=>unit.id===id):null).filter(Boolean);
    if(!points.length)return false;
    const key=`pvp:${pending?'engaged':'preview'}:${ids.join(':')}:${engagement.skillId}`;
    if(this.engagementFocusKey===key)return true;
    if(!focusRenderedEngagement(renderer,points,key))return false;
    this.engagementFocusKey=key;
    return true;
  }
  refreshNativePresentation(){
    const renderer=this.bridge?.renderer,source=this.serverSnapshot;
    if(!this.presented||!renderer||!source||!this.match||
       source.revision>this.match.revision||!this.samePublicBattlefield(source))return false;
    const unit=this.isTacticalPhase()&&this.myTurn()?this.selectedUnit():null;
    const reachable=new Set(unit&&!unit.moved&&!unit.acted&&!unit.waited
      ?(unit.reachableTiles||[]).map(t=>`${t.x},${t.y}`):[]);
    const stride=new Set((unit?.reachableTiles||[]).filter(t=>t.stride===true).map(t=>`${t.x},${t.y}`));
    const aim=unit&&this.mode!=='SELECT'&&this.target?.skillId
      ?this.activeSkillAim(unit,this.mode,this.target.skillId):null;
    // Both sets are certified by the same Worker that accepts the command.
    // targetRange is the original native preview; attackable is legal contact.
    const skill=chosenSkill(this.target);
    const areaAimActive=!!(unit&&this.mode==='CAST_MAP_SKILL'&&(!!aim?.areaFootprints||TacticalEngine.isAreaAimSkill(skill)));
    if(areaAimActive)this.ensureAreaAim(unit,aim);
    const preview=aim?.fixedArea||(areaAimActive&&this.areaAim?aim?.areaFootprints?.[`${this.areaAim.x},${this.areaAim.y}`]:null);
    const reactionPreview=this.match?.view?.cardReaction?.defendingSeat===this.seat?this.match.view.cardReaction.impact||[]:[];
    const previewKeys=new Set([...(preview||[]),...reactionPreview].map(t=>`${t.x},${t.y}`));
    const environmentAim=this.mode==='DECLARE_ATTACK'&&unit?.aimOptions?.find(entry=>
      entry.type==='CAST_ENVIRONMENT_CONTACT'&&entry.skillId===this.target?.skillId);
    const range=new Set([...(aim?.tiles||[]),...(environmentAim?.tiles||[])].map(t=>`${t.x},${t.y}`));
    const reactionTiles=this.match?.view?.cardReaction?.options?.find(o=>o.cardId===this.cardReactionSelection)?.tiles||[];
    const attackable=new Set([...(aim?.actionableTiles||[]),...(environmentAim?.actionableTiles||[]),...reactionTiles].map(t=>`${t.x},${t.y}`));
    if(unit&&this.mode!=='SELECT'&&this.target?.skillId){
      const key=`${this.match.revision}:${unit.id}:${this.mode}:${this.target.skillId}:${this.target.variantId||''}`;
      if(this.lastAimAuditKey!==key){
        this.lastAimAuditKey=key;
        globalThis.CardTacticsDiagnostics?.push?.('PVP_NATIVE_AIM_PRESENTATION',{
          seat:this.seat,revision:this.match.revision,unitId:unit.id,
          command:this.mode,skillId:this.target.skillId,
          sourceHasAimOptions:Array.isArray(unit.aimOptions),
          matchedAim:!!aim,rangeTiles:range.size,actionableTiles:attackable.size,
          sourceRevision:source.revision
        });
      }
    }
    const deploying=this.canDeployCards()&&this.myTurn()&&
      this.mode==='DEPLOY'&&!!this.target?.cardId;
    const deployable=new Set(deploying
      ?(this.deploymentTiles()||[]).map(t=>`${t.x},${t.y}`):[]);
    // MATCH_STATE already carries the public, server-owned sites. Reconcile
    // their current owners even if a rendered frame is one revision behind;
    // do not infer colors from seat or invent a client deployment rule.
    const areaOwner=new Map();
    for(const point of this.match.view.battlefield?.deploymentPoints||[]){
      if(!['PLAYER','ENEMY','NEUTRAL'].includes(point.owner))continue;
      for(const cell of point.area||[]){
        const key=`${cell.x},${cell.y}`;
        if(!areaOwner.has(key))areaOwner.set(key,point.owner);
      }
    }
    const tiles=source.map.tiles.map(tile=>{
      const key=`${tile.x},${tile.y}`;
      return {...tile,reachable:reachable.has(key),strideReachable:reachable.has(key)&&stride.has(key),
        targetRange:range.has(key),attackable:attackable.has(key),aimPreview:previewKeys.has(key),aimCenter:areaAimActive&&this.areaAim?.x===tile.x&&this.areaAim?.y===tile.y,aimLegal:areaAimActive&&attackable.has(key),
        deploymentAreaOwner:areaOwner.get(key)??tile.deploymentAreaOwner??null,
        // The canonical server owns legality. Not every colored home area is
        // selectable (some cells are blocked, occupied or enemy-owned).
        deployable:deployable.has(key)};
    });
    const hidden=new Set(aim?.opticallyHiddenUnitIds||[]),environment=source.presentation?.environment;
    const presentation={...source.presentation,friendlyCraterSelection:this.mode==="SELECT"&&this.isTacticalPhase()&&this.myTurn(),areaAimActive,aimCenter:areaAimActive?this.areaAim:null};
    if(hidden.size){
      const outlines=(source.units||[]).filter(u=>hidden.has(u.id))
        .map(u=>TacticalEngine.opticalOutlineDescriptor(u)).filter(Boolean);
      presentation.opticalSilhouettes=[...(source.presentation?.opticalSilhouettes||[]),...outlines];
    }
    if(hidden.size&&environment?.lightSources)presentation.environment={...environment,
      lightSources:environment.lightSources.filter(light=>!hidden.has(light.unitId)&&
        !(light.source==="UNIT_TILE_LIGHT"&&hidden.has(light.sourceId)))};
    const ownedIds=this.isCoop()?new Set((this.match.view.units||[]).filter(u=>this.owns(u)).map(u=>u.id)):null;
    const view={...source,presentation,map:{...source.map,tiles},units:source.units.filter(u=>!hidden.has(u.id)).map(u=>({
      ...u,...(u.craterPickZ!=null&&ownedIds&&!ownedIds.has(u.id)?{craterPickZ:undefined}:{}),selected:!!(unit&&u.id===unit.id)
    }))};
    // No terrain/water redraw for a local selection. Reuse the exact native
    // overlay/HUD/anchor consumers and their existing geometry/DOM nodes.
    // Delegate every interactive overlay to the SAME BabylonRenderer used by
    // local/Gemini. Do not maintain a parallel online HUD/highlight renderer.
    if(typeof renderer.syncInteractionPresentation==='function'){
      // A failed native overlay commit is NOT a successful selection. The
      // canonical renderer already knows which subsystem failed; ask the same
      // WebSocket authority for another full presentation instead of silently
      // leaving the actor with no reachable cells or deployment color.
      if(renderer.syncInteractionPresentation(view)!==true){
        this.reportRenderFailure('PVP_INTERACTION_RENDER_INCOMPLETE');
        return false;
      }
    }else{
      // Lightweight test adapters expose the native sub-renderers directly.
      renderer.highlights?.sync(view);
      renderer.unitHud?.sync(view);
      renderer.syncActionAnchor?.(view);
      renderer.lastState=view;
    }
    this.syncEngagementFocus(renderer,source);
    this.onRendered(view);
    if(this.enchantCandidates.length)this.syncEnchantmentMarkers(this.enchantCandidates,this.selectedUnit());
    return true;
  }
  enchantIdentity(target){
    if(!target?.id)return null;
    if(!this.enchantIdentities.has(target.id)){
      const type=target.characterId||target.name||target.id;
      const ordinal=(this.enchantCounters.get(type)||0)+1;
      this.enchantCounters.set(type,ordinal);
      this.enchantIdentities.set(target.id,{ordinal,mark:enchantRecipientMark(ordinal)});
    }
    return this.enchantIdentities.get(target.id);
  }
  clearEnchantmentMarkers(){
    if(this.enchantMarkerScene&&this.enchantMarkerObserver)
      this.enchantMarkerScene.onAfterRenderObservable.remove(this.enchantMarkerObserver);
    this.enchantMarkerScene=null;this.enchantMarkerObserver=null;
    this.enchantMarkers?.clear();this.enchantCandidates=[];
    this.enchantMarkerRoot?.remove();this.enchantMarkerRoot=null;
  }
  focusEnchantmentRecipient(id){
    const key=String(id);
    for(const [targetId,marker] of this.enchantMarkers){
      const active=targetId===key;
      marker.style.opacity=active?'1':'.55';
      marker.style.borderColor=active?'#fff0a0':'#6f9bb8';
      marker.setAttribute('aria-pressed',String(active));
    }
    for(const button of this.root.querySelectorAll?.('[data-enchant-recipient]')||[]){
      const active=button.dataset.enchantRecipient===key;
      button.style.borderColor=active?'#ffe197':'#42566a';
      button.style.background=active?'#304157':'#132130';
      if(active)button.scrollIntoView?.({block:'nearest',inline:'nearest'});
    }
  }
  updateEnchantmentMarkerPositions(){
    const renderer=this.bridge?.renderer;
    if(!this.presented||!renderer?.scene||!renderer?.camera?.camera||!renderer.engine)return;
    const {scene,engine,canvas}=renderer,camera=renderer.camera.camera;
    const viewport=camera.viewport.toGlobal(engine.getRenderWidth(),engine.getRenderHeight());
    const rect=canvas.getBoundingClientRect();
    const transform=scene.getTransformMatrix();
    const sx=rect.width/Math.max(1,engine.getRenderWidth()),sy=rect.height/Math.max(1,engine.getRenderHeight());
    for(const {target} of this.enchantCandidates){
      const marker=this.enchantMarkers.get(String(target.id));if(!marker)continue;
      const source=this.serverSnapshot?.units?.find(u=>u.id===target.id)||target;
      if(!source||source.alive===false){marker.hidden=true;continue;}
      const z=Number(source.renderZ??source.z??0);
      const world=new BABYLON.Vector3(Number(source.x)*TILE_SIZE,z*ELEVATION_HEIGHT+UNIT_VISUAL_HEIGHT+.35,Number(source.y)*TILE_SIZE);
      const projected=BABYLON.Vector3.Project(world,BABYLON.Matrix.Identity(),transform,viewport);
      if(projected.z<0||projected.z>1){marker.hidden=true;continue;}
      const x=rect.left+projected.x*sx,y=rect.top+projected.y*sy;
      marker.hidden=x<rect.left-14||x>rect.right+14||y<rect.top-14||y>rect.bottom+14;
      if(!marker.hidden){marker.style.left=`${x}px`;marker.style.top=`${y}px`;}
    }
  }
  syncEnchantmentMarkers(groups,actor){
    if(!groups.length||!this.presented||typeof document.body?.appendChild!=='function'){
      this.clearEnchantmentMarkers();return;
    }
    if(!this.enchantMarkerRoot){
      const root=document.createElement('div');root.className='enchantment-recipient-markers';
      root.style.cssText='position:fixed;inset:0;z-index:119;pointer-events:none;overflow:hidden;';
      document.body.appendChild(root);this.enchantMarkerRoot=root;
    }
    this.enchantCandidates=groups;
    const desired=new Set(groups.map(group=>String(group.target.id)));
    for(const [key,marker] of this.enchantMarkers)
      if(!desired.has(key)){marker.remove();this.enchantMarkers.delete(key);}
    for(const {target} of groups){
      const key=String(target.id);if(this.enchantMarkers.has(key))continue;
      const self=target.id===actor.id,identity=this.enchantIdentity(target);
      const marker=createEnchantmentRecipientMarker({self,identity:{...identity,name:target.name},
        onSelect:()=>this.focusEnchantmentRecipient(target.id)});
      this.enchantMarkerRoot.appendChild(marker);this.enchantMarkers.set(key,marker);
    }
    const scene=this.bridge?.renderer?.scene;
    if(scene&&scene!==this.enchantMarkerScene){
      if(this.enchantMarkerScene&&this.enchantMarkerObserver)
        this.enchantMarkerScene.onAfterRenderObservable.remove(this.enchantMarkerObserver);
      this.enchantMarkerScene=scene;
      this.enchantMarkerObserver=scene.onAfterRenderObservable.add(()=>this.updateEnchantmentMarkerPositions());
    }
    this.updateEnchantmentMarkerPositions();
  }
  rotateFacing(steps){
    const unit=this.selectedUnit();
    if(!unit||!this.isTacticalPhase()||unit.acted||unit.waited||![-1,1].includes(steps))return false;
    return this.request({type:'ROTATE_UNIT',unitId:unit.id,steps});
  }
  adjustAltitude(steps){
    const unit=this.selectedUnit(),flight=unit?.flightControl;
    if(!unit||!flight||!this.isTacticalPhase()||unit.acted||unit.waited||![-1,1].includes(steps))return false;
    return this.request({type:'ADJUST_FLIGHT_ALTITUDE',unitId:unit.id,steps});
  }
  adjustDiveMode(steps){
    const unit=this.selectedUnit(),dive=unit?.diveControl;
    if(!unit||!dive||!this.isTacticalPhase()||unit.acted||unit.waited||
       ![-1,1].includes(steps)||(steps<0?!dive.canDive:!dive.canSurface))return false;
    return this.request({type:'ADJUST_DIVE_MODE',unitId:unit.id,steps});
  }
  ensureAreaAim(actor,aim){
    const legal=aim?.actionableTiles||[],footprint=t=>!!aim?.areaFootprints?.[`${t.x},${t.y}`]?.length;
    if(this.areaAim&&legal.some(t=>t.x===this.areaAim.x&&t.y===this.areaAim.y)&&footprint(this.areaAim))return this.areaAim;
    const facing=this.serverSnapshot?.units?.find(u=>u.id===actor?.id)?.facing;
    this.areaAim=TacticalEngine.defaultAreaAim({...actor,facing:actor?.facing||facing},legal,footprint);
    return this.areaAim;
  }
  certifiedEntityChoices(unit,mode,skillId){
    const rows=mode==='CAST_BLOOD_SHADOW'?unit?.bloodShadowOptions:
      mode==='SELECT_TRANSPORT_TARGET'?unit?.transportOptions:
      mode==='CAST_PICKPOCKET'?unit?.pickpocketOptions:null;
    return (rows||[]).filter(row=>row.skillId===skillId);
  }
  activeSkillAim(unit,mode,skillId){
    const projected=unit.aimOptions?.find(entry=>entry.type===mode&&entry.skillId===skillId&&
      (entry.variantId??null)===(this.target?.variantId??null));
    if(projected)return projected;
    if(mode==='CAST_TRANSPORT'){
      const choice=unit.transportOptions?.find(row=>row.skillId===skillId&&row.targetId===this.target?.targetId);
      const tiles=choice?.landingTiles;
      return Array.isArray(tiles)?{type:mode,skillId,tiles,actionableTiles:tiles}:null;
    }
    if(!['CAST_BLOOD_SHADOW','SELECT_TRANSPORT_TARGET','CAST_PICKPOCKET'].includes(mode))return null;
    const ids=new Set(this.certifiedEntityChoices(unit,mode,skillId).map(row=>row.targetId));
    const tiles=(this.match?.view?.units||[]).filter(target=>target.alive!==false&&ids.has(target.id))
      .map(({x,y})=>({x,y}));
    return {type:mode,skillId,tiles,actionableTiles:tiles};
  }
  targetAction(type,payload){
    this.target={type,...payload};this.mode=type;this.areaAim=null;this.update();
    this.refreshNativePresentation();
  }
  add(label,callback,{disabled=false,skill=null}={}){
    const button=this.menuUI.button(label,callback,{disabled,inspectable:!!skill});
    if(skill){
      let official=skill;
      try{
        const base=SkillDatabase.get(skill.id)||skill;
        official=skill.variantId?SkillDatabase.resolveVariant(base,skill.variantId)||base:base;
        const live=this.selectedUnit()?.skillCatalog?.find(entry=>entry.id===skill.id);
        if(!skill.variantId&&live?.inspection)official={...official,_inspection:live.inspection};
        if(!skill.variantId&&live?.naturalAttackProfile)official={...official,_naturalAttackProfile:live.naturalAttackProfile};
        if(!skill.variantId&&(skill.semanticIconId||live?.semanticIconId))official={...official,semanticIconId:skill.semanticIconId||live.semanticIconId};
      }catch{} // Inert unknown test/display ID
      this.menuUI.registerSkill(button,official);
    }
    return button;
  }
  menuBack(to='command'){
    this.add('返回',()=>{this.cancelTarget();this.menu=to;this.update();this.refreshNativePresentation();});
  }
  // CardHandUI already owns its original targeting bar. For tactical
  // aim the ORIGINAL battle menu only needs the cancel action: no extra
  // online-only heading, status column or disabled prompt.
  renderTargetPrompt(){
    if(this.mode==='DECLARE_ATTACK'&&this.renderAttackPreview())return;
    const actor=this.selectedUnit(),skill=chosenSkill(this.target,actor);
    const type=this.mode, target=this.target;
    const aim=actor&&this.activeSkillAim(actor,type,target?.skillId);
    const add=(label,choose,options)=>this.add(label,choose,options);
    const clear=()=>{this.cancelTarget();this.update();this.refreshNativePresentation();};
    const cancel=()=>{
      if(!skill?.alchemyCast||!target?.variantId)return clear();
      // The original back-from-targeting flow returns a resolved recipe to
      // its parent skill's variant menu without committing the material.
      this.cancelTarget();
      this.target={unitId:actor?.id,skillId:skill.id,returnMenu:'special'};
      this.menu='skill-variants';this.update();this.refreshNativePresentation();
    };
    const stillCurrent=()=>this.mode===type&&this.target===target&&this.isTacticalPhase()&&
      this.selectedUnit()?.id===actor?.id&&!this.selectedUnit()?.acted&&!this.selectedUnit()?.waited;
    const commit=payload=>{if(this.request(payload))clear();};
    if((aim?.fixedArea||TacticalEngine.isFixedAreaSkill(skill))&&actor){
      renderBattleSkillAim({skill,count:aim?.fixedArea?.length||0,area:true,add,cancel,
        unavailable:'範圍資料尚未同步，請更新 Worker',confirm:()=>{
          if(!stillCurrent()||!this.activeSkillAim(this.selectedUnit(),type,skill.id)?.fixedArea?.length)return;
          const payload={type,unitId:actor.id,skillId:skill.id,...selectedVariant(target)};
          if(type==='CAST_EFFECT_SKILL')payload.targetId=actor.id;
          if(type==='CAST_MAP_SKILL')Object.assign(payload,{x:actor.x,y:actor.y});
          commit(payload);
        }});
    }else if(type==='CAST_MAP_SKILL'&&(aim?.areaFootprints||TacticalEngine.isAreaAimSkill(skill))&&actor){
      const center=this.ensureAreaAim(actor,aim),cells=center&&aim?.areaFootprints?.[`${center.x},${center.y}`];
      const button=renderBattleSkillAim({skill,count:cells?.length||0,area:true,drag:true,add,cancel,
        unavailable:aim?.areaFootprints?'目前沒有合法瞄準地格':'範圍資料尚未同步，請更新 Worker',
        heading:label=>this.menuUI.heading(label),confirm:()=>{
          if(!stillCurrent()||this.areaAimConfirmButton!==button||!this.areaAim)return;
          const {x,y}=this.areaAim,latest=this.activeSkillAim(this.selectedUnit(),type,skill.id);
          if(!latest?.actionableTiles?.some(t=>t.x===x&&t.y===y)||!latest.areaFootprints?.[`${x},${y}`]?.length)return;
          commit({type,unitId:actor.id,skillId:skill.id,x,y,...selectedVariant(target)});
        }});
      this.areaAimConfirmButton=button;
    }else renderBattleSkillAim({add,cancel});
  }
  renderAttackPreview(){
    if(!this.attackPreview)return false;
    const preview=this.attackPreview, actor=this.selectedUnit();
    const defender=this.match.view.units?.find(unit=>unit.id===preview.targetId&&unit.alive!==false);
    const forecast=actor?.aimOptions?.find(a=>a.type==='DECLARE_ATTACK'&&a.skillId===preview.skillId)
      ?.attackForecasts?.[preview.targetId];
    if(!defender||!forecast||actor?.id!==preview.attackerId){
      this.attackPreview=null;return false;
    }
    const sides=BattleCommandMenuUI.engagementSides(actor,defender,UNIT_TEAM[this.teamIndex()]);
    const model={mode:'support-select',...sides,attackerName:sides.attackerSide?.name||'未知敵方',defenderName:sides.defenderSide?.name||'未知',
      skillName:knownSkill(preview.skillId)?.name||'交戰',semanticIconId:SkillDatabase.semanticIconId(chosenSkill({skillId:preview.skillId,variantId:preview.variantId},actor)),forecast,actions:[
        {id:'CONFIRM_ENGAGEMENT',label:'開始交戰'},
        {id:'BACK_SUPPORT',label:'返回'}
      ]};
    const onAction=id=>{
      if(this.attackPreview!==preview||!this.isTacticalPhase()||!this.myTurn())return false;
      if(id==='BACK_SUPPORT'){
        this.attackPreview=null;this.update();this.refreshNativePresentation();return true;
      }
      if(id!=='CONFIRM_ENGAGEMENT')return false;
      // Recheck the latest certified target, then let the Worker commit.
      const latest=this.selectedUnit()?.aimOptions?.find(a=>a.type==='DECLARE_ATTACK'&&a.skillId===preview.skillId);
      if(!latest?.attackForecasts?.[preview.targetId])return false;
      return this.request({...preview,type:'DECLARE_ATTACK'});
    };
    if(this.renderOfficialEngagement)this.renderOfficialEngagement(model,onAction);
    else this.menuUI.renderEngagementModel(model,{onAction});
    return true;
  }
  renderReaction(options){
    if(!options)return;
    const {choices=[],defenses=[],counters=[],guardians=[]}=options;
    const view=this.match?.view||{},pending=view.pendingAttack||{};
    const actor=view.units?.find(unit=>unit.id===options.attackerId);
    const defender=view.units?.find(unit=>unit.id===options.targetId);
    const guard=guardians.find(entry=>entry.guardianId===this.reactionGuard);
    const sides=BattleCommandMenuUI.engagementSides(actor,defender,UNIT_TEAM[this.teamIndex()]);
    const model={mode:'enemy-reaction',...sides,attackerName:sides.attackerSide?.name||'未知敵方',
      defenderName:sides.defenderSide?.name||'我方角色',
      skillName:knownSkill(options.skillId||pending.skillId)?.name||'交戰',semanticIconId:options.semanticIconId||null,
      forecast:options.forecast||null,actions:[]};
    const add=(id,label,disabled=false,payload=null,semanticIconId=null)=>model.actions.push({id,label,disabled,payload,...(semanticIconId?{semanticIconId}:{})});
    if(this.reactionStage==='counter'){
      for(const skill of counters)add('COUNTER_SKILL',`${skill.name}`,false,{skillId:skill.id},skill.semanticIconId||skill.id);
      add('BACK_REACTION','返回');
    }else if(this.reactionStage==='defense'){
      for(const method of defenses)add('DEFENSE_METHOD',`${method.name}`,false,{methodId:method.id});
      add('BACK_REACTION','返回');
    }else if(this.reactionStage==='guardian'){
      for(const entry of guardians){
        const unit=view.units?.find(u=>u.id===entry.guardianId);
        add('GUARDIAN',`${unit?nameOf(unit):entry.guardianId}｜${entry.methods.map(m=>m.name).join('／')}`,
          false,{guardianId:entry.guardianId});
      }
      add('BACK_REACTION','返回');
    }else if(this.reactionStage==='guard-method'&&guard){
      for(const method of guard.methods)add('GUARD_METHOD',method.name,false,{methodId:method.id});
      add('BACK_GUARD','返回');
    }else if(this.reactionStage==='guard-result'&&guard&&this.reactionMethod){
      add('GUARD_ACCEPT','援護承受｜原目標不反擊');
      for(const skill of counters)add('GUARD_COUNTER',`原目標反擊｜${skill.name}`,false,{skillId:skill.id},skill.semanticIconId||skill.id);
      add('BACK_GUARD_METHOD','返回防禦方式');
    }else{
      add('REACTION_COUNTER','反擊',!choices.includes('COUNTER')||counters.length===0);
      add('REACTION_DEFENSE','防禦',!choices.includes('DEFENSE')||defenses.length===0);
      add('REACTION_EVADE','迴避',!choices.includes('EVADE'));
      add('REACTION_GUARD','援護防禦',!choices.includes('GUARD')||guardians.length===0);
      if(choices.includes('ACCEPT'))add('ACCEPT','直接承受攻擊');
    }
    const onAction=(id,payload={})=>{
      const change=(stage)=>{this.reactionStage=stage;this.update();};
      if(id==='REACTION_COUNTER')return change('counter');
      if(id==='REACTION_DEFENSE')return change('defense');
      if(id==='REACTION_GUARD')return change('guardian');
      if(id==='BACK_REACTION')return change('overview');
      if(id==='BACK_GUARD')return change('guardian');
      if(id==='BACK_GUARD_METHOD')return change('guard-method');
      if(id==='GUARDIAN'){this.reactionGuard=payload.guardianId;return change('guard-method');}
      if(id==='GUARD_METHOD'){this.reactionMethod=payload.methodId;return change('guard-result');}
      const command={type:'REACT_ATTACK'};
      if(id==='REACTION_EVADE')command.reaction='EVADE';
      else if(id==='ACCEPT')command.reaction='ACCEPT';
      else if(id==='DEFENSE_METHOD'){command.reaction='DEFENSE';command.methodId=payload.methodId;}
      else if(id==='COUNTER_SKILL'){command.reaction='COUNTER';command.skillId=payload.skillId;}
      else if(id==='GUARD_ACCEPT'||id==='GUARD_COUNTER'){
        command.reaction='GUARD';command.guardianId=this.reactionGuard;
        command.methodId=this.reactionMethod;
        if(id==='GUARD_COUNTER')command.counterSkillId=payload.skillId;
      }else return false;
      return this.request(command);
    };
    // BattleUI.renderEngagementModel is the exact single-player presenter.
    // It adds the ORIGINAL forecast card above the same BattleCommandMenuUI.
    if(this.renderOfficialEngagement)this.renderOfficialEngagement(model,onAction);
    else this.menuUI.renderEngagementModel(model,{onAction});
  }
  projectedSkillFlow(unit){
    // Only adapt server-published choices. The shared skill flow builds the
    // actual menu and decides how to present rows, variants and back actions.
    const skills=new Map((unit.skillCatalog||[]).map(skill=>[skill.id,skill]));
    const options=new Map(), variants=new Map(), extras=[];
    const add=(id,projected,choice)=>{
      const base=knownSkill(id);
      if(!base)return;
      if(!skills.has(id))skills.set(id,{...base,...projected,category:base.category});
      if(base.targeting?.treeProximity)skills.set(id,{...skills.get(id),targeting:base.targeting});
      const aim=projected?.usable!==false&&base.targeting?.treeProximity&&choice.type==="CAST_EFFECT_SKILL"
        ?unit.aimOptions?.find(entry=>entry.type===choice.type&&entry.skillId===id):null;
      if(!options.has(id))options.set(id,{range:projected?.range,resourceLabel:projected?.resourceLabel,
        hasLegalTarget:aim?!!aim.actionableTiles?.length:undefined,
        disabled:projected?.usable===false,choose:()=>this.runProjectedSkill(unit,id,choice)});
    };
    const variant=(id,entry,choice)=>{
      if(!variants.has(id))variants.set(id,[]);
      variants.get(id).push({id:entry.variantId,name:entry.name,disabled:entry.usable===false,
        skill:SkillDatabase.resolveVariant(knownSkill(id),entry.variantId),
        choose:()=>this.runProjectedSkill(unit,id,choice)});
      add(id,null,{step:'variants'});
    };
    const targeted=(id,type,payload={},step='unit')=>({step,type,payload});
    const direct=(type,payload={})=>({step:'self',type,payload});
    for(const skill of unit.attackSkills||[])add(skill.id,skill,targeted(skill.id,'DECLARE_ATTACK'));
    for(const skill of unit.effectSkills||[]){
      const fixed=skill.target==='SELF'&&TacticalEngine.isFixedAreaSkill(knownSkill(skill.id));
      const choice=skill.target==='SELF'&&!fixed
        ?direct('CAST_EFFECT_SKILL',{targetId:unit.id,...selectedVariant(skill)})
        :targeted(skill.id,'CAST_EFFECT_SKILL',{effectTarget:skill.target,...selectedVariant(skill)},fixed?'fixed-area':'unit');
      if(skill.variantId)variant(skill.id,skill,choice);
      else add(skill.id,skill,choice);
    }
    for(const skill of unit.selfUtilitySkills||[]){
      const choice=direct('CAST_SELF_UTILITY',{variantId:skill.variantId});
      if(skill.variantId)variant(skill.id,skill,choice);
      else add(skill.id,skill,choice);
    }
    for(const entry of unit.enchantmentOptions||[])add(entry.skillId,null,{step:'enchantment'});
    for(const [entries,type] of [[unit.pickpocketOptions,'CAST_PICKPOCKET'],
      [unit.bloodShadowOptions,'CAST_BLOOD_SHADOW'],[unit.transportOptions,'SELECT_TRANSPORT_TARGET']]){
      for(const entry of entries||[])add(entry.skillId,null,targeted(entry.skillId,type));
    }
    for(const skill of unit.bloodBurstSkills||[])add(skill.id,skill,direct('CAST_BLOOD_BURST'));
    for(const skill of unit.areaFieldSkills||[])add(skill.id,skill,targeted(skill.id,'CAST_AREA_FIELD',{},'fixed-area'));
    for(const skill of unit.mapSkills||[]){
      const choice=targeted(skill.id,'CAST_MAP_SKILL',selectedVariant(skill),'tile');
      if(skill.variantId)variant(skill.id,skill,choice);
      else add(skill.id,skill,choice);
    }
    for(const entry of unit.chargeOptions||[])variant(entry.skillId,entry,
      targeted(entry.skillId,'CAST_CHARGE',{variantId:entry.variantId,chargeTarget:entry.target}));
    for(const skill of unit.perceptionSkills||[])add(skill.id,skill,targeted(skill.id,'CAST_PERCEPTION'));
    for(const skill of unit.enchantedTerrainSkills||[])extras.push({
      label:`地形｜${skill.name}`,skill,choose:()=>this.runProjectedSkill(unit,skill.id,targeted(skill.id,'ATTACK_ENCHANTED_TERRAIN',{},'tile'))
    });
    return {skills:[...skills.values()],options,variants,extras};
  }
  runProjectedSkill(unit,skillId,{step,type,payload={}}){
    const routedStep=battleSkillStep({variants:step==='variants',fixedArea:step==='fixed-area',
      self:step==='self',enchantment:step==='enchantment',tile:step==='tile'});
    if(routedStep==='variants'){
      this.target={unitId:unit.id,skillId,returnMenu:this.menu};
      this.menu='skill-variants';this.update();return;
    }
    if(routedStep==='enchantment'){this.beginEnchantment(unit,skillId);return;}
    if(routedStep==='self'){
      if(this.request({type,unitId:unit.id,skillId,...payload})){this.cancelTarget();this.update();this.refreshNativePresentation();}
      return;
    }
    this.targetAction(type,{unitId:unit.id,skillId,...payload});
  }
  renderSkillFlow(unit,mode){
    const flow=this.projectedSkillFlow(unit),add=(label,choose,options)=>this.add(label,choose,options);
    const formSkills=flow.skills.filter(skill=>knownSkill(skill.id)?.formChangeMenu);
    const memoryIds=new Set(unit.bloodMemorySkillIds||[]);
    const optionFor=skill=>flow.options.get(skill.id);
    if(this.menu==='skill-variants'){
      const target=this.target;
      renderBattleSkillVariants({add,variants:flow.variants.get(target?.skillId)||[],
        onBack:()=>{this.cancelTarget();this.menu=target?.returnMenu||'special';this.update();this.refreshNativePresentation();}});
      return;
    }
    if(this.menu==='skill-forms'){
      renderBattleSkillVariants({add,backLabel:'返回魔法',variants:formSkills.map(skill=>({id:skill.id,
        name:`${skill.name}${knownSkill(skill.id)?.utilityAction?.form===unit.currentForm?'（目前形態）':''}`,
        skill,...optionFor(skill)})),onBack:()=>{this.menu='special';this.update();}});
      return;
    }
    for(const folder of battleSkillFolders({mode,memoryCount:memoryIds.size,hasForms:formSkills.length>0}))
      this.add(folder.label,()=>{this.menu=folder.id==='forms'?'skill-forms':'blood-memory';this.update();});
    renderBattleSkillFlow({skills:flow.skills.filter(skill=>!knownSkill(skill.id)?.formChangeMenu),
      mode,memoryIds,optionFor,add,extraRows:mode==='special-menu'?flow.extras:[],
      onBack:()=>{this.cancelTarget();this.menu=mode==='blood-memory-menu'?'special':'command';this.update();this.refreshNativePresentation();}});
  }
  enchantmentChoices(unit,skillId,variantId=undefined){
    return (unit.enchantmentOptions||[]).filter(option=>
      option.skillId===skillId &&
      (variantId===undefined||(option.variantId??null)===variantId));
  }
  beginEnchantment(unit,skillId){
    if(!this.enchantmentChoices(unit,skillId).length)return false;
    const skill=knownSkill(skillId);
    this.mode='SELECT';this.target={skillId};
    this.menu=skill?.variants?.length?'enchant-variant':'enchant-weapon';
    this.update();return true;
  }
  chooseEnchantmentVariant(variantId){
    const unit=this.selectedUnit(),skillId=this.target?.skillId;
    if(!unit||!this.enchantmentChoices(unit,skillId,variantId).length)return false;
    this.target={skillId,variantId};this.menu='enchant-weapon';this.update();return true;
  }
  renderEnchantmentVariants(unit){
    const skillId=this.target?.skillId;
    const options=this.enchantmentChoices(unit,skillId);
    if(!options.length){this.cancelTarget();this.menu='special';this.update();return;}
    this.menuUI.close(()=>{this.menuUI.clear();this.menu='closed';});
    const parent=knownSkill(skillId);
    const variants=parent?.variants?.length?parent.variants:
      [...new Set(options.map(option=>option.variantId??null))].map(id=>({
        id,name:options.find(option=>(option.variantId??null)===id)?.skillName||String(id)
      }));
    renderBattleSkillVariants({add:(label,choose,style)=>this.add(label,choose,style),
      variants:variants.map(variant=>({id:variant.id,name:variant.name,
        skill:parent?SkillDatabase.resolveVariant(parent,variant.id):null,
        choose:()=>this.chooseEnchantmentVariant(variant.id),
        disabled:!this.enchantmentChoices(unit,skillId,variant.id).length})),
      onBack:()=>{this.cancelTarget();this.menu='special';this.update();}});

  }
  renderEnchantmentWeapons(unit){
    const skillId=this.target?.skillId,variantId=this.target?.variantId??null;
    const choices=this.enchantmentChoices(unit,skillId,variantId);
    if(!choices.length){this.cancelTarget();this.menu='special';this.update();return;}
    this.menuUI.close(()=>{this.menuUI.clear();this.menu='closed';});
    this.add('選擇友軍與武器（尚未扣 MP）',()=>{}, {disabled:true});
    const targets=new Map((this.match?.view?.units||[]).map(other=>[other.id,other]));
    const groups=enchantmentRecipientGroups(choices,
      option=>targets.get(option.targetId)||{
        id:option.targetId,name:option.targetName,characterId:null},
      option=>option);
    for(const {target,weapons} of groups){
      const self=target.id===unit.id,identity=this.enchantIdentity(target);
      const header=this.add(self?'自己':`${target.name||target.characterId||target.id} ${identity.mark}`,
        ()=>this.focusEnchantmentRecipient(target.id));
      header.dataset.enchantRecipient=String(target.id);
      header.style.cssText+=';text-align:left;border:1px solid #42566a;background:#132130;font-weight:bold;';
      const portrait=globalThis.VisualDatabase?.characterHudPortrait?.(target.characterId);
      if(portrait&&typeof header.prepend==='function'){
        const img=document.createElement('img');img.src=new URL(portrait,document.baseURI).href;
        img.alt='';img.loading='lazy';
        img.style.cssText='width:26px;height:26px;object-fit:cover;object-position:50% 17%;border-radius:5px;float:left;margin-right:7px;';
        header.prepend(img);
      }
      for(const choice of weapons){
        const character=globalThis.CharacterDatabase?.get?.(target.characterId);
        const kind=choice.weaponKind||character?.weapons?.[choice.weaponSlot]?.weaponKind||choice.weaponSlot;
        const button=this.add(`　${enchantWeaponIcon(kind)} ${choice.weaponName}｜確認附魔`,()=>{
          if(this.request({type:'CAST_ENCHANTMENT',unitId:unit.id,
            skillId:choice.skillId,variantId:choice.variantId,
            targetId:choice.targetId,weaponSlot:choice.weaponSlot})){
            this.cancelTarget();this.update();
          }
        },{skill:SkillDatabase.resolveVariant(knownSkill(skillId),variantId)});
        button.dataset.enchantRecipient=String(target.id);
      }
    }
    this.syncEnchantmentMarkers(groups,unit);
    this.add('取消附魔（未消耗 MP）',()=>{this.cancelTarget();this.menu='special';this.update();});
  }
  renderCommand(unit){
    this.menuUI.close(()=>{this.menuUI.clear();this.menu='closed';});
    if(this.match?.view?.pendingMoveUnitId===unit.id&&unit.moved&&!unit.acted)
      this.add('取消移動',()=>this.request({type:'CANCEL_MOVE',unitId:unit.id}));
    const commands={
      EXPEDITION_PORTAL:()=>this.request({type:'ENTER_EXPEDITION_PORTAL',unitId:unit.id}),
      CAPTURE:()=>this.request({type:'CAPTURE_POINT',unitId:unit.id}),
      ATTACK:()=>{this.menu='attack';this.update();},
      STATUS:()=>this.onInspect(unit.id),
      ITEMS:()=>{this.menu='items';this.update();},
      OPEN_CHEST:entry=>this.request({type:'OPEN_EXPEDITION_CHEST',unitId:unit.id,chestId:entry.chestId}),
      SPECIAL:()=>{this.menu='special';this.update();},
      WAIT:()=>this.request({type:'WAIT_UNIT',unitId:unit.id})
    };
    for(const entry of battleCommandEntries({capture:unit.capturePoint,portal:unit.expeditionPortal,
      chests:this.isCoop()&&unit.itemInteractionAvailable?unit.chestChoices||[]:[],
      canAttack:unit.canAttack!==false&&(supportedSkillsForSection(unit,'attack').length>0||
        unit.mapSkills?.some(s=>s.category==='ATTACK')||
        unit.effectSkills?.some(s=>battleSkillCategory(knownSkill(s.id))==='attack')||
        unit.transportOptions?.some(s=>battleSkillCategory(knownSkill(s.skillId))==='attack')||
        unit.skillCatalog?.some(s=>s.category==='ATTACK'))}))
      this.add(entry.label,()=>commands[entry.id](entry),{disabled:entry.disabled===true});
    for(const choice of unit.shieldBoardOptions||[])
      this.add(`搭載｜${choice.name}`,
        ()=>this.request({type:'BOARD_SHIELD_PASSENGER',unitId:unit.id,passengerId:choice.passengerId}));
    for(const tile of unit.shieldDismountOptions||[]){
      const dx=tile.x-unit.x,dy=tile.y-unit.y;
      const direction=dy<0?'北':dx>0?'東':dy>0?'南':'西';
      this.add(`乘客下艇｜${direction}`,
        ()=>this.request({type:'DISEMBARK_SHIELD_PASSENGER',unitId:unit.id,x:tile.x,y:tile.y}));
    }
  }
  update(){
    if(this.closed||!this.presented||!this.isActive())return;
    if(this.menu!=='enchant-weapon'||this.mode!=='SELECT'||!this.isTacticalPhase())
      this.clearEnchantmentMarkers();
    const v=this.match.view,canAct=this.myTurn()&&this.isConnected();
    this.areaAimConfirmButton=null;this.menuUI.clear();
    const end=document.getElementById('endTurn'),next=document.getElementById('nextUnit');
    // Original controls belong to the actionable tactical phase only.
    // Hide rather than leave a dead PvP control column on the opponent turn.
    if(end){end.hidden=!this.isTacticalPhase()||!canAct;end.disabled=!canAct||!this.isTacticalPhase();}
    if(next){next.hidden=!this.isTacticalPhase()||!canAct;next.disabled=!canAct||!this.isTacticalPhase();}
    if(v.phase==='MATCH_ENDED')return;
    if(v.cardReaction){
      const p=v.cardReaction;
      this.menuUI.heading("反應牌 | "+(CardDatabase.get(p.cardId)?.name||p.cardId));
      if(p.defendingSeat!==this.seat){this.menuUI.heading("等待對手反應");return;}
      if(this.cardReactionSelection)this.menuUI.heading("點選防護罩中心");
      else for(const option of p.options||[])this.add((CardDatabase.get(option.cardId)?.name||option.cardId)+" | "+option.cost+" 水晶",()=>{
        this.cardReactionSelection=option.cardId;this.update();this.refreshNativePresentation();
      },{disabled:!this.isConnected()});
      this.add("放棄反應",()=>this.request({type:'REACT_CARD',pass:true}),{disabled:!this.isConnected()});
      return;
    }
    if(v.phase==='BATTLEFIELD_READY')return;
    if(v.phase==='PVP_REACTION_PENDING'){
      if(canAct)this.renderReaction(v.reactionOptions);
      return;
    }
    if(this.isCardPhase()){
      if(canAct&&this.menu==='positive-dispel-select'&&this.target?.cardId){
        const choice=this.target,target=v.units?.find(u=>u.id===choice.targetId);
        this.menuUI.heading("\u9078\u64c7\u89e3\u9664\u589e\u76ca");
        for(const buff of target?.positiveBuffs||[])this.add("\u89e3\u9664\uff5c"+buff.name,()=>{
          if(this.request({type:'PLAY_TARGET_CARD',cardId:choice.cardId,x:choice.x,y:choice.y,buffId:buff.id})){
            this.cancelTarget();this.update();this.refreshNativePresentation();
          }
        });
        this.add("\u53d6\u6d88\u65bd\u653e",()=>this.cancelCardTarget());
      }
      return;
    }
    if(!this.isTacticalPhase()||!canAct)return;
    if(this.isCoop()&&this.mode==='DEPLOY')return;
    const memory=v.bloodMemoryChoice;
    if(memory){
      this.menuUI.heading('血液記憶');
      for(const skill of memory.options||[])
        this.add(skill.name,()=>this.request({type:'CHOOSE_BLOOD_MEMORY',unitId:memory.unitId,skillId:skill.id}),{skill});
      this.add('略過',()=>this.request({type:'CHOOSE_BLOOD_MEMORY',unitId:memory.unitId,skillId:null}));
      return;
    }
    if(this.isCoop()&&this.mode==='SELECT'&&!v.enchantmentFollowup&&v.own?.hand?.length&&
       ['command','closed'].includes(this.menu))
      this.add('召喚卡',()=>this.onOpenGeneratedCards());
    const unit=this.selectedUnit();
    const followup=v.enchantmentFollowup;
    if(followup&&followup.unitId!==unit?.id){
      this.selectedUnitId=followup.unitId;this.cancelTarget();
    }
    const actor=this.selectedUnit();
    if(!actor||!this.owns(actor)||actor.acted&&!followup){
      this.selectedUnitId=null;
      return;
    }
    if(this.mode!=='SELECT'){
      this.renderTargetPrompt();return;
    }
    if(followup){
      this.menuUI.heading('元素附魔・追加攻擊');
      for(const skill of skillChoices(actor,followup))this.add(`攻擊｜${skill.name}`,
        ()=>this.targetAction('DECLARE_ATTACK',{unitId:actor.id,skillId:skill.id}),{skill,disabled:skill.usable===false});
      this.add('保留附魔並待機',()=>this.request({type:'END_ENCHANT_FOLLOWUP',unitId:actor.id}));
      return;
    }
    if(this.menu==='closed')return;
    if(this.menu==='positive-dispel-select'){
      const choice=this.target,target=this.match?.view?.units?.find(u=>u.id===choice?.targetId);
      this.menuUI.heading('破術・選擇解除增益');
      for(const buff of target?.positiveBuffs||[])this.add(`解除｜${buff.name}`,()=>{
        if(this.request({type:'CAST_EFFECT_SKILL',unitId:choice.unitId,
          targetId:choice.targetId,skillId:choice.skillId,buffId:buff.id})){
          this.cancelTarget();this.update();this.refreshNativePresentation();
        }
      });
      this.menuBack('special');return;
    }
    if(['attack','special','skill-variants','skill-forms','blood-memory'].includes(this.menu)){
      this.menuUI.close(()=>{this.menuUI.clear();this.menu='closed';});
      this.renderSkillFlow(actor,this.menu==='attack'?'attack-menu':this.menu==='blood-memory'?'blood-memory-menu':'special-menu');return;
    }
    if(['items','item-drop','item-transfer'].includes(this.menu)){
      this.menuUI.close(()=>{this.menu='closed';this.update();});
      const items=(actor.itemChoices||[]).map(item=>({
        payloadId:item.payloadId,itemId:item.itemId,name:item.name,usable:item.usable===true,choices:item.choices
      }));
      const ground=(actor.groundItemChoices||[]).map(item=>({
        groundId:item.groundId,itemId:item.itemId,name:item.name,usable:!!actor.itemInteractionAvailable&&item.usable!==false
      }));
      const allies=(actor.itemTransferTargets||[]).map(item=>({
        unitId:item.unitId,name:item.name
      }));
      for(const entry of battleItemMenuEntries({mode:this.menu==='items'?'item-menu':this.menu,
        items,ground,allies,interactionAvailable:!!actor.itemInteractionAvailable,separateLogistics:true})){
        const actions={
          USE:()=>this.request({type:'USE_BATTLE_ITEM',unitId:actor.id,payloadId:entry.payloadId,
            ...(entry.effectId?{effectId:entry.effectId}:{})}),
          PICKUP:()=>this.request({type:'PICKUP_BATTLE_ITEM',unitId:actor.id,groundId:entry.groundId}),
          OPEN_DROP:()=>{this.menu='item-drop';this.update();},
          OPEN_TRANSFER:()=>{this.menu='item-transfer';this.update();},
          DROP:()=>this.request({type:'DROP_BATTLE_ITEM',unitId:actor.id,payloadId:entry.payloadId}),
          TRANSFER:()=>this.request({type:'TRANSFER_BATTLE_ITEM',unitId:actor.id,
            payloadId:entry.payloadId,targetUnitId:entry.targetUnitId}),
          EMPTY:()=>{}
        };
        this.menuUI.registerItemIcon(this.add(entry.label,actions[entry.id],{disabled:entry.disabled}),entry.itemId);
      }
      this.menuBack(this.menu==='items'?'command':'items');return;
    }
    if(this.menu==='enchant-variant'){this.renderEnchantmentVariants(actor);return;}
    if(this.menu==='enchant-weapon'){this.renderEnchantmentWeapons(actor);return;}
    this.renderCommand(actor);
  }
  tilePicked({seat,x,y,aimOnly=false,friendlyUnitId=null}={}){
    const v=this.match?.view;
    if(v?.cardReaction){
      const p=v.cardReaction,option=p.options?.find(o=>o.cardId===this.cardReactionSelection);
      if(seat!==this.seat||p.defendingSeat!==seat||aimOnly||!this.isConnected()||
        !option?.tiles.some(t=>t.x===x&&t.y===y))return false;
      return this.request({type:'REACT_CARD',cardId:option.cardId,x,y});
    }
    if(seat!==this.seat||!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||
       !this.myTurn()||!this.isConnected())return false;
    const type=this.mode,choice=this.target;
    if(friendlyUnitId){
      if(type!=="SELECT"||!this.isTacticalPhase())return false;
      const ally=v.units?.find(u=>u.id===friendlyUnitId&&u.x===x&&u.y===y);
      return this.owns(ally)?this.selectUnit(ally.id):false;
    }
    const mapAim=this.selectedUnit()?.aimOptions?.find(a=>a.type===type&&a.skillId===choice?.skillId&&
      (a.variantId??null)===(choice?.variantId??null));
    const hidden=new Set(mapAim?.opticallyHiddenUnitIds||[]);
    const unit=v.units?.find(candidate=>(candidate.footprint?TacticalEngine.occupiesCell(candidate,x,y):candidate.x===x&&candidate.y===y)&&candidate.alive!==false&&!hidden.has(candidate.id));
    const draggable=type==='CAST_MAP_SKILL'&&(!!mapAim?.areaFootprints||TacticalEngine.isAreaAimSkill(chosenSkill(choice)));
    if(aimOnly&&!draggable)return false;
    if(choice?.skillId&&(mapAim?.fixedArea||TacticalEngine.isFixedAreaSkill(chosenSkill(choice))))return false;
    let action=null;
    if(this.canDeployCards()&&type==='DEPLOY'&&choice?.cardId){
      // Reject unlit cells locally. The server will independently recompute
      // the exact same DeploymentEngine.canDeploy before spending crystals.
      const legal=this.deploymentTiles();
      if(!legal){
        const status=document.getElementById('turnStatus');
        if(status)status.textContent='PVP 部署地格資料尚未同步，請重新連線並確認 Worker 版本。';
        return false;
      }
      if(!legal.some(tile=>tile.x===x&&tile.y===y))return false;
      action={type:'DEPLOY_CARD',cardId:choice.cardId,x,y};
    }
    else if(this.isCardPhase()&&type==='TARGET_CARD'&&choice?.cardId){
      if(CardDatabase.get(choice.cardId)?.effect?.operation==='DISPEL_SELECTED'){
        const buffs=unit?.positiveBuffs||[];
        if(!unit||unit.team===UNIT_TEAM[this.teamIndex()]||!buffs.length)return false;
        if(buffs.length===1)action={type:'PLAY_TARGET_CARD',cardId:choice.cardId,x,y,buffId:buffs[0].id};
        else {this.mode='SELECT';this.menu='positive-dispel-select';this.target={...choice,targetId:unit.id,x,y};this.update();this.refreshNativePresentation();return true;}
      }else action={type:'PLAY_TARGET_CARD',cardId:choice.cardId,x,y};
    }
    else if(this.isTacticalPhase()&&choice?.unitId){
      if(type==='MOVE_UNIT')action={type,unitId:choice.unitId,x,y};
      else if(type==='DECLARE_ATTACK'){
        const attacker=v.units?.find(u=>u.id===choice.unitId);
        const core=v.battlefield?.cores?.find(c=>c.x===x&&c.y===y);
        const directAim=attacker?.aimOptions?.find(a=>a.type==='DECLARE_ATTACK'&&a.skillId===choice.skillId);
        const environmental=attacker?.aimOptions?.find(a=>a.type==='CAST_ENVIRONMENT_CONTACT'&&a.skillId===choice.skillId);
        const legal=aim=>aim?.actionableTiles?.some(t=>t.x===x&&t.y===y);
        if(unit&&unit.team!==UNIT_TEAM[this.teamIndex()]&&(!directAim||legal(directAim))){
          const intention={attackerId:choice.unitId,targetId:unit.id,skillId:choice.skillId};
          if(directAim?.attackForecasts?.[unit.id]){
            this.attackPreview=intention;this.update();this.refreshNativePresentation();return true;
          }
          action={type,...intention};
        }else if(core&&attacker?.coreAttackSkillIds?.includes(choice.skillId))
          action={type:'ATTACK_CORE',unitId:choice.unitId,skillId:choice.skillId,coreOwner:core.owner};
        else if(!core&&attacker?.environmentContactSkillIds?.includes(choice.skillId)&&
          (environmental?legal(environmental):!unit))
          action={type:'CAST_ENVIRONMENT_CONTACT',unitId:choice.unitId,skillId:choice.skillId,x,y};
      }else if(type==='CAST_EFFECT_SKILL'&&unit&&(
        choice.effectTarget==='ENEMY'?unit.team!==UNIT_TEAM[this.teamIndex()]:
        choice.effectTarget==='SELF'?unit.id===choice.unitId:
        choice.effectTarget==='ALLY'&&unit.team===UNIT_TEAM[this.teamIndex()])){
        if(chosenSkill(choice)?.alchemyCast&&
          !mapAim?.actionableTiles?.some(t=>t.x===x&&t.y===y))return false;
        if(knownSkill(choice.skillId)?.dispelChoice==='POSITIVE'){
          const buffs=unit.positiveBuffs||[];
          if(!buffs.length)return false;
          if(buffs.length===1)
            action={type,unitId:choice.unitId,skillId:choice.skillId,targetId:unit.id,buffId:buffs[0].id};
          else {
            this.mode='SELECT';this.menu='positive-dispel-select';
            this.target={...choice,targetId:unit.id};
            this.update();this.refreshNativePresentation();return true;
          }
        }else action={type,unitId:choice.unitId,skillId:choice.skillId,targetId:unit.id,...selectedVariant(choice)};
      }else if(type==='CAST_EFFECT_SKILL'&&!unit&&
        knownSkill(choice.skillId)?.dispelConstruct&&
        this.selectedUnit()?.mapSkills?.some(s=>s.id===choice.skillId)&&
        (this.selectedUnit()?.aimOptions||[]).some(aim=>aim.type==='CAST_EFFECT_SKILL'&&
          aim.skillId===choice.skillId&&aim.actionableTiles?.some(t=>t.x===x&&t.y===y)))
        action={type:'CAST_MAP_SKILL',unitId:choice.unitId,skillId:choice.skillId,x,y};
      else if(draggable){
        // Read-only aim stage, identical to local map-target confirmation;
        // authoritative command is submitted ONLY on the confirm button.
        const aim=mapAim;
        if(aim?.actionableTiles?.some(t=>t.x===x&&t.y===y)&&aim.areaFootprints?.[`${x},${y}`]?.length){
          if(this.areaAim?.x===x&&this.areaAim?.y===y)return true;
          this.areaAim={x,y};
          const cells=aim.areaFootprints[`${x},${y}`],renderer=this.bridge?.renderer;
          if(this.areaAimConfirmButton)this.areaAimConfirmButton.textContent=battleAreaAimLabel(chosenSkill(choice,this.selectedUnit())||{name:choice.skillId},cells.length);
          // Worker-certified geometry is already available; no DOM/HUD/scene
          // rebuild for a cursor move. A stale render view takes the normal
          // interaction publication path (also used by lightweight adapters).
          if(renderer?.queueAreaAim?.({mapId:this.serverSnapshot?.map?.id,revision:this.serverSnapshot?.revision,center:this.areaAim,cells})!==true)this.refreshNativePresentation();
          return true;
        }
        return false;
      }else if(type==='CAST_MAP_SKILL'){
        // Ordinary tile skills (e.g. a one-cell transit landing) must obey
        // the exact same Worker-certified mask as the dragged area picker.
        if(!mapAim?.actionableTiles?.some(t=>t.x===x&&t.y===y))return false;
        action={type,unitId:choice.unitId,skillId:choice.skillId,x,y,...selectedVariant(choice)};
      }else if(type==='ATTACK_ENCHANTED_TERRAIN')
        action={type,unitId:choice.unitId,skillId:choice.skillId,x,y};
      else if(type==='CAST_CHARGE'&&unit&&unit.id!==choice.unitId&&(
        choice.chargeTarget==='ENEMY'?unit.team!==UNIT_TEAM[this.teamIndex()]:
        choice.chargeTarget==='ALLY'&&unit.team===UNIT_TEAM[this.teamIndex()]))
        action={type,unitId:choice.unitId,skillId:choice.skillId,
          variantId:choice.variantId,targetId:unit.id};
      else if(type==='CAST_PERCEPTION'&&unit&&unit.team!==UNIT_TEAM[this.teamIndex()])
        action={type,unitId:choice.unitId,skillId:choice.skillId,targetId:unit.id};
      else if(['CAST_BLOOD_SHADOW','SELECT_TRANSPORT_TARGET','CAST_PICKPOCKET'].includes(type)){
        const actor=this.selectedUnit();
        if(!actor||actor.id!==choice.unitId||!unit||
          !this.certifiedEntityChoices(actor,type,choice.skillId).some(row=>row.targetId===unit.id))return false;
        if(type==='SELECT_TRANSPORT_TARGET'){
          this.targetAction('CAST_TRANSPORT',{unitId:choice.unitId,skillId:choice.skillId,targetId:unit.id});
          return true;
        }
        action={type,unitId:choice.unitId,skillId:choice.skillId,targetId:unit.id};
      }else if(type==='CAST_TRANSPORT'){
        const actor=this.selectedUnit(), landing=actor&&this.activeSkillAim(actor,type,choice.skillId);
        if(landing&&!landing.actionableTiles.some(t=>t.x===x&&t.y===y))return false;
        action={type,unitId:choice.unitId,skillId:choice.skillId,targetId:choice.targetId,x,y};
      }
    }
    if(action){
      const sent=this.request(action);
      // Single-player resolves synchronously, but the PVP Worker does not:
      // an accepted WebSocket send is NOT an accepted gameplay command.
      // Keep card target mode on rejection so the player can retry.
      if(sent && ['DEPLOY','TARGET_CARD'].includes(type)){
        this.pendingCardCommit={revision:this.match.revision,cardId:choice.cardId,
          handCount:(v.own?.hand||[]).filter(card=>card.id===choice.cardId).length};
      }
      if(sent && !['DEPLOY','TARGET_CARD'].includes(type)){
        this.cancelTarget();this.update();this.refreshNativePresentation();
      }
      return sent;
    }
    if(type!=='SELECT')return false;
    // A certified destination anchor can overlap this actor’s current body.
    // Prefer the move, but never use a different occupant as a landing tile.
    const actor=this.selectedUnit();
    if(this.isTacticalPhase()&&actor&&!actor.acted&&!actor.moved&&(!unit||unit.id===actor.id)&&
       actor.reachableTiles?.some(tile=>tile.x===x&&tile.y===y))
      return this.request({type:'MOVE_UNIT',unitId:actor.id,x,y});
    if(this.owns(unit))return this.selectUnit(unit.id);
    // Same native command-panel collapse as the local game: tapping an empty
    // non-actionable tile dismisses the menu, not the actor or its movement
    // range. Re-selecting that actor opens the original command menu again.
    if(this.isTacticalPhase()&&actor&&!unit&&this.menu!=='closed'){
      this.menu='closed';this.update();return true;
    }
    return false;
  }
  // Local renderer computes the anchor position. PvP supplies only its
  // selected UNIT ID (pure display selection, never a game-state change).
  anchorMenu(){
    const renderer=this.bridge?.renderer,world=renderer?.lastState;
    if(!renderer?.syncActionAnchor||!world?.units||!this.selectedUnitId)return;
    renderer.syncActionAnchor({units:world.units.map(unit=>
      ({...unit,selected:unit.id===this.selectedUnitId}))});
  }
  async receiveRender(packet){
    if(this.closed||!this.match||packet?.seat!==this.seat||
       !Number.isSafeInteger(packet.revision)||
       (packet.revision<this.match.revision&&!this.samePublicBattlefield(packet.snapshot)))return false;
    this.newestRender=packet;
    const token=++this.renderToken;
    try{
      await this.ensureBabylon();
      if(this.closed||token!==this.renderToken||packet!==this.newestRender)return false;
      if(!this.bridge)this.bridge=await this.createBridge({
        canvas:this.canvas,seat:this.seat,onTilePicked:point=>this.tilePicked(point)
      });
      if(this.closed||token!==this.renderToken)return false;
      const previous=this.serverSnapshot;
      const previousIds=new Set((previous?.map?.id&&previous?.map?.id===packet.snapshot?.map?.id&&
        previous.revision<packet.revision?previous.units:[]).map(unit=>String(unit.id)));
      const currentIds=new Set((packet.snapshot?.units||[]).map(unit=>String(unit.id)));
      const delivered=packet.snapshot?.presentation?.battleEvents||[];
      const transportDeaths=new Set(delivered.filter(e=>e.type==='UNIT_ANIMATION'&&e.state==='DEATH').map(e=>String(e.unitId)));
      const events=delivered
        .filter(event=>event.type==='CARD_EFFECT'||event.type==='MASS_FLOW'||event.type==='MASS_FLOW_WARNING'||
          event.type==='VOLCANIC_FALLOUT'||event.type==='VOLCANIC_ERUPTION'||
          (event.type==='ROGUE_WAVE'&&event.fullMap===true&&event.source==='TSUNAMI')||
          (event.type==='ROGUE_WAVE'&&event.fullMap===false&&event.source==='TYPHOON')||
          (previousIds.has(String(event.unitId))&&
          (currentIds.has(String(event.unitId))||event.afterDeath||event.state==='DEATH'||
           event.kind==='TRANSPORT_PASSENGER'&&transportDeaths.has(String(event.unitId))&&
           previousIds.has(String(event.transportCarrierId))&&currentIds.has(String(event.transportCarrierId)))));
      const stream=packet.snapshot?.presentation;
      if(this.lastEventAuditRevision!==packet.revision){
        this.lastEventAuditRevision=packet.revision;
        globalThis.CardTacticsDiagnostics?.push?.('PVP_BATTLE_EVENT_STREAM',{
          seat:this.seat,revision:packet.revision,
          contract:stream?.battleEventStream??null,
          declaredCount:stream?.battleEventCount??null,
          deliveredCount:Array.isArray(stream?.battleEvents)?stream.battleEvents.length:null,
          eligibleCount:events.length,
          previousVisibleUnits:previousIds.size,
          currentVisibleUnits:currentIds.size
        });
      }
      const updated=this.bridge.accept({...packet,presentationEvents:events});
      if(updated){
        this.serverSnapshot=packet.snapshot;
        this.refreshNativePresentation();
        this.publishSelection();
      }
      return updated;
    }catch(error){
      const node=document.getElementById('turnStatus');
      if(node)node.textContent=`3D 畫面無法建立：${error.message}`;
      if(!this.closed&&token===this.renderToken)
        this.onRenderFailure(packet,error);
      return false;
    }
  }
  close(){
    if(this.closed)return;
    this.clearEngagementFocus('PVP_BATTLE_CLOSED');
    this.closed=true;this.renderToken++;this.serverSnapshot=null;
    this.clearEnchantmentMarkers();
    this.bridge?.close();this.bridge=null;
    this.menuUI.clear();this.onSelection(null,{canAct:false});
  }
}
