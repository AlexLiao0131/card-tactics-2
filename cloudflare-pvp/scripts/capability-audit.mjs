/** Inspect existing gameplay data against the *canonical* execution contracts.
 * This report is informational: unknown mechanics stay disabled instead of
 * silently falling through to incomplete PvP resolution. No IDs or stat values
 * are duplicated in this script.
 * Usage: node cloudflare-pvp/scripts/capability-audit.mjs
 */
import {readFileSync} from 'node:fs';
import {CARDS,CardDatabase} from '../../js/card-database.js';
import {LoadoutDatabase} from '../../js/loadout-database.js';
import {SKILLS,SkillDatabase} from '../../js/skill-database.js';
import '../src/pvp-match-core.mjs';
import '../src/pvp-headless-tactical.mjs';
import {isCanonicalDirectAttackSkill} from '../src/pvp-headless-engagement.mjs';
import {isCanonicalDirectEffectSkill,canonicalDirectEffectSkillOptions} from '../src/pvp-headless-effect-skills.mjs';
import {isCanonicalImmediateMapSkill} from '../src/pvp-headless-map-skills.mjs';
import {isCanonicalAreaFieldSkill} from '../src/pvp-field-controller.mjs';
import {isCanonicalPerceptionSkill} from '../src/pvp-perception-controller.mjs';
import {isCanonicalPickpocketSkill} from '../src/pvp-headless-pickpocket.mjs';
import {isCanonicalTransportSkill} from '../src/pvp-headless-transport.mjs';
import {isCanonicalSelfUtilitySkill} from '../src/pvp-headless-self-utility.mjs';
import {isCanonicalEnchantmentSkill} from '../src/pvp-headless-enchantment.mjs';
import {isCanonicalChargeVariant} from '../src/pvp-headless-charge.mjs';
import {canonicalBloodShadowSkills} from '../src/pvp-headless-blood-shadow.mjs';
import {canonicalBloodBurstSkills} from '../src/pvp-headless-blood-burst.mjs';

const result={
  status:'EXPERIMENTAL_CAPABILITY_CLASSIFICATION_NOT_GAMEPLAY_CERTIFICATION',
  spells:{instant:[],targeted:[],requiresOrchestration:[]},
  skills:{directAttack:[],directEffect:[],requiresOrchestration:[]}
};
for(const card of Object.values(CARDS)){
  if(card.type!=='SPELL')continue;
  const kind=globalThis.CardPhaseController.commandKind(card);
  const item={id:card.id,effectType:card.effect?.type||null};
  if(kind==='INSTANT')result.spells.instant.push(item);
  else if(kind==='TARGETED')result.spells.targeted.push(item);
  else result.spells.requiresOrchestration.push(item);
}
for(const skill of Object.values(SKILLS)){
  const item={id:skill.id,category:skill.category||null};
  if(isCanonicalDirectAttackSkill(skill))result.skills.directAttack.push(item);
  else if(isCanonicalDirectEffectSkill(skill))result.skills.directEffect.push(item);
  else result.skills.requiresOrchestration.push(item);
}
result.counts={spells:Object.fromEntries(Object.entries(result.spells).map(([k,v])=>[k,v.length])),
  skills:Object.fromEntries(Object.entries(result.skills).map(([k,v])=>[k,v.length]))};

const transportFollowUps=new Set(Object.values(SKILLS).filter(isCanonicalTransportSkill)
  .map(s=>s.utilityAction.releaseSkillId));
const collections=new Map(), generated=new Map();
for(const card of Object.values(CARDS).filter(c=>c.type==='CHARACTER')){
  const character=LoadoutDatabase.resolveCharacter(card.characterId,card.loadoutId);
  const ids=new Set([...(character.skills||[]),
    ...(character.forms?.available||[]).flatMap(form=>character.forms[form]?.skillIds||[])]);
  const bucket=CardDatabase.canPersist(card)?collections:generated;
  for(const id of ids){
    if(!bucket.has(id))bucket.set(id,new Set());
    bucket.get(id).add(card.characterId);
  }
}
function routeRows(skill){
  const actor={alive:true};
  // Probes answer only whether a command family recognizes the skill's shape.
  // Resources/target prerequisites are supplied, never treated as parity evidence.
  const engine={effect:{skillIds:()=>[skill.id],bloodBurstCenters:()=>[{}]},
    unitRuntime:{canUseSkill:()=>true,skillForUnit:(unit,skill)=>skill}};
  const routes=[];
  const add=(command,ok)=>{if(ok)routes.push(command);};
  add('DECLARE_ATTACK',isCanonicalDirectAttackSkill(skill));
  add('CAST_EFFECT_SKILL',canonicalDirectEffectSkillOptions(actor,engine).length);
  add('CAST_MAP_SKILL',isCanonicalImmediateMapSkill(skill));
  add('CAST_AREA_FIELD',isCanonicalAreaFieldSkill(skill));
  add('CAST_PERCEPTION',isCanonicalPerceptionSkill(skill));
  add('CAST_PICKPOCKET',isCanonicalPickpocketSkill(skill));
  add('CAST_TRANSPORT',isCanonicalTransportSkill(skill));
  add('CAST_TRANSPORT_FOLLOW_UP',transportFollowUps.has(skill.id));
  add('CAST_SELF_UTILITY',isCanonicalSelfUtilitySkill(skill));
  add('CAST_BLOOD_SHADOW',canonicalBloodShadowSkills(actor,engine).length);
  add('CAST_BLOOD_BURST',canonicalBloodBurstSkills(actor,engine,[]).length);
  const variants=(skill.variants||[]).map(({id})=>{
    const v=SkillDatabase.resolveVariant(skill,id);
    const commands=[];
    if(isCanonicalChargeVariant(skill,v))commands.push('CAST_CHARGE');
    if(isCanonicalEnchantmentSkill(v))commands.push('CAST_ENCHANTMENT');
    if(routes.includes('CAST_SELF_UTILITY'))commands.push('CAST_SELF_UTILITY');
    if(v?.alchemyCast&&isCanonicalDirectEffectSkill(v))commands.push('CAST_EFFECT_SKILL');
    if(v?.alchemyCast&&isCanonicalImmediateMapSkill(v))commands.push('CAST_MAP_SKILL');
    return {id,commands};
  });
  add('CAST_ENCHANTMENT',!variants.length&&isCanonicalEnchantmentSkill(skill));
  return {id:skill.id,name:skill.name,category:skill.category,
    collectibleOwners:[...(collections.get(skill.id)||[])].sort(),
    generatedOwners:[...(generated.get(skill.id)||[])].sort(),
    commands:routes,variants,
    status:routes.length||variants.some(v=>v.commands.length)?'COMMAND_RECOGNIZED':'NO_RECOGNIZED_COMMAND'};
}
const entries=Object.values(SKILLS).map(routeRows).sort((a,b)=>a.id.localeCompare(b.id,'en'));
const unrecognized=entries.filter(s=>s.status==='NO_RECOGNIZED_COMMAND');
result.workerSkillInventory={
  note:'Command-shape coverage, not equivalent rules, legal targets, supported every variant, rendering, or on-line certification.',
  counts:{catalog:entries.length,recognized:entries.length-unrecognized.length,
    unrecognized:unrecognized.length,collectible:entries.filter(s=>s.collectibleOwners.length).length,
    unrecognizedCollectible:unrecognized.filter(s=>s.collectibleOwners.length).length,
    unrecognizedGeneratedOnly:unrecognized.filter(s=>!s.collectibleOwners.length&&s.generatedOwners.length).length,
    variants:entries.reduce((n,s)=>n+s.variants.length,0),
    variantsWithoutEnumeratedCommand:entries.reduce((n,s)=>n+s.variants.filter(v=>!v.commands.length).length,0)},
  entries
};
const args=process.argv.slice(2);
const baselineArg=args.find(x=>x.startsWith('--against='));
if(args.some(x=>x!=='--fail-on-new-gaps'&&!x.startsWith('--against='))||
   (args.includes('--fail-on-new-gaps')&&!baselineArg))throw Error('Usage: capability-audit.mjs [--against=REPORT.json] [--fail-on-new-gaps]');
if(baselineArg){
  const prior=JSON.parse(readFileSync(baselineArg.slice(10),'utf8')).workerSkillInventory?.entries;
  if(!Array.isArray(prior))throw Error('Baseline must contain workerSkillInventory.entries');
  const old=new Map(prior.map(r=>[r.id,r]));
  const now=new Map(entries.map(r=>[r.id,r]));
  const routes=row=>[...row.commands,...row.variants.flatMap(v=>v.commands.map(c=>v.id+':'+c))];
  const lost=prior.flatMap(r=>{
    const current=now.get(r.id);if(!current)return [];
    return routes(r).filter(c=>!routes(current).includes(c)).map(command=>({id:r.id,command}));
  });
  const newCollectibleGaps=unrecognized.filter(r=>r.collectibleOwners.length&&
    (!old.get(r.id)?.collectibleOwners?.length||old.get(r.id)?.status!=='NO_RECOGNIZED_COMMAND')).map(r=>r.id);
  result.workerSkillInventory.delta={lost,newCollectibleGaps,
    added:entries.filter(r=>!old.has(r.id)).map(r=>r.id),
    removed:prior.filter(r=>!now.has(r.id)).map(r=>r.id)};
  if(args.includes('--fail-on-new-gaps')&&(lost.length||newCollectibleGaps.length))process.exitCode=1;
}
process.stdout.write(JSON.stringify(result,null,2)+'\n');
