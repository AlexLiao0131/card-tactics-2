import {CardDatabase} from '../../js/card-database.js';
/**
 * Read-only, seat-filtered official BabylonRenderer snapshot for PvP.
 * Existing BattlePresentationController alone owns visibility, lighting,
 * atmospheric masking and scene geometry. It does not run an alternative
 * renderer or accept client-provided unit positions.
 */
import '../../js/battle-presentation-controller.js';
import {StageDatabase} from '../../js/stage-database.js';
import {TacticalEngine} from '../../js/tactical-engine.js';
import {withCanonicalEngines} from './pvp-engine-context.mjs';
import {PvpCommandError} from '../../shared/pvp-command-contract.mjs';
import {canonicalWorldForViewer} from './pvp-perception-controller.mjs';
// Autonomous mass flows have no unit identity. Use the same physical LOS
// rule as the existing enemy movement paths, and expose only terrain facts.
export function projectMassFlowPresentation(event,map,units,viewer,environmentState,previousVisible=new Set()){
  if(!event||!['MASS_FLOW','MASS_FLOW_WARNING'].includes(event.type))return null;
  const path=event.path,cells=event.cells||path;
  const visible=p=>p&&Number.isSafeInteger(p.x)&&Number.isSafeInteger(p.y)&&TacticalEngine.tile(map,p.x,p.y)&&TacticalEngine.teamCanSee(map,units,viewer,p,environmentState);
  if(!Array.isArray(path)||path.length<2||!path.every(visible)||!Array.isArray(cells))return null;
  const contacts=(Array.isArray(event.contacts)?event.contacts:[]).filter(c=>c&&previousVisible.has(c.unitId)&&path.some(p=>p.x===c.x&&p.y===c.y)).map(c=>({x:c.x,y:c.y}));
  const project=p=>({x:p.x,y:p.y,elevation:p.elevation,elevationBefore:p.elevationBefore,elevationAfter:p.elevationAfter,snowDepthBefore:p.snowDepthBefore,snowDepthAfter:p.snowDepthAfter,erosion:p.erosion,deposit:p.deposit,suspended:p.suspended,at:p.at});
  return {type:event.type,sequence:event.sequence,material:event.material,x:path[0].x,y:path[0].y,mass:event.mass,contacts,
    path:path.map(project),cells:cells.filter(visible).map(project)};
}
export function projectCanonicalRendererSnapshot(game,seat,revision=0){
  if(seat!==0&&seat!==1)throw new PvpCommandError('BAD_SEAT');
  if(!game?.battlefield?.map||!Array.isArray(game.units))
    throw new PvpCommandError('CANONICAL_WORLD_REQUIRED');
  // Build the existing official presentation against the correct world for
  // this seat; never expose a fake enemy to the unpolluted opponent.
  game=canonicalWorldForViewer(game,seat);
  return withCanonicalEngines(game,engine=>{
    engine.unitRuntime.syncLiveRoster(game.units);
    const stage=StageDatabase.get(game.stageId);
    stage.cores=game.battlefield.cores;
    stage.deploymentPoints=game.battlefield.deploymentPoints;
    const map=game.battlefield.map,cores=game.battlefield.cores;
    const context={
      TEAM:{PLAYER:'P',ENEMY:'E',NEUTRAL:'N'},
      PHASE:{PLAYER:seat===0?'PLAYER_TACTICAL_PHASE':'ENEMY_TACTICAL_PHASE',
        CARD:seat===0?'PLAYER_CARD_PHASE':'ENEMY_CARD_PHASE'},
      viewerTeam:seat===0?'P':'E',
      state:()=>({map,cores,stage,environmentState:game.environmentState,
        units:game.units,round:game.round,phase:game.phase,
        cardState:game.cards[seat],enemyCardState:game.cards[1-seat],
        selected:null,selectedSkill:null,mode:'idle',renderRevision:revision,
        fieldState:game.fieldState,smokeFields:game.fieldState?.smokeFields||[],inspectedTile:null,pendingCard:null}),
      unitAt:(x,y)=>game.units.find(u=>u?.alive&&u.x===x&&u.y===y)||null,
      coreAt:(x,y)=>cores.find(c=>c.hp>0&&c.x===x&&c.y===y)||null
    };
    const snapshot=globalThis.BattlePresentationController.create(context).battleSnapshot();
    const viewer=seat===0?'P':'E';
    const visibleUnitIds=new Set((snapshot.units||[]).map(u=>String(u.id)));
    snapshot.map.objects=(snapshot.map.objects||[]).filter(o=>!o.carriedBy||visibleUnitIds.has(String(o.carriedBy)));
    // Ground inventory stays authoritative. Show visible drops regardless of
    // payload provenance (e.g. a potion previously obtained from a chest).
    for(const item of game.battleGroundItems||[]){
      const name=globalThis.ItemDatabase.get(item.itemId)?.name;
      if(!name||!TacticalEngine.teamCanSee(map,game.units,viewer,
        {x:item.x,y:item.y},game.environmentState))continue;
      const supply=item.source==="EXPEDITION_SUPPLY";
      snapshot.map.objects.push({id:`${supply?"supply":"ground"}_${item.id}`,
        type:supply?"SUPPLY_CRATE":"EXPEDITION_GROUND_ITEM",x:item.x,y:item.y,
        name,blocksMovement:false});
    }
    for(const chest of Object.values(game.stageState.expeditionChests||{})){
      if(!TacticalEngine.teamCanSee(map,game.units,viewer,chest,game.environmentState))continue;
      const {id,x,y,name,opened}=chest;
      snapshot.map.objects.push({id:`expedition_chest_${id}`,type:"SUPPLY_CRATE",x,y,name,opened,lootChest:true,blocksMovement:false});
    }
    const portal=globalThis.BattleSetupEngine.expeditionPortal(game.stageState,map,game.units);
    if(portal&&TacticalEngine.teamCanSee(map,game.units,viewer,portal,game.environmentState))
      snapshot.map.objects.push({id:`portal_${map.id}`,type:"EXPEDITION_PORTAL",x:portal.x,y:portal.y,
        name:portal.ready?portal.label:"封印的傳送門",portalReady:portal.ready,blocksMovement:false});
    // Never allow presentation to publish an enemy secret card zone. The
    // official snapshot includes only enemy hand/deck COUNTS.
    if(snapshot?.presentation?.enemyHandCount!==game.cards[1-seat].zones.hand.length)
      throw new PvpCommandError('PRESENTATION_PRIVACY_FAILURE');
    const record=game.lastPresentation;
    // Always publish a seat-scoped event contract, including no-event turns.
    // The count below is taken AFTER visibility filtering; no hidden combat
    // event counts or identities leak into the opposing seat's snapshot.
    snapshot.presentation.battleEvents=[];
    snapshot.presentation.battleEventStream='CT2_BATTLE_EVENTS_V1';
    snapshot.presentation.battleEventRevision=revision;
    if(record?.revision===revision&&Array.isArray(record.events)){
      const visible=new Set(snapshot.units.map(u=>u.id));
      const previous=new Set(record.visibleBefore?.[seat]||[]);
      // A lethal counter still needs its already-visible same-cell lead-in.
      // Never publish a disappeared living unit's animation or hidden route.
      const deaths=new Map(record.events.filter(e=>e?.type==='UNIT_ANIMATION'&&e.state==='DEATH'&&Number.isSafeInteger(e.afterSequence)&&previous.has(e.unitId)).map(e=>[e.unitId,e]));
      const safe=[];
      const transportGroups=new Map();
      for(const e of record.events){
        if(e?.kind!=='TRANSPORT_PASSENGER')continue;
        const list=transportGroups.get(e.transportGroup)||[];
        list.push(e);transportGroups.set(e.transportGroup,list);
      }
      for(const event of record.events){
        if(!event)continue;
        // Mass flows are autonomous environmental events, not hidden unit actions.
        // Send only entirely visible paths, whitelisting terrain-only properties.
        if(event.type==='FIRE_BOW_EXPLOSION'){
          // A real blast has no unitId. Retain its visible center, but never
          // reveal a hidden shooter or any per-unit / hidden-cell damage data.
          const {type,sequence,x,y,radius,sourceId,skillId,volley}=event;
          if(!Number.isSafeInteger(sequence)||!Number.isSafeInteger(x)||!Number.isSafeInteger(y)||
             !Number.isSafeInteger(radius)||radius<0||radius>map.width+map.height||!TacticalEngine.tile(map,x,y)||
             !TacticalEngine.teamCanSee(map,game.units,viewer,{x,y},game.environmentState))continue;
          const identified=previous.has(sourceId)&&visible.has(sourceId);
          safe.push({type,sequence,x,y,radius,...(identified?{sourceId,skillId:typeof skillId==='string'?skillId:null,volley:volley===true}:{})});
          continue;
        }
        if(event.type==='CARD_EFFECT'){
          const card=CardDatabase.get(event.cardId),owns=event.team===viewer;
          if(!CardDatabase.isSpell(card)||!['P','E'].includes(event.team))continue;
          const {type,sequence,cardId,team,x,y}=event;
          if(x==null&&y==null){
            // Instant/choice cards have no map contact. Only the caster can
            // receive this receipt; never disclose a revived/stolen hand card.
            if(owns)safe.push({type,sequence,cardId,team});
          }else if(Number.isSafeInteger(x)&&Number.isSafeInteger(y)){
            const tile=TacticalEngine.tile(map,x,y);
            if(tile&&(owns||(card.effect?.type!=='TRAP'&&TacticalEngine.teamCanSee(map,game.units,viewer,tile,game.environmentState)))){
              const receipt={type,sequence,cardId,team,x,y};
              // The dragon cast is an actorless card event. Only actual
              // authorized, publicly-visible terrain contacts may cross the
              // seat boundary; never transmit shielded or hidden tile data.
              if(card.effect?.presentation?.type==='DRAGON_BREATH'&&Array.isArray(event.cells)){
                const seen=new Set(),radius=Number(card.effect.radius||0);
                receipt.cells=[];
                for(const p of event.cells){
                  if(!Number.isSafeInteger(p?.x)||!Number.isSafeInteger(p?.y)||Math.abs(p.x-x)+Math.abs(p.y-y)>radius)continue;
                  const cell=TacticalEngine.tile(map,p.x,p.y),key=p.x+','+p.y;
                  if(!cell||seen.has(key)||!TacticalEngine.teamCanSee(map,game.units,viewer,cell,game.environmentState))continue;
                  seen.add(key);receipt.cells.push({x:p.x,y:p.y});
                }
              }
              safe.push(receipt);
            }
          }
          continue;
        }
        if(event.type==='MASS_FLOW'||event.type==='MASS_FLOW_WARNING'){
          const projected=projectMassFlowPresentation(event,map,game.units,viewer,game.environmentState,previous);
          if(projected)safe.push(projected);
          continue;
        }
        if(event.type==='ROGUE_WAVE'&&event.source==='TSUNAMI'&&event.fullMap===true){
          // The full-board disaster is public terrain, not evidence of a
          // hidden caster. Publish only its cardinal direction and map cells,
          // never caster identities or hit outcomes.
          if(Math.abs(event.dx)+Math.abs(event.dy)===1&&Number.isInteger(event.dx)&&Number.isInteger(event.dy)&&
             Number.isFinite(event.waveHeight)&&Number.isFinite(event.durationMs)){
            safe.push({type:event.type,sequence:event.sequence,source:'TSUNAMI',fullMap:true,
              dx:event.dx,dy:event.dy,waveHeight:event.waveHeight,durationMs:event.durationMs,
              cells:map.tiles.map(({x,y})=>({x,y}))});
          }
          continue;
        }
        if(event.type==='ROGUE_WAVE'&&event.weather==='TYPHOON'&&event.derivedFromWind===true&&
           event.source==null&&(event.fullMap===undefined||event.fullMap===false)&&Array.isArray(event.cells)){
          const {dx,dy,sequence}=event;
          if(!Number.isSafeInteger(sequence)||sequence<1||![-1,0,1].includes(dx)||![-1,0,1].includes(dy)||(!dx&&!dy))continue;
          // FULL_VISIBILITY may still be obscured by weather or local effects.
          const tiles=new Map(snapshot.map.tiles.map(t=>[t.x+','+t.y,t]));
          const publicWater=TacticalEngine.battlefieldIntelMode({map,stage})==='FULL_VISIBILITY'&&
            tiles.size===map.width*map.height&&map.tiles.every(t=>{
              const v=tiles.get(t.x+','+t.y);
              return v?.atmosphericVisible===true&&v.fogged===false&&
                Number.isFinite(v.waterDepth)&&Number.isFinite(v.flowSpeed);
            });
          const cells=[],seen=new Set();
          for(const p of event.cells){
            if(!Number.isSafeInteger(p?.x)||!Number.isSafeInteger(p?.y))continue;
            const key=p.x+','+p.y,tile=tiles.get(key);
            if(seen.has(key)||tile?.atmosphericVisible!==true||tile.fogged!==false)continue;
            if(!publicWater&&!TacticalEngine.teamCanSee(map,game.units,viewer,{x:p.x,y:p.y},game.environmentState))continue;
            seen.add(key);cells.push({x:p.x,y:p.y});
          }
          if(!cells.length)continue;
          const receipt={type:event.type,sequence,source:'TYPHOON',fullMap:false,dx,dy,cells};
          const {waveHeight,durationMs}=event;
          if(publicWater&&cells.length===event.cells.length&&Number.isFinite(waveHeight)&&
             waveHeight>=.38&&waveHeight<=.82&&Number.isInteger(durationMs)&&durationMs>=1200&&durationMs<=2600){
            receipt.waveHeight=waveHeight;receipt.durationMs=durationMs;
          }
          safe.push(receipt);
          continue;
        }
        if(event.type==='VOLCANIC_ERUPTION'){
          // Public terrain event, never include identities or impact outcomes.
          const vents=(event.vents||[]).filter(p=>Number.isSafeInteger(p?.x)&&Number.isSafeInteger(p?.y)&&
            (map.volcano?.vents||[]).some(v=>v.x===p.x&&v.y===p.y)).map(({x,y})=>({x,y}));
          if(vents.length&&Number.isSafeInteger(event.turn))safe.push({type:event.type,sequence:event.sequence,turn:event.turn,vents});
          continue;
        }
        if(event.type==='VOLCANIC_FALLOUT'){
          // Authored terrain locations were publicly telegraphed; never
          // include occupants, hit results, or any extra event properties.
          const valid=(x,y)=>Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&TacticalEngine.tile(map,x,y);
          const shots=(event.shots||[]).filter(p=>p&&valid(p.x,p.y)&&valid(p.fromX,p.fromY))
            .map(({x,y,fromX,fromY,height})=>({x,y,fromX,fromY,height}));
          if(shots.length)safe.push({type:event.type,sequence:event.sequence,shots});
          continue;
        }
        if(event.type==='UNIT_ANIMATION'&&event.kind==='BOSS_AERIAL_SWEEP'&&event.state==='WALK'){
          // This neutral flight was publicly telegraphed, unlike enemy movement.
          // Send only the dragon and its committed path, never targets/hits.
          const actor=game.units.find(u=>u.id===event.unitId&&u.team==='N'&&u.boss?.arenaPatrol&&
            u.boss.profile?.publicInFlight);
          if(actor&&previous.has(actor.id)&&visible.has(actor.id)&&Array.isArray(event.path)&&
            event.path.length>=2&&event.path.every(p=>Number.isSafeInteger(p.x)&&Number.isSafeInteger(p.y)&&
              Number.isFinite(p.z)&&TacticalEngine.tile(map,p.x,p.y))){
            const {type,kind,state,sequence,unitId,visualId,characterId,team,facing,x,y,z,duration}=event;
            safe.push({type,kind,state,sequence,unitId,visualId,characterId,team,facing,x,y,z,duration,
              path:event.path.map(({x,y,z})=>({x,y,z}))});
          }
          continue;
        }
        // Ganfan defense visuals are actor-local. Never send the hidden attacker's
        // sourceId or position; guard-break needs an identified, visible target.
        if(event.type==='LIVIA_GANFAN_PARRY'||event.type==='LIVIA_GANFAN_BREAK_STANCE'){
          const {type,sequence,unitId,targetId,x,y}=event;
          if(!previous.has(unitId)||!visible.has(unitId)||!Number.isSafeInteger(sequence)||
            !Number.isSafeInteger(x)||!Number.isSafeInteger(y)||!TacticalEngine.tile(map,x,y))continue;
          if(type==='LIVIA_GANFAN_BREAK_STANCE'&&(!previous.has(targetId)||!visible.has(targetId)))continue;
          safe.push({type,sequence,unitId,x,y,skillId:'ganfan',...(type==='LIVIA_GANFAN_BREAK_STANCE'?{targetId}:{})});
          continue;
        }
        if(event.type==="ITEM_TRANSFER"){
          // Reveal only an identified source and recipient, never inventory.
          const {type,sequence,unitId,team,x,y,z,targetId,targetX,targetY}=event;
          if(previous.has(unitId)&&visible.has(unitId)&&previous.has(targetId)&&visible.has(targetId))
            safe.push({type,sequence,unitId,team,x,y,z,targetId,targetX,targetY});
          continue;
        }
        if(event.kind==='TRANSPORT_PASSENGER'){
          const carrier=game.units.find(u=>u.id===event.transportCarrierId&&u.alive);
          const passenger=game.units.find(u=>u.id===event.unitId);
          const death=deaths.get(event.unitId);
          const pointVisible=p=>p&&Number.isSafeInteger(p.x)&&Number.isSafeInteger(p.y)&&Number.isFinite(p.z)&&
            TacticalEngine.tile(map,p.x,p.y)&&(carrier?.team===viewer&&passenger?.team===viewer||
              TacticalEngine.teamCanSee(map,game.units,viewer,p,game.environmentState));
          if(!carrier||!passenger||!previous.has(carrier.id)||!visible.has(carrier.id)||!previous.has(passenger.id)||
            (!visible.has(passenger.id)&&(!death||event.sequence>death.afterSequence))||
            !(transportGroups.get(event.transportGroup)||[]).every(e=>
              e.transportCarrierId===carrier.id&&e.unitId===passenger.id&&
              Array.isArray(e.path)&&e.path.length>=2&&e.path.every(pointVisible)&&
              (!e.transportOrigin||pointVisible(e.transportOrigin))))continue;
          const {type,sequence,unitId,visualId,characterId,team,facing,x,y,z,state,kind,duration,afterSequence,afterProgress,
            transportCarrierId,transportGroup,transportMode,transportStage,transportDrop,transportFallFromZ}=event;
          const point=p=>({x:p.x,y:p.y,z:p.z});
          safe.push({type,sequence,unitId,visualId,characterId,team,facing,x,y,z,state,kind,duration,afterSequence,afterProgress,
            transportCarrierId,transportGroup,transportMode,transportStage,transportDrop,transportFallFromZ,
            path:event.path.map(point),...(event.transportOrigin?{transportOrigin:point(event.transportOrigin)}:{})});
          continue;
        }
        if(!previous.has(event.unitId))continue;
        if(event.type==='OBJECT_THROW'&&(!event.targetId||!previous.has(event.targetId)))continue;
        if(event.type==='OBJECT_PICKUP'&&!TacticalEngine.teamCanSee(map,game.units,viewer,{x:event.x,y:event.y},game.environmentState))continue;
        if(event.type==='OPHI_FOREST_SOUL_COLLECT'&&
           !TacticalEngine.teamCanSee(map,game.units,viewer,
             {x:event.x,y:event.y},game.environmentState))continue;
        // Never reproduce actions first discovered after they happened.
        if(event.type==='UNIT_ANIMATION'&&event.state!=='DEATH'&&!visible.has(event.unitId)){
          const death=deaths.get(event.unitId);
          const fatalForce=death&&death.afterSequence===event.sequence&&event.state==='WALK'&&
            ['FORCED_MOVE','AIRBORNE_FORCE','FALL'].includes(event.kind)&&event.path?.length>1&&
            event.path.at(-1).x===death.x&&event.path.at(-1).y===death.y;
          // The generic path visibility gate below still rejects enemy
          // waypoints not visible to this seat; no secret route is exposed.
          if(!fatalForce&&(!death||event.sequence>=death.sequence||event.x!==death.x||event.y!==death.y||
            !['ATTACK','CAST','PARRY','BLOCK','DODGE','HURT'].includes(event.state)||event.path||
            (event.targetId&&!previous.has(event.targetId))))continue;
        }
        const copy={...event};
        if(copy.waveSweep===true){
          const origin=copy.path?.[0];
          if(!safe.some(w=>w.type==='ROGUE_WAVE'&&w.sequence===copy.waveSequence&&
             w.source==='TYPHOON'&&w.cells?.some(p=>p.x===origin?.x&&p.y===origin?.y)))
            delete copy.waveSequence;
        }
        if(copy.targetId&&!previous.has(copy.targetId)){
          delete copy.targetId;delete copy.targetX;delete copy.targetY;
        }
        // BloodBurst carries several independent blast coordinates. A plain
        // copy of this nested field would leak fog-hidden enemy positions.
        // Reuse the authoritative BEFORE-action identification set, as above.
        if(Array.isArray(copy.burstCenters))
          copy.burstCenters=copy.burstCenters
            .filter(center=>center&&previous.has(center.unitId)&&
              Number.isSafeInteger(center.x)&&Number.isSafeInteger(center.y))
            .map(center=>({x:center.x,y:center.y,serverVisibleBefore:true}));
        if(copy.path&&copy.team!==(seat===0?'P':'E')){
          // All waypoints must be in the public scene. Otherwise, do not
          // expose an enemy's intervening route behind fog and terrain.
          if(!copy.path.every(point=>TacticalEngine.teamCanSee(map,game.units,
              seat===0?'P':'E',point,game.environmentState)))continue;
        }
        safe.push(copy);
      }
      const cards=new Set(safe.filter(e=>e.type==='CARD_EFFECT').map(e=>e.sequence));
      const waves=new Map(safe.filter(e=>e.type==='ROGUE_WAVE').map(e=>[e.sequence,e]));
      for(const event of safe){
        if(event.forceImpactSequence!=null&&!cards.has(event.forceImpactSequence))delete event.forceImpactSequence;
        if(event.waveContactSequence!=null){
          const wave=waves.get(event.waveContactSequence),origin=event.path?.[0];
          if(!origin||!wave?.cells?.some(p=>p.x===origin.x&&p.y===origin.y))delete event.waveContactSequence;
        }
      }
      const sequences=new Set(safe.filter(e=>e.type==='UNIT_ANIMATION').map(e=>e.sequence));
      for(const event of safe)if(event.afterSequence!=null&&!sequences.has(event.afterSequence)){
        delete event.afterSequence;delete event.afterProgress;
      }
      snapshot.presentation.battleEvents=safe;
    }
    snapshot.presentation.battleEventCount=snapshot.presentation.battleEvents.length;
    return snapshot;
  });
}
