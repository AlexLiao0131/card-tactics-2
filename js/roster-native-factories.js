import {releaseDetachedNativeImports,shareNativeRigGeometry} from '../assets/actors/native/native-resource-lifetime.mjs';
// Reuse the approved native model suppliers, without their standalone cameras or mini scenes.
const dir=new URL('../assets/actors/native/',import.meta.url);
const mod=f=>import(new URL(f,dir).href);
// Accepted rigs already include Jog_Fwd_Loop. Stance travel comes from
// retargeted foot samples (see native-gait-probe.mjs), not nominal move speed.
const measuredJog=(travel)=>Object.freeze({ready:'Idle',walk:'Walk',travel});
// Both reference actors share one retarget/attachment contract.
const referenceReactions=Object.freeze({hurt:'Hurt',death:'Death',dodge:'Dodge'});
export const NATIVE_ROUTES=Object.freeze({
 livia:{proceduralHumanoidWater:true,...referenceReactions,idle:'Idle',walk:'Walk',parry:'Parry',travelClips:{TELEPORT:'Dodge'},travelPhase:{TELEPORT:[.5,1]},repeatSkills:['nether_slash'],skills:{nether_slash:'Slash',black_slash:'Slash',ganfan:'Slash',bow_shot:'Shot',reina_command_shot:'Shot'}},
 leon:{proceduralHumanoidWater:true,idle:'Idle',gait:measuredJog(5.225321254660518),skills:{leon_slash:'GreatSlash',leon_thrust:'Thrust',leon_strike:'Strike',lion_flash:'LionFlash'}},
 kahn:{proceduralHumanoidWater:true,idle:'Idle',gait:measuredJog(5.225321254660518),skills:{kahn_knife:'Slash',kahn_precision:'Shot',kahn_snipe:'Shot',reina_command_shot:'Shot'}},
 // Both attacks and the sword parry use the authored Reina rig. The
 // official sword skill also supplies the normal and counterattack receipts.
 reina:{proceduralHumanoidWater:true,...referenceReactions,idle:'Idle',walk:'Walk',parry:'Parry',sourceClipAliases:{CT2_Reina_CommandAura:'CastTwo'},contact:.63,bowRelease:{skillId:'reina_command_shot',clip:'Shot',phase:.63},
  skills:{reina_blessed_slash:'Slash',reina_blessed_bow:'Shot',reina_command_shot:'Shot',reina_supply:'CT2_Reina_CommandAura',reina_sentries:'CT2_Reina_CommandAura'}},
 // Bow-string snap in the authored Ophi V2 Shot clip (see native view.mjs).
 ophi:{proceduralHumanoidWater:true,idle:'Idle',gait:measuredJog(5.116660367653183),walkKinds:['BACKSTEP'],walkClips:{BACKSTEP:'CT2_Ophi_BackstepJump'},sourceClipAliases:{CT2_Ophi_BackstepJump:'Jump',CT2_Ophi_SongStart:null,CT2_Ophi_SongLoop:null},idleEffects:[{id:'OPHI_HEALING_SONG',type:'HEALING_CHANNEL',clip:'CT2_Ophi_SongLoop',cycleMs:2200}],skillContacts:{ophi_healing_song:.5},contact:.63,repeatSkills:['ophi_triple_shot'],bowRelease:{skillId:'ophi_eagle_arc_shot',skillIds:['ophi_triple_shot','reina_command_shot','ophi_elven_shot','ophi_backstep_shot'],clip:'Shot',phase:.63},skills:{ophi_eagle_arc_shot:'Shot',ophi_triple_shot:'Shot',reina_command_shot:'Shot',ophi_elven_shot:'Shot',ophi_backstep_shot:'Shot',ophi_forest_wrath:'Cast',ophi_forest_entangle:'Cast',ophi_healing_song:'CT2_Ophi_SongStart'}},
 colin:{proceduralHumanoidWater:true,idle:'Idle',mobility:{travel:{SHIELD_BOAT:'ShieldBoat',SHIELD_SNOW_SLED:'ShieldSnowSled',SHIELD_ICE_SLED:'ShieldIceSled'},rest:{BOAT:'ShieldBoat',SNOW_SLED:'ShieldSnowSled',ICE_SLED:'ShieldIceSled',BOARD_READY:'ShieldBoardReady'},support:'ShieldStepAssist'},gait:measuredJog(5.225321254660518),integratedSkills:{colin_shield_bash:'TowerShield',colin_full_shield_defense:'TowerShield'},integratedStanceEffects:{FULL_SHIELD_DEFENSE:{clip:'TowerShield',phase:.94}},
  skillSegments:{colin_shield_bash:{ranges:[[0,.25,.5]]},colin_full_shield_defense:{ranges:[[.5,.75,.94]]}},skills:{colin_armor_breaking_strike:'Melee_1H_Attack_Chop'}},
});
// Baked labels sometimes differ from the native reference source motion names.
export function nativeBattleRoute(id,integrated){
 const route=NATIVE_ROUTES[id];if(!route)return null;
 if(integrated)return route.integratedSkills?{...route,skills:{...route.skills,...route.integratedSkills},stanceEffects:route.integratedStanceEffects}:route;
 if(!route.sourceClipAliases)return route;
 const alias=clip=>Object.hasOwn(route.sourceClipAliases,clip)?route.sourceClipAliases[clip]:clip;
 const rename=group=>Object.fromEntries(Object.entries(group||{}).map(([key,clip])=>[key,alias(clip)]).filter(([,clip])=>clip!=null));
 return {...route,skills:rename(route.skills),walkClips:rename(route.walkClips),idleEffects:route.idleEffects?.map(row=>({...row,clip:alias(row.clip)})).filter(row=>row.clip!=null)};
}
const creators=Object.freeze({
 livia:['livia/reference-model.js','createReferenceLivia',{battleGear:true,rigidBattleCape:true}],
 leon:['leon/op-model.mjs','createLeon',{rigidBattleCape:true}],
 kahn:['kahn/op-model.mjs','createOphi',{rigidBattleCape:true}],
 reina:['reina/reference-model.js','createReferenceLivia',{battleGear:true,rigidBattleCape:true}],
 ophi:['ophi-v2/op-model.mjs','createOphi',{rigidBattleCape:true}],
});
async function loadColin(scene){
 const [geometry,core,male,kit,gaitReference]=await Promise.all(['colin/lab/reference-model.js','colin/lab/motion-library-core.mjs','colin/male-reference.mjs','colin/colin.mjs','leon/lab/reference-model.js'].map(mod));
 const glb=new URL('colin/lab/reference-assets/motion-library/Rig_Medium_CombatMelee.glb',dir);
 const motion=new URL('leon/lab/reference-assets/motion.glb',dir);
 const read=url=>fetch(url).then(r=>{if(!r.ok)throw Error('Colin animation HTTP '+r.status);return r.arrayBuffer()});
 const [source,ground]=await Promise.all([read(glb).then(core.parseGLB),read(motion).then(core.parseGLB)]);
 const rig=await male.loadMale(BABYLON,scene,{hidden:true,sharePose:true});
 try{
  const battleGait=gaitReference.retarget(ground,rig.target);
  if(!battleGait.clips.Walk||!battleGait.clips.Idle)throw Error('Colin grounded clips missing');
  const builder=kit.createColin(BABYLON,scene,rig,source,rig.target,{C:geometry,...core,battleClip:'Melee_1H_Attack_Chop',battleVfx:false,battleGait});
  const clips={...builder.mobilityClips,Melee_1H_Attack_Chop:{duration:builder.info.duration},Walk:battleGait.clips.Walk,Idle:battleGait.clips.Idle};
  return {root:rig.root,loaded:rig.loaded,clips,supportPoint:builder.supportPoint,sample:(name,time,context)=>builder.sample(time/clips[name].duration,name,context),
   dispose:()=>{for(const set of rig.loaded){for(const s of set.r.skeletons||[])s.dispose();for(const a of set.r.animationGroups||[])a.dispose();}rig.root.dispose(false,true);}};
 }catch(e){rig.root.dispose(false,true);throw e;}
}
function releaseUnusedBattleImports(rig,scene){
 const result=releaseDetachedNativeImports(rig.root,scene);
 const geometrySharing=shareNativeRigGeometry(rig.root,scene);
 return {...rig, releasedImports:result,geometrySharing};
}
export async function loadNativeActor(id,scene){
 if(id==='colin')return releaseUnusedBattleImports(await loadColin(scene),scene);
 const binding=creators[id];if(!binding)throw Error('No native factory for '+id);
 const m=await mod(binding[0]),rig=await m[binding[1]](scene,undefined,{hidden:true,...binding[2]});
 if(!rig?.root||typeof rig.sample!=='function')throw Error('Native actor rig missing: '+id);
 return {...releaseUnusedBattleImports(rig,scene),dispose:()=>{
  const skeletons=new Set(rig.root.getChildMeshes(false).map(m=>m.skeleton).filter(Boolean));
  for(const sk of skeletons)sk.dispose();
  rig.root.dispose(false,true);
 }};
}
